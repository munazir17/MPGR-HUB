// lib/x402/x402-submit.ts
//
// Server-side paid-resource submission bound to a Redis-confirmed
// proposal. The browser sends only { registrationId, xPayment }.
// Authoritative resource / asset / payTo / amount / domain come from
// the confirmed record — never from client-supplied requirement fields.
//
// Ordering:
//   claim (owner token) → verify → paid GET → consume(owner token)
// A successful upstream response is returned only after consume succeeds.
// If consume fails, this module does not report the payment as finalized.

import {
  type Hex,
  getAddress,
  isAddress,
  recoverTypedDataAddress,
  verifyTypedData,
} from "viem";

import { X402_CHAIN_ID, X402_SUPPORTED_NETWORK, x402NetworksEquivalent } from "./x402-config";
import { assertPublicHttpsUrl } from "./x402-discover";
import {
  claimConfirmedProposal,
  consumeConfirmedProposal,
  X402_PAID_GET_TIMEOUT_MS,
  X402_PROCESSING_LEASE_SECONDS,
  type ConfirmedX402Proposal,
} from "./x402-proposal-store";
import type { X402ExactEvmAuthorization, X402PaymentPayload } from "./x402-types";

export const X402_SUBMIT_MAX_PAYMENT_HEADER_CHARS = 16_384;
export const X402_SUBMIT_MAX_RESPONSE_BYTES = 1_000_000;

const TRANSFER_WITH_AUTHORIZATION_TYPES = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;

export interface X402SubmitSuccess {
  ok: true;
  status: number;
  paymentResponse: string | null;
  body: unknown | null;
}

export interface X402SubmitFailure {
  ok: false;
  httpStatus: number;
  code:
    | "INVALID_INPUT"
    | "UNSUPPORTED_SCHEME"
    | "UNSUPPORTED_NETWORK"
    | "UNSUPPORTED_ASSET"
    | "INVALID_AMOUNT"
    | "INVALID_PAY_TO"
    | "REQUIREMENT_CHANGED"
    | "SUBMISSION_FAILED";
  message: string;
}

export type X402SubmitResult = X402SubmitSuccess | X402SubmitFailure;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUintString(value: unknown): value is string {
  return typeof value === "string" && /^[0-9]+$/.test(value);
}

function isBytes32Hex(value: unknown): value is Hex {
  return typeof value === "string" && /^0x[0-9a-fA-F]{64}$/.test(value);
}

function isSignatureHex(value: unknown): value is Hex {
  return typeof value === "string" && /^0x[0-9a-fA-F]+$/.test(value) && value.length >= 132;
}

function addressesEqual(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function fail(
  code: X402SubmitFailure["code"],
  message: string,
  httpStatus = 400,
): X402SubmitFailure {
  return { ok: false, httpStatus, code, message };
}

/**
 * Loosely-typed v2 `accepted` requirement copy as it arrives off the
 * wire (before any validation) — deliberately not narrowed to "exact"
 * so untrusted input type-checks into validateAcceptedRequirement().
 */
export interface X402AcceptedRequirementCopy {
  scheme: string;
  network: string;
  amount: string;
  asset: string;
  payTo: string;
  maxTimeoutSeconds?: number;
  extra?: Record<string, unknown>;
}

/**
 * Server-trusted payment requirement fields used to validate the v2
 * `accepted` copy carried by a payment payload. Structurally satisfied
 * by ConfirmedX402Proposal (payer-side submit) and X402PaymentRequirements
 * (resource-side tape).
 */
export interface X402TrustedPaymentRequirement {
  scheme: string;
  network: string;
  asset: string;
  payTo: string;
  maxAmountRequired: string;
}

/**
 * Decodes an X-PAYMENT / PAYMENT-SIGNATURE header value into the app's
 * X402PaymentPayload shape. Returns null for anything malformed — never
 * throws.
 *
 * Accepts both wire shapes published by real clients:
 *
 *   - x402 v2 (installed @x402/core ≥ 2.x client):
 *     `{ x402Version: 2, resource?, accepted, payload, extensions? }`.
 *     The selected payment requirement lives in `accepted`; there is NO
 *     top-level `scheme`/`network` (PaymentPayloadV2Schema). Requiring
 *     those top-level fields rejected every payload the installed client
 *     produced — that was the v2 parsing bug.
 *
 *   - legacy v1 (and this app's own pre-v2 emitter):
 *     `{ x402Version, scheme, network, payload }`.
 *
 * The decoded result always exposes `scheme`/`network` at the top level
 * (v2: taken from `accepted`) and preserves the verbatim v2 `accepted`
 * copy so callers can validate it against their own trusted requirement
 * via validateAcceptedRequirement() — client-supplied requirements are
 * never trusted on their own.
 */
export function decodeXPaymentHeader(raw: unknown): X402PaymentPayload | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  if (raw.length > X402_SUBMIT_MAX_PAYMENT_HEADER_CHARS) return null;

  try {
    const decodedJson =
      typeof atob === "function" ? atob(raw) : Buffer.from(raw, "base64").toString("utf-8");
    const parsed: unknown = JSON.parse(decodedJson);
    if (!isPlainObject(parsed)) return null;
    if (
      typeof parsed.x402Version !== "number" ||
      !Number.isInteger(parsed.x402Version) ||
      parsed.x402Version < 1
    ) {
      return null;
    }
    if (!isPlainObject(parsed.payload)) return null;
    const payload = parsed.payload;
    if (typeof payload.signature !== "string" || payload.signature.length === 0) return null;
    if (!isPlainObject(payload.authorization)) return null;
    const auth = payload.authorization;
    if (
      typeof auth.from !== "string" ||
      typeof auth.to !== "string" ||
      typeof auth.value !== "string" ||
      typeof auth.validAfter !== "string" ||
      typeof auth.validBefore !== "string" ||
      typeof auth.nonce !== "string"
    ) {
      return null;
    }
    if (!isAddress(auth.from) || !isAddress(auth.to)) return null;
    if (!isUintString(auth.value) || !isUintString(auth.validAfter) || !isUintString(auth.validBefore)) {
      return null;
    }
    if (!isBytes32Hex(auth.nonce)) return null;

    const decodedPayload = {
      signature: payload.signature,
      authorization: {
        from: auth.from,
        to: auth.to,
        value: auth.value,
        validAfter: auth.validAfter,
        validBefore: auth.validBefore,
        nonce: auth.nonce,
      },
    };

    // --- x402 v2: selected requirement carried in `accepted` -----------
    if (parsed.x402Version >= 2 && parsed.accepted !== undefined) {
      const accepted = parsed.accepted;
      // PaymentPayloadV2Schema requires `accepted` to be an object.
      if (!isPlainObject(accepted)) return null;
      if (accepted.scheme !== "exact") return null;
      if (typeof accepted.network !== "string" || accepted.network.length === 0) return null;
      if (!isUintString(accepted.amount)) return null;
      if (typeof accepted.asset !== "string" || !isAddress(accepted.asset)) return null;
      if (typeof accepted.payTo !== "string" || !isAddress(accepted.payTo)) return null;
      // Required by PaymentRequirementsV2Schema; tolerated when absent so
      // this app's own pre-v2 emitter (which omits it when the resource
      // did not advertise one) keeps working.
      if (
        accepted.maxTimeoutSeconds !== undefined &&
        (typeof accepted.maxTimeoutSeconds !== "number" ||
          !Number.isFinite(accepted.maxTimeoutSeconds) ||
          accepted.maxTimeoutSeconds <= 0)
      ) {
        return null;
      }
      if (accepted.extra !== undefined && accepted.extra !== null && !isPlainObject(accepted.extra)) {
        return null;
      }
      // Optional top-level `resource` / `extensions` must still be
      // well-formed when present (ResourceInfoSchema / record).
      if (parsed.resource !== undefined && parsed.resource !== null) {
        const resource = parsed.resource;
        if (!isPlainObject(resource) || typeof resource.url !== "string" || resource.url.length === 0) {
          return null;
        }
      }
      if (parsed.extensions !== undefined && parsed.extensions !== null && !isPlainObject(parsed.extensions)) {
        return null;
      }

      return {
        x402Version: parsed.x402Version,
        scheme: "exact",
        network: accepted.network,
        accepted: {
          scheme: "exact",
          network: accepted.network,
          amount: accepted.amount,
          asset: accepted.asset,
          payTo: accepted.payTo,
          ...(typeof accepted.maxTimeoutSeconds === "number"
            ? { maxTimeoutSeconds: accepted.maxTimeoutSeconds }
            : {}),
          ...(isPlainObject(accepted.extra) ? { extra: accepted.extra } : {}),
        },
        payload: decodedPayload,
      };
    }

    // --- legacy v1 (and this app's own pre-v2 hybrid) shape ------------
    if (parsed.scheme !== "exact") return null;
    if (typeof parsed.network !== "string") return null;

    return {
      x402Version: parsed.x402Version,
      scheme: "exact",
      network: parsed.network,
      payload: decodedPayload,
    };
  } catch {
    return null;
  }
}

/**
 * Validates the v2 `accepted` requirement copy carried by a payment
 * payload against the server's own trusted requirement (the Redis-
 * confirmed record on the submit path, the advertised tape requirement
 * on the resource path).
 *
 * v1 payloads carry no `accepted` copy and are skipped for legacy
 * compatibility — their binding is covered by the signed authorization
 * checks in verifyAgainstStoredRecord() / processTapeXPayment().
 *
 * A mismatch fails closed: the client's echoed requirement is a claim,
 * never a source of truth for scheme, network, amount, asset or payTo.
 *
 * Exported for unit tests. Production callers go through
 * submitBoundX402Payment() / processTapeXPayment().
 */
export function validateAcceptedRequirement(
  accepted: X402AcceptedRequirementCopy | undefined,
  trusted: X402TrustedPaymentRequirement,
): X402SubmitFailure | { ok: true } {
  if (!accepted) return { ok: true };

  if (accepted.scheme !== trusted.scheme) {
    return accepted.scheme === "exact"
      ? fail("REQUIREMENT_CHANGED", "The signed payment does not match the confirmed requirement.")
      : fail("UNSUPPORTED_SCHEME", "Only the exact payment scheme can be submitted.");
  }

  if (!x402NetworksEquivalent(accepted.network, trusted.network)) {
    return fail("REQUIREMENT_CHANGED", "The signed payment does not match the confirmed requirement.");
  }

  try {
    if (BigInt(accepted.amount) !== BigInt(trusted.maxAmountRequired)) {
      return fail("REQUIREMENT_CHANGED", "The signed payment does not match the confirmed requirement.");
    }
  } catch {
    return fail("INVALID_AMOUNT", "The payment amount is not valid.");
  }

  if (!addressesEqual(accepted.asset, trusted.asset)) {
    return fail("REQUIREMENT_CHANGED", "The signed payment does not match the confirmed requirement.");
  }

  if (!addressesEqual(accepted.payTo, trusted.payTo)) {
    return fail("REQUIREMENT_CHANGED", "The signed payment does not match the confirmed requirement.");
  }

  return { ok: true };
}

export function parseSubmitBody(
  rawBody: unknown,
): { ok: true; registrationId: string; xPayment: string } | X402SubmitFailure {
  if (!isPlainObject(rawBody)) {
    return fail("INVALID_INPUT", "Submit body must be a JSON object.");
  }
  const registrationId = rawBody.registrationId;
  const xPayment = rawBody.xPayment;
  if (typeof registrationId !== "string" || registrationId.length < 8) {
    return fail("INVALID_INPUT", "A payment registration is required.");
  }
  if (typeof xPayment !== "string" || xPayment.length === 0) {
    return fail("INVALID_INPUT", "A signed payment header is required.");
  }
  if (xPayment.length > X402_SUBMIT_MAX_PAYMENT_HEADER_CHARS) {
    return fail("INVALID_INPUT", "The signed payment header is not usable.");
  }
  return { ok: true, registrationId, xPayment };
}

/**
 * Re-checks a signed authorization against the Redis-confirmed record.
 *
 * Network comparison is alias-safe: `"base"`, `"base-mainnet"` and
 * `"eip155:8453"` are the same Base Mainnet identifier. Comparing the
 * raw signed wire string against the stored CAIP-2 value was the
 * REQUIREMENT_CHANGED root cause (a v1 `"base"` payload failed even
 * though both sides meant Base Mainnet).
 *
 * Exported for unit tests. Production callers go through
 * submitBoundX402Payment().
 */
export async function verifyAgainstStoredRecord(
  stored: ConfirmedX402Proposal,
  authorization: X402ExactEvmAuthorization,
  signature: string,
  signedNetwork: string,
): Promise<X402SubmitFailure | { ok: true }> {
  if (!x402NetworksEquivalent(signedNetwork, stored.network)) {
    return fail("REQUIREMENT_CHANGED", "The signed payment does not match the confirmed requirement.");
  }

  const payToMatches = addressesEqual(authorization.to, stored.payTo);
  if (!payToMatches) {
    return fail("REQUIREMENT_CHANGED", "The signed payment does not match the confirmed requirement.");
  }

  try {
    const amountMatches = BigInt(authorization.value) === BigInt(stored.maxAmountRequired);
    if (!amountMatches) {
      return fail("REQUIREMENT_CHANGED", "The signed payment does not match the confirmed requirement.");
    }
  } catch {
    return fail("INVALID_AMOUNT", "The payment amount is not valid.");
  }

  if (!isSignatureHex(signature) || !isBytes32Hex(authorization.nonce)) {
    return fail("INVALID_INPUT", "The signed payment header is not usable.");
  }

  let validAfter: bigint;
  let validBefore: bigint;
  let value: bigint;
  try {
    validAfter = BigInt(authorization.validAfter);
    validBefore = BigInt(authorization.validBefore);
    value = BigInt(authorization.value);
  } catch {
    return fail("INVALID_AMOUNT", "The payment amount is not valid.");
  }

  const nowSeconds = BigInt(Math.floor(Date.now() / 1000));
  if (validAfter > nowSeconds) {
    return fail("INVALID_INPUT", "This payment authorization is not valid yet.");
  }
  if (validBefore <= nowSeconds) {
    return fail("INVALID_INPUT", "This payment authorization has expired.");
  }

  const domain = {
    name: stored.eip712Name,
    version: stored.eip712Version,
    chainId: X402_CHAIN_ID,
    verifyingContract: getAddress(stored.asset),
  };
  const payer = getAddress(authorization.from);
  const message = {
    from: payer,
    to: getAddress(authorization.to),
    value,
    validAfter,
    validBefore,
    nonce: authorization.nonce as Hex,
  };

  try {
    const matchesPayer = await verifyTypedData({
      address: payer,
      domain,
      types: TRANSFER_WITH_AUTHORIZATION_TYPES,
      primaryType: "TransferWithAuthorization",
      message,
      signature: signature as Hex,
    });
    if (!matchesPayer) {
      return fail("REQUIREMENT_CHANGED", "The signed payment does not match the confirmed requirement.");
    }
    const recovered = await recoverTypedDataAddress({
      domain,
      types: TRANSFER_WITH_AUTHORIZATION_TYPES,
      primaryType: "TransferWithAuthorization",
      message,
      signature: signature as Hex,
    });
    if (!addressesEqual(recovered, authorization.from)) {
      return fail("REQUIREMENT_CHANGED", "The signed payment does not match the confirmed requirement.");
    }
  } catch {
    return fail("REQUIREMENT_CHANGED", "The signed payment does not match the confirmed requirement.");
  }

  if (stored.network !== X402_SUPPORTED_NETWORK && !x402NetworksEquivalent(stored.network, X402_SUPPORTED_NETWORK)) {
    return fail("UNSUPPORTED_NETWORK", "Only Base Mainnet payments can be submitted.");
  }

  return { ok: true };
}

function sanitizeUpstreamBody(value: unknown): unknown | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") {
    return value.length > 8_192 ? null : value;
  }
  if (!isPlainObject(value) && !Array.isArray(value)) return null;
  const json = JSON.stringify(value);
  if (json.length > 8_192) return null;
  if (/x-payment|private key|seed phrase|secret/i.test(json)) return null;
  return value;
}

async function readBoundedBody(response: Response): Promise<unknown | null> {
  const contentLength = response.headers.get("content-length");
  if (contentLength) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > X402_SUBMIT_MAX_RESPONSE_BYTES) return null;
  }
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > X402_SUBMIT_MAX_RESPONSE_BYTES) return null;
  if (buffer.byteLength === 0) return null;
  const text = new TextDecoder().decode(buffer);
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json")) return sanitizeUpstreamBody(text);
  try {
    return sanitizeUpstreamBody(JSON.parse(text) as unknown);
  } catch {
    return null;
  }
}

function storedProtocolVersion(stored: ConfirmedX402Proposal): number {
  if (typeof stored.x402Version === "number" && stored.x402Version >= 1) {
    return stored.x402Version;
  }
  const wire = stored.wireNetwork ?? stored.network;
  if (wire === "base" || wire === "base-mainnet") return 1;
  return 2;
}

function paidRequestHeaders(stored: ConfirmedX402Proposal, xPayment: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (storedProtocolVersion(stored) >= 2) {
    // x402 v2 (PayAI, current Coinbase spec): PAYMENT-SIGNATURE.
    // PayAI's 402 body is literally "PAYMENT-SIGNATURE header is required".
    headers["PAYMENT-SIGNATURE"] = xPayment;
  } else {
    headers["X-PAYMENT"] = xPayment;
  }
  return headers;
}

function readSettlementHeader(response: Response): string | null {
  return (
    response.headers.get("PAYMENT-RESPONSE") ??
    response.headers.get("payment-response") ??
    response.headers.get("X-PAYMENT-RESPONSE") ??
    response.headers.get("x-payment-response")
  );
}

function paidGetTimeoutMs(): number {
  const leaseBudgetMs = Math.max(1_000, (X402_PROCESSING_LEASE_SECONDS - 5) * 1000);
  return Math.min(X402_PAID_GET_TIMEOUT_MS, leaseBudgetMs);
}

function paidGetSignal(): AbortSignal {
  const ms = paidGetTimeoutMs();
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    return AbortSignal.timeout(ms);
  }
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = "name" in error ? String(error.name) : "";
  return name === "AbortError" || name === "TimeoutError";
}

function mapStoreFailure(code: string, message: string): X402SubmitFailure {
  if (code === "NOT_FOUND") return fail("INVALID_INPUT", message);
  if (code === "CONSUMED" || code === "BUSY" || code === "STALE_CLAIM") {
    return fail("SUBMISSION_FAILED", message, 409);
  }
  return fail("SUBMISSION_FAILED", message, 503);
}

export async function submitBoundX402Payment(rawBody: unknown): Promise<X402SubmitResult> {
  const parsedBody = parseSubmitBody(rawBody);
  if (!parsedBody.ok) return parsedBody;

  const decoded = decodeXPaymentHeader(parsedBody.xPayment);
  if (!decoded) {
    return fail("INVALID_INPUT", "The signed payment header is not usable.");
  }

  const claimed = await claimConfirmedProposal(parsedBody.registrationId);
  if (!claimed.ok) {
    return mapStoreFailure(claimed.code, claimed.message);
  }

  const stored = claimed.record;

  // v2 payloads echo the requirement the client says it accepted —
  // validate that copy against OUR confirmed record before anything else.
  // Never trust client-supplied payment requirements.
  const acceptedCheck = validateAcceptedRequirement(decoded.accepted, stored);
  if (!acceptedCheck.ok) {
    return acceptedCheck;
  }

  const verified = await verifyAgainstStoredRecord(
    stored,
    decoded.payload.authorization,
    decoded.payload.signature,
    decoded.network,
  );
  if (!verified.ok) {
    return verified;
  }

  let resourceUrl: URL;
  try {
    resourceUrl = assertPublicHttpsUrl(stored.resource);
  } catch {
    return fail("INVALID_INPUT", "The resource URL is not valid.");
  }

  let response: Response;
  try {
    response = await fetch(resourceUrl, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      signal: paidGetSignal(),
      headers: paidRequestHeaders(stored, parsedBody.xPayment),
    });
  } catch (error) {
    console.error("x402 submit: upstream_fetch_failed", { host: resourceUrl.hostname });
    if (isAbortError(error)) {
      return fail(
        "SUBMISSION_FAILED",
        "The resource server did not respond before the payment submission timed out.",
        504,
      );
    }
    return fail(
      "SUBMISSION_FAILED",
      "Could not reach the resource server to submit this payment.",
      502,
    );
  }

  const consumed = await consumeConfirmedProposal(
    parsedBody.registrationId,
    claimed.claimToken,
  );
  if (!consumed.ok) {
    console.error("x402 submit: consume_failed", {
      host: resourceUrl.hostname,
      code: consumed.code,
    });
    return mapStoreFailure(
      consumed.code,
      "The payment request reached the resource, but this registration could not be finalized. It was not marked settled.",
    );
  }

  const paymentResponse = readSettlementHeader(response);

  let body: unknown | null = null;
  try {
    body = await readBoundedBody(response);
  } catch {
    body = null;
  }

  if (response.status === 402) {
    const errField =
      isPlainObject(body) && typeof body.error === "string"
        ? body.error.slice(0, 200)
        : null;
    console.error("x402 submit: resource_rejected_payment", {
      host: resourceUrl.hostname,
      protocolVersion: storedProtocolVersion(stored),
      wireNetwork: stored.wireNetwork ?? stored.network,
      error: errField,
    });
  }

  return {
    ok: true,
    status: response.status,
    paymentResponse,
    body,
  };
}
