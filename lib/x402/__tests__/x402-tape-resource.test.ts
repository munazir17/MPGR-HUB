// lib/x402/__tests__/x402-tape-resource.test.ts
//
// Resource-server side of the paid tape: pricing config, the 402
// requirement body, and the fail-closed payment pipeline. Signature
// checks use REAL EIP-3009 typed-data signing (viem local account) —
// the facilitator HTTP calls are the only mocked dependency.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { privateKeyToAccount } from "viem/accounts";

import { PaymentPayloadV2Schema, PaymentRequirementsV2Schema } from "@x402/core/schemas";

import { BASE_USDC } from "@/lib/trade/trade-config";
import {
  X402_CHAIN_ID,
  X402_SUPPORTED_NETWORK,
  resolveEip712Domain,
} from "@/lib/x402/x402-config";
import {
  buildTapePaymentRequiredBody,
  buildTapePaymentRequirement,
  encodeSettlementHeader,
  facilitatorBearerForRequest,
  parseFacilitatorSettlePayload,
  parseFacilitatorVerifyPayload,
  processTapeXPayment,
  tapeResourceUrl,
  x402TapeFacilitatorConfig,
  x402TapePayTo,
  x402TapePriceUsdcRaw,
  type X402TapeFacilitatorDeps,
} from "@/lib/x402/x402-tape-resource";
import type { X402PaymentRequirements } from "@/lib/x402/x402-types";

const PAY_TO = "0xE8e26183C0F8C44D8A46B9D2b78b0F2A0f7e5a6d";
// TEST-ONLY signer. Deliberately derived from a repeated byte rather
// than written as a literal 64-hex key: it controls no funds on any
// network, and no secret-looking string is committed to the repo (this
// keeps secret scanners such as GitLeaks' generic-api-key rule quiet,
// matching the attacker key constructed the same way below).
const PAYER_KEY = `0x${"59".repeat(32)}` as `0x${string}`;
const RESOURCE_URL = "https://mpgrhub.xyz/api/x402/tape";

const account = privateKeyToAccount(PAYER_KEY);

function stubEnv() {
  vi.stubEnv("X402_TAPE_PAY_TO", PAY_TO);
  vi.stubEnv("X402_TAPE_FACILITATOR_URL", "https://facilitator.test/x402");
}

async function signPaymentHeader(options: {
  to?: string;
  value?: bigint;
  validAfter?: bigint;
  validBefore?: bigint;
  nonce?: `0x${string}`;
  asset?: `0x${string}`;
  network?: string;
  /** Field-level overrides for the v2 `accepted` copy (mismatch fixtures). */
  accepted?: Partial<{
    scheme: string;
    network: string;
    amount: string;
    asset: string;
    payTo: string;
    maxTimeoutSeconds: number;
  }>;
  /** Emit the legacy hybrid shape (top-level scheme/network, no accepted). */
  legacyShape?: boolean;
} = {}): Promise<string> {
  const asset = options.asset ?? (BASE_USDC as `0x${string}`);
  const domainConfig = resolveEip712Domain(asset, undefined)!;
  const message = {
    from: account.address,
    to: (options.to ?? PAY_TO) as `0x${string}`,
    value: options.value ?? 20_000n,
    validAfter: options.validAfter ?? 0n,
    validBefore: options.validBefore ?? BigInt(Math.floor(Date.now() / 1000) + 60),
    nonce: options.nonce ?? ("0x" + "11".repeat(32)) as `0x${string}`,
  };
  const signature = await account.signTypedData({
    domain: {
      name: domainConfig.domain.name,
      version: domainConfig.domain.version,
      chainId: X402_CHAIN_ID,
      verifyingContract: asset,
    },
    types: {
      TransferWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
      ],
    },
    primaryType: "TransferWithAuthorization",
    message,
  });

  const authorization = {
    ...message,
    value: message.value.toString(),
    validAfter: message.validAfter.toString(),
    validBefore: message.validBefore.toString(),
  };
  const network = options.network ?? X402_SUPPORTED_NETWORK;
  const payload = options.legacyShape
    ? // Pre-v2 hybrid: top-level scheme/network, no accepted copy.
      {
        x402Version: 2,
        scheme: "exact",
        network,
        payload: { signature, authorization },
      }
    : // The exact shape the installed @x402/core 2.x client emits
      // (PaymentPayloadV2Schema): accepted requirement copy + optional
      // resource, NO top-level scheme/network.
      {
        x402Version: 2,
        resource: {
          url: RESOURCE_URL,
          description: "MPGR / Base Stocks live tape snapshot",
          mimeType: "application/json",
        },
        accepted: {
          scheme: options.accepted?.scheme ?? "exact",
          network: options.accepted?.network ?? network,
          amount: options.accepted?.amount ?? "20000",
          asset: options.accepted?.asset ?? (asset as string),
          payTo: options.accepted?.payTo ?? (options.to ?? PAY_TO),
          maxTimeoutSeconds: options.accepted?.maxTimeoutSeconds ?? 60,
          extra: { name: domainConfig.domain.name, version: domainConfig.domain.version },
        },
        payload: { signature, authorization },
      };
  return Buffer.from(JSON.stringify(payload), "utf-8").toString("base64");
}

function facilitatorDeps(overrides: {
  verify?: { ok: boolean; status: number; payload: Record<string, unknown> | null };
  settle?: { ok: boolean; status: number; payload: Record<string, unknown> | null };
} = {}): X402TapeFacilitatorDeps & {
  calls: string[];
  bodies: Array<{ url: string; body: Record<string, unknown> }>;
} {
  const calls: string[] = [];
  const bodies: Array<{ url: string; body: Record<string, unknown> }> = [];
  return {
    calls,
    bodies,
    nowSeconds: () => Math.floor(Date.now() / 1000),
    postJson: vi.fn(async (url: string, body: unknown) => {
      calls.push(url);
      bodies.push({ url, body: body as Record<string, unknown> });
      if (url.endsWith("/verify")) {
        return overrides.verify ?? { ok: true, status: 200, payload: { isValid: true, invalidReason: null } };
      }
      return (
        overrides.settle ?? {
          ok: true,
          status: 200,
          payload: { success: true, transaction: "0xabc123", network: "base", payer: account.address },
        }
      );
    }),
  };
}

function requirement(): X402PaymentRequirements {
  return buildTapePaymentRequirement(RESOURCE_URL, PAY_TO as `0x${string}`);
}

describe("x402 tape pricing + requirement", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults to 20000 atomic USDC (0.02) and respects the env override", () => {
    expect(x402TapePriceUsdcRaw()).toBe(20_000n);
    vi.stubEnv("X402_TAPE_PRICE_USDC_RAW", "50000");
    expect(x402TapePriceUsdcRaw()).toBe(50_000n);
  });

  it("refuses absurd or malformed price overrides (falls back, never 0)", () => {
    vi.stubEnv("X402_TAPE_PRICE_USDC_RAW", "0");
    expect(x402TapePriceUsdcRaw()).toBe(20_000n);
    vi.stubEnv("X402_TAPE_PRICE_USDC_RAW", "-5");
    expect(x402TapePriceUsdcRaw()).toBe(20_000n);
    vi.stubEnv("X402_TAPE_PRICE_USDC_RAW", "999999999999");
    expect(x402TapePriceUsdcRaw()).toBe(20_000n);
    vi.stubEnv("X402_TAPE_PRICE_USDC_RAW", "abc");
    expect(x402TapePriceUsdcRaw()).toBe(20_000n);
  });

  it("payTo is null unless a valid address is configured", () => {
    expect(x402TapePayTo()).toBeNull();
    vi.stubEnv("X402_TAPE_PAY_TO", "not-an-address");
    expect(x402TapePayTo()).toBeNull();
    vi.stubEnv("X402_TAPE_PAY_TO", PAY_TO);
    expect(x402TapePayTo()?.toLowerCase()).toBe(PAY_TO.toLowerCase());
  });

  it("builds a standard x402 payment-required body for USDC on Base", () => {
    const body = buildTapePaymentRequiredBody(RESOURCE_URL, PAY_TO as `0x${string}`);
    expect(body.x402Version).toBe(2);
    expect(body.accepts).toHaveLength(1);
    const accept = body.accepts[0] as unknown as Record<string, unknown>;
    expect(accept.scheme).toBe("exact");
    expect(accept.network).toBe("eip155:8453");
    expect(accept.asset).toBe(BASE_USDC);
    expect(accept.amount).toBe("20000");
    expect(accept).not.toHaveProperty("maxAmountRequired");
    expect(String(accept.payTo).toLowerCase()).toBe(PAY_TO.toLowerCase());
    expect(body.resource).toEqual({
      url: RESOURCE_URL,
      description: "MPGR / Base Stocks live tape snapshot",
      mimeType: "application/json",
    });
    expect(accept).not.toHaveProperty("resource");
    expect(accept).not.toHaveProperty("description");
    expect(accept).not.toHaveProperty("mimeType");
    const extra = accept.extra as Record<string, unknown>;
    expect(extra.name).toBe("USD Coin");
    expect(extra.version).toBe("2");
  });

  it("derives the absolute resource URL from the request or APP_ORIGIN", () => {
    expect(tapeResourceUrl("https://mpgrhub.xyz/api/x402/tape?x=1")).toBe(RESOURCE_URL);
    vi.stubEnv("APP_ORIGIN", "https://example.com/");
    expect(tapeResourceUrl(null)).toBe("https://example.com/api/x402/tape");
  });

  it("advertises the proxy-forwarded host as the resource, not the server bind address", () => {
    // Ephemeral preview: TLS terminates upstream, so request.url reports the
    // bind address. A 402 body advertising that would make clients sign a
    // payment for a resource URL they never requested.
    vi.stubEnv("APP_ORIGIN", "");
    vi.stubEnv("APP_ORIGIN_ALLOW_REQUEST_DERIVED", "1");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "");
    const request = new Request("http://0.0.0.0:3000/api/x402/tape", {
      headers: { host: "3000-sandbox-preview.e2b.app", "x-forwarded-proto": "https" },
    });
    expect(request.url).toBe("http://0.0.0.0:3000/api/x402/tape");
    expect(tapeResourceUrl(request)).toBe("https://3000-sandbox-preview.e2b.app/api/x402/tape");
  });

  it("still lets a configured APP_ORIGIN win over request derivation", () => {
    vi.stubEnv("APP_ORIGIN", "https://example.com/");
    vi.stubEnv("APP_ORIGIN_ALLOW_REQUEST_DERIVED", "1");
    const request = new Request("http://0.0.0.0:3000/api/x402/tape", {
      headers: { host: "3000-sandbox-preview.e2b.app", "x-forwarded-proto": "https" },
    });
    expect(tapeResourceUrl(request)).toBe("https://example.com/api/x402/tape");
  });

  it("prefers the CDP facilitator when CDP keys exist, else the public one", () => {
    stubEnv();
    expect(x402TapeFacilitatorConfig()?.baseUrl).toBe("https://facilitator.test/x402");
    vi.unstubAllEnvs();
    vi.stubEnv("CDP_API_KEY_ID", "");
    vi.stubEnv("CDP_API_KEY_SECRET", "");
    const publicConfig = x402TapeFacilitatorConfig();
    expect(publicConfig?.baseUrl).toBe("https://x402.org/facilitator");
    expect(publicConfig?.bearer).toBeNull();
    expect(publicConfig?.kind).toBe("public");
  });

  it("mints separate CDP JWTs bound to the exact verify and settle endpoint paths", () => {
    vi.stubEnv("X402_TAPE_FACILITATOR_URL", "");
    vi.stubEnv("CDP_API_KEY_ID", "organizations/test/apiKeys/test-key");
    // Test-only Ed25519 seed; no production credential or funds.
    vi.stubEnv("CDP_API_KEY_SECRET", Buffer.from(new Uint8Array(32).fill(7)).toString("base64"));
    const config = x402TapeFacilitatorConfig();
    expect(config?.kind).toBe("cdp");
    expect(config?.bearer).toBeNull();
    const verify = facilitatorBearerForRequest(config!, "https://api.cdp.coinbase.com/platform/v2/x402/verify")!;
    const settle = facilitatorBearerForRequest(config!, "https://api.cdp.coinbase.com/platform/v2/x402/settle")!;
    const decodePayload = (token: string) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    expect(decodePayload(verify).uri).toBe("POST api.cdp.coinbase.com/platform/v2/x402/verify");
    expect(decodePayload(settle).uri).toBe("POST api.cdp.coinbase.com/platform/v2/x402/settle");
    expect(verify).not.toBe(settle);
  });
});

describe("processTapeXPayment — fail closed", () => {
  beforeEach(() => {
    stubEnv();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("missing header → MISSING_PAYMENT", async () => {
    const result = await processTapeXPayment(null, requirement(), facilitatorDeps());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("MISSING_PAYMENT");
  });

  it("garbage header → INVALID_PAYMENT", async () => {
    const result = await processTapeXPayment("not-base64-json!!", requirement(), facilitatorDeps());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("INVALID_PAYMENT");
  });

  it("wrong network → INVALID_PAYMENT", async () => {
    const header = await signPaymentHeader({ network: "eip155:1" });
    const result = await processTapeXPayment(header, requirement(), facilitatorDeps());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("INVALID_PAYMENT");
  });

  it("wrong payTo → INVALID_PAYMENT", async () => {
    const header = await signPaymentHeader({ to: "0x000000000000000000000000000000000000dEaD" });
    const result = await processTapeXPayment(header, requirement(), facilitatorDeps());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("INVALID_PAYMENT");
  });

  it("underpayment → INVALID_PAYMENT", async () => {
    const header = await signPaymentHeader({ value: 19_999n });
    const result = await processTapeXPayment(header, requirement(), facilitatorDeps());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("INVALID_PAYMENT");
  });

  it("expired window → INVALID_PAYMENT", async () => {
    const header = await signPaymentHeader({ validBefore: BigInt(Math.floor(Date.now() / 1000) - 10) });
    const result = await processTapeXPayment(header, requirement(), facilitatorDeps());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("INVALID_PAYMENT");
  });

  it("signature by a different key → INVALID_PAYMENT (real crypto check)", async () => {
    const header = await signPaymentHeader();
    // Swap in a signature from another account over the same message.
    const decoded = JSON.parse(Buffer.from(header, "base64").toString("utf-8"));
    const attacker = privateKeyToAccount(`0x${"22".repeat(32)}` as `0x${string}`);
    const domainConfig = resolveEip712Domain(BASE_USDC, undefined)!;
    decoded.payload.signature = await attacker.signTypedData({
      domain: {
        name: domainConfig.domain.name,
        version: domainConfig.domain.version,
        chainId: X402_CHAIN_ID,
        verifyingContract: BASE_USDC as `0x${string}`,
      },
      types: {
        TransferWithAuthorization: [
          { name: "from", type: "address" },
          { name: "to", type: "address" },
          { name: "value", type: "uint256" },
          { name: "validAfter", type: "uint256" },
          { name: "validBefore", type: "uint256" },
          { name: "nonce", type: "bytes32" },
        ],
      },
      primaryType: "TransferWithAuthorization",
      message: {
        from: account.address,
        to: PAY_TO as `0x${string}`,
        value: BigInt(decoded.payload.authorization.value),
        validAfter: BigInt(decoded.payload.authorization.validAfter),
        validBefore: BigInt(decoded.payload.authorization.validBefore),
        nonce: decoded.payload.authorization.nonce,
      },
    });
    const forged = Buffer.from(JSON.stringify(decoded), "utf-8").toString("base64");
    const result = await processTapeXPayment(forged, requirement(), facilitatorDeps());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("INVALID_PAYMENT");
  });

  it("facilitator says invalid → PAYMENT_REJECTED", async () => {
    const header = await signPaymentHeader();
    const deps = facilitatorDeps({
      verify: { ok: true, status: 200, payload: { isValid: false, invalidReason: "insufficient balance" } },
    });
    const result = await processTapeXPayment(header, requirement(), deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("PAYMENT_REJECTED");
      expect(result.message).toContain("insufficient balance");
    }
    expect(deps.calls.some((url) => url.endsWith("/settle"))).toBe(false);
  });

  it("facilitator 5xx on verify → FACILITATOR_UNAVAILABLE, not rejected", async () => {
    const header = await signPaymentHeader();
    const deps = facilitatorDeps({ verify: { ok: false, status: 503, payload: null } });
    const result = await processTapeXPayment(header, requirement(), deps);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("FACILITATOR_UNAVAILABLE");
  });

  it("settle failure → PAYMENT_REJECTED and no success settlement", async () => {
    const header = await signPaymentHeader();
    const deps = facilitatorDeps({
      settle: { ok: true, status: 200, payload: { success: false, errorReason: "transfer reverted" } },
    });
    const result = await processTapeXPayment(header, requirement(), deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("PAYMENT_REJECTED");
      expect(result.message).toContain("transfer reverted");
    }
  });
});

describe("processTapeXPayment — happy path", () => {
  beforeEach(() => {
    stubEnv();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("valid signed payment + facilitator verify/settle → settlement with tx and header", async () => {
    const header = await signPaymentHeader();
    const deps = facilitatorDeps();
    const result = await processTapeXPayment(header, requirement(), deps);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payer.toLowerCase()).toBe(account.address.toLowerCase());
      expect(result.settlement.success).toBe(true);
      expect(result.settlement.transaction).toBe("0xabc123");
      expect(deps.calls).toEqual([
        "https://facilitator.test/x402/verify",
        "https://facilitator.test/x402/settle",
      ]);
      // X-PAYMENT-RESPONSE header round-trips through the client decoder.
      const decoded = JSON.parse(Buffer.from(result.paymentResponseHeader, "base64").toString("utf-8"));
      expect(decoded.success).toBe(true);
      expect(decoded.transaction).toBe("0xabc123");
    }
  });

  it("overpayment (>= required) is accepted at the required amount", async () => {
    const header = await signPaymentHeader({ value: 25_000n });
    const result = await processTapeXPayment(header, requirement(), facilitatorDeps());
    expect(result.ok).toBe(true);
  });
});

describe("processTapeXPayment — x402 v2 accepted + facilitator wire shape", () => {
  beforeEach(() => {
    stubEnv();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sends the facilitator verify/settle request in the x402 v2 schema", async () => {
    const header = await signPaymentHeader();
    const deps = facilitatorDeps();
    const result = await processTapeXPayment(header, requirement(), deps);

    expect(result.ok).toBe(true);
    expect(deps.bodies).toHaveLength(2);
    const [verify, settle] = deps.bodies;

    // Request envelope: { x402Version, paymentPayload, paymentRequirements }
    expect(verify.body.x402Version).toBe(2);
    expect(PaymentPayloadV2Schema.safeParse(verify.body.paymentPayload).success).toBe(true);
    expect(PaymentRequirementsV2Schema.safeParse(verify.body.paymentRequirements).success).toBe(true);

    type FacilitatorWirePayload = {
      x402Version: number;
      accepted: Record<string, unknown>;
      payload: { signature: string; authorization: Record<string, unknown> };
      resource: Record<string, unknown>;
    };
    const paymentPayload = verify.body.paymentPayload as FacilitatorWirePayload;
    // v2 payloads have no top-level scheme/network — only `accepted`.
    expect(paymentPayload).not.toHaveProperty("scheme");
    expect(paymentPayload).not.toHaveProperty("network");
    // The accepted copy is rebuilt from OUR trusted requirement — the
    // client's copy is validated but never forwarded.
    expect(paymentPayload.accepted).toEqual({
      scheme: "exact",
      network: X402_SUPPORTED_NETWORK,
      amount: "20000",
      asset: BASE_USDC,
      payTo: PAY_TO,
      maxTimeoutSeconds: 60,
      extra: { name: "USD Coin", version: "2", decimals: 6 },
    });
    expect(paymentPayload.resource).toEqual({
      url: RESOURCE_URL,
      description: "MPGR / Base Stocks live tape snapshot",
      mimeType: "application/json",
    });
    // The buyer's signature and authorization are forwarded untouched.
    const clientPayload = JSON.parse(Buffer.from(header, "base64").toString("utf-8")) as {
      payload: { signature: string; authorization: Record<string, unknown> };
    };
    expect(paymentPayload.payload.signature).toBe(clientPayload.payload.signature);
    expect(paymentPayload.payload.authorization).toEqual(clientPayload.payload.authorization);

    // Requirements use the v2 field names only (amount, not maxAmountRequired).
    const paymentRequirements = verify.body.paymentRequirements as Record<string, unknown>;
    expect(paymentRequirements.amount).toBe("20000");
    expect(paymentRequirements).not.toHaveProperty("maxAmountRequired");
    expect(paymentRequirements).not.toHaveProperty("resource");

    // Settlement is requested with the identical body.
    expect(settle.body).toEqual(verify.body);
  });

  it("rejects a v2 payload whose accepted copy does not match our requirement", async () => {
    const mismatchHeaders = [
      await signPaymentHeader({ accepted: { network: "eip155:1" } }),
      await signPaymentHeader({ accepted: { amount: "99999" } }),
      await signPaymentHeader({ accepted: { asset: "0x1111111111111111111111111111111111111111" } }),
      await signPaymentHeader({ accepted: { payTo: "0x2222222222222222222222222222222222222222" } }),
    ];
    for (const header of mismatchHeaders) {
      const deps = facilitatorDeps();
      const result = await processTapeXPayment(header, requirement(), deps);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe("INVALID_PAYMENT");
      // Fails closed before the facilitator is ever contacted.
      expect(deps.calls).toEqual([]);
    }

    // A non-exact accepted scheme is refused at decode.
    const schemeDeps = facilitatorDeps();
    const schemeHeader = await signPaymentHeader({ accepted: { scheme: "upto" } });
    const schemeResult = await processTapeXPayment(schemeHeader, requirement(), schemeDeps);
    expect(schemeResult.ok).toBe(false);
    if (!schemeResult.ok) expect(schemeResult.code).toBe("INVALID_PAYMENT");
    expect(schemeDeps.calls).toEqual([]);
  });

  it("still accepts the legacy hybrid header shape (top-level scheme/network, no accepted)", async () => {
    const header = await signPaymentHeader({ legacyShape: true });
    const deps = facilitatorDeps();
    const result = await processTapeXPayment(header, requirement(), deps);
    expect(result.ok).toBe(true);
    expect(deps.calls).toEqual([
      "https://facilitator.test/x402/verify",
      "https://facilitator.test/x402/settle",
    ]);
  });
});

describe("facilitator payload parsers tolerate v1/v2/CDP shapes", () => {
  it("parses verify payloads", () => {
    expect(parseFacilitatorVerifyPayload({ isValid: true }).isValid).toBe(true);
    expect(parseFacilitatorVerifyPayload({ payment: { isValid: false, invalidReason: "bad nonce" } }))
      .toEqual({ isValid: false, invalidReason: "bad nonce" });
    expect(parseFacilitatorVerifyPayload(null).isValid).toBe(false);
    expect(parseFacilitatorVerifyPayload({ weird: true }).isValid).toBe(false);
  });

  it("parses settle payloads including nested transaction objects", () => {
    expect(parseFacilitatorSettlePayload({ success: true, transaction: "0x1" })?.transaction).toBe("0x1");
    expect(
      parseFacilitatorSettlePayload({ payment: { success: true, transaction: { hash: "0x2" } } })?.transaction,
    ).toBe("0x2");
    expect(parseFacilitatorSettlePayload({ success: false, errorMessage: "nope" })?.errorReason).toBe("nope");
    expect(parseFacilitatorSettlePayload({ nothing: true })).toBeNull();
  });

  it("encodes settlement headers as base64 JSON", () => {
    const header = encodeSettlementHeader({ success: true, transaction: "0x9" });
    expect(JSON.parse(Buffer.from(header, "base64").toString("utf-8"))).toEqual({
      success: true,
      transaction: "0x9",
    });
  });
});
