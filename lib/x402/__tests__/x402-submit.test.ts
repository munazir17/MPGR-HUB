import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAddress, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

import { x402Client } from "@x402/core/client";
import { encodePaymentSignatureHeader } from "@x402/core/http";
import { isPaymentPayload } from "@x402/core/schemas";
import { ExactEvmScheme, toClientEvmSigner } from "@x402/evm";

import type { ConfirmedX402Proposal } from "../x402-proposal-store";

const { mockClaim, mockConsume } = vi.hoisted(() => ({
  mockClaim: vi.fn(),
  mockConsume: vi.fn(),
}));

vi.mock("../x402-proposal-store", () => ({
  claimConfirmedProposal: (...args: unknown[]) => mockClaim(...args),
  consumeConfirmedProposal: (...args: unknown[]) => mockConsume(...args),
  X402_PAID_GET_TIMEOUT_MS: 20_000,
  X402_PROCESSING_LEASE_SECONDS: 30,
}));

const {
  decodeXPaymentHeader,
  parseSubmitBody,
  validateAcceptedRequirement,
  verifyAgainstStoredRecord,
  submitBoundX402Payment,
} = await import("../x402-submit");
const { X402_SUPPORTED_NETWORK, X402_CHAIN_ID } = await import("../x402-config");

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const PAY_TO = "0x2a835A505d4Ea32372Cc420d2663b885cE089453";
const RESOURCE = "https://x402.payai.network/api/base/paid-content";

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

function base64Json(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf-8").toString("base64");
}

interface SignOptions {
  value?: string;
  to?: string;
  validAfter?: string;
  validBefore?: string;
  network?: string;
  eip712Name?: string;
  eip712Version?: string;
  /**
   * Header shape. 2 (default) emits the real x402 v2 wire shape
   * (accepted requirement copy, no top-level scheme/network); 1 emits
   * the legacy v1 shape.
   */
  version?: 1 | 2;
  /** Field-level overrides for the v2 `accepted` copy (mismatch fixtures). */
  accepted?: Partial<{
    scheme: string;
    network: string;
    amount: string;
    asset: string;
    payTo: string;
    maxTimeoutSeconds: number;
  }>;
}

interface SignedAuthorization {
  from: string;
  to: string;
  value: string;
  validAfter: string;
  validBefore: string;
  nonce: Hex;
}

interface DecodedLikePayload {
  x402Version: number;
  scheme?: string;
  network?: string;
  resource?: { url: string; description?: string; mimeType?: string };
  accepted?: {
    scheme: string;
    network: string;
    amount: string;
    asset: string;
    payTo: string;
    maxTimeoutSeconds?: number;
    extra?: Record<string, unknown>;
  };
  payload: { signature: string; authorization: SignedAuthorization };
}

async function signAuthorization(opts?: SignOptions) {
  const account = privateKeyToAccount(generatePrivateKey());
  const now = BigInt(Math.floor(Date.now() / 1000));
  const authorization: SignedAuthorization = {
    from: account.address,
    to: opts?.to ?? PAY_TO,
    value: opts?.value ?? "10000",
    validAfter: opts?.validAfter ?? "0",
    validBefore: opts?.validBefore ?? (now + 300n).toString(),
    nonce: ("0x" + "11".repeat(32)) as Hex,
  };
  const domain = {
    name: opts?.eip712Name ?? "USD Coin",
    version: opts?.eip712Version ?? "2",
    chainId: X402_CHAIN_ID,
    verifyingContract: getAddress(USDC),
  };
  const signature = await account.signTypedData({
    domain,
    types: TRANSFER_WITH_AUTHORIZATION_TYPES,
    primaryType: "TransferWithAuthorization",
    message: {
      from: getAddress(authorization.from),
      to: getAddress(authorization.to),
      value: BigInt(authorization.value),
      validAfter: BigInt(authorization.validAfter),
      validBefore: BigInt(authorization.validBefore),
      nonce: authorization.nonce,
    },
  });

  const network = opts?.network ?? "eip155:8453";
  const payload: DecodedLikePayload =
    (opts?.version ?? 2) === 1
      ? {
          // Legacy v1: top-level scheme/network, no accepted copy.
          x402Version: 1,
          scheme: "exact" as const,
          network,
          payload: { signature, authorization },
        }
      : {
          // The exact shape the installed @x402/core 2.x client emits
          // (PaymentPayloadV2Schema): selected requirement in
          // `accepted`, optional top-level `resource`, NO top-level
          // scheme/network.
          x402Version: 2,
          resource: {
            url: RESOURCE,
            description: "MPGR / Base Stocks live tape snapshot",
            mimeType: "application/json",
          },
          accepted: {
            scheme: opts?.accepted?.scheme ?? "exact",
            network: opts?.accepted?.network ?? network,
            amount: opts?.accepted?.amount ?? "10000",
            asset: opts?.accepted?.asset ?? USDC,
            payTo: opts?.accepted?.payTo ?? opts?.to ?? PAY_TO,
            maxTimeoutSeconds: opts?.accepted?.maxTimeoutSeconds ?? 300,
            extra: { name: opts?.eip712Name ?? "USD Coin", version: opts?.eip712Version ?? "2" },
          },
          payload: { signature, authorization },
        };
  const xPayment = base64Json(payload);
  return { account, authorization, signature, xPayment, payload };
}

function storedRecord(
  overrides: Partial<ConfirmedX402Proposal> = {},
): ConfirmedX402Proposal {
  return {
    registrationId: "reg_test_abcdef",
    proposalId: "x402_abc",
    resource: RESOURCE,
    scheme: "exact",
    network: X402_SUPPORTED_NETWORK,
    x402Version: 2,
    wireNetwork: "eip155:8453",
    asset: USDC,
    maxAmountRequired: "10000",
    payTo: PAY_TO,
    maxTimeoutSeconds: 300,
    eip712Name: "USD Coin",
    eip712Version: "2",
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
    status: "processing",
    ...overrides,
  };
}

beforeEach(() => {
  mockClaim.mockReset();
  mockConsume.mockReset();
  vi.unstubAllGlobals();
});

describe("parseSubmitBody", () => {
  it("accepts a well-formed registration + xPayment", () => {
    const result = parseSubmitBody({
      registrationId: "reg_12345678",
      xPayment: "abc",
    });
    expect(result.ok).toBe(true);
  });

  it("rejects missing or tiny registration ids and empty headers", () => {
    expect(parseSubmitBody(null).ok).toBe(false);
    expect(parseSubmitBody({ registrationId: "short", xPayment: "abc" }).ok).toBe(false);
    expect(parseSubmitBody({ registrationId: "reg_12345678", xPayment: "" }).ok).toBe(false);
  });
});

describe("decodeXPaymentHeader", () => {
  it("round-trips a valid x402 v2 exact/EVM payload (accepted copy)", async () => {
    const signed = await signAuthorization();
    const decoded = decodeXPaymentHeader(signed.xPayment);
    expect(decoded).not.toBeNull();
    expect(decoded?.x402Version).toBe(2);
    expect(decoded?.scheme).toBe("exact");
    // v2: network comes from the accepted requirement copy.
    expect(decoded?.network).toBe("eip155:8453");
    expect(decoded?.payload.authorization.value).toBe("10000");
    expect(decoded?.payload.signature).toBe(signed.signature);
    // The accepted requirement is preserved on the decoded result.
    expect(decoded?.accepted).toEqual({
      scheme: "exact",
      network: "eip155:8453",
      amount: "10000",
      asset: USDC,
      payTo: PAY_TO,
      maxTimeoutSeconds: 300,
      extra: { name: "USD Coin", version: "2" },
    });
  });

  it("still decodes a legacy v1 payload (top-level scheme/network, no accepted)", async () => {
    const signed = await signAuthorization({ version: 1, network: "base" });
    const decoded = decodeXPaymentHeader(signed.xPayment);
    expect(decoded).not.toBeNull();
    expect(decoded?.x402Version).toBe(1);
    expect(decoded?.scheme).toBe("exact");
    expect(decoded?.network).toBe("base");
    expect(decoded?.accepted).toBeUndefined();
    expect(decoded?.payload.signature).toBe(signed.signature);
  });

  it("still decodes this app's own pre-v2 hybrid shape (top-level scheme/network, no accepted)", async () => {
    const signed = await signAuthorization();
    const hybrid = {
      x402Version: 2,
      scheme: "exact",
      network: "eip155:8453",
      payload: signed.payload.payload,
    };
    const decoded = decodeXPaymentHeader(base64Json(hybrid));
    expect(decoded).not.toBeNull();
    expect(decoded?.network).toBe("eip155:8453");
    expect(decoded?.accepted).toBeUndefined();
  });

  it("returns null for garbage, non-exact schemes, and missing auth fields", () => {
    expect(decodeXPaymentHeader("")).toBeNull();
    expect(decodeXPaymentHeader("%%%")).toBeNull();
    expect(decodeXPaymentHeader(base64Json(["not", "an", "object"]))).toBeNull();
    expect(decodeXPaymentHeader(base64Json("just a string"))).toBeNull();
    expect(
      decodeXPaymentHeader(
        base64Json({ scheme: "upto", network: "eip155:8453", x402Version: 2, payload: {} }),
      ),
    ).toBeNull();
    expect(decodeXPaymentHeader(base64Json({ x402Version: 1, scheme: "exact", payload: {} }))).toBeNull();
  });

  it("rejects malformed x402Version values", async () => {
    const signed = await signAuthorization();
    const base = signed.payload;
    expect(decodeXPaymentHeader(base64Json({ ...base, x402Version: 0 }))).toBeNull();
    expect(decodeXPaymentHeader(base64Json({ ...base, x402Version: 1.5 }))).toBeNull();
    expect(decodeXPaymentHeader(base64Json({ ...base, x402Version: "2" }))).toBeNull();
    expect(decodeXPaymentHeader(base64Json({ ...base, x402Version: undefined }))).toBeNull();
    const noVersion = { ...base } as Record<string, unknown>;
    delete noVersion.x402Version;
    expect(decodeXPaymentHeader(base64Json(noVersion))).toBeNull();
  });

  it("rejects malformed authorization payloads", async () => {
    const signed = await signAuthorization();
    const auth = signed.payload.payload.authorization;
    const withAuth = (authorization: unknown) =>
      base64Json({
        ...signed.payload,
        payload: { signature: signed.signature, authorization },
      });
    expect(decodeXPaymentHeader(withAuth(undefined))).toBeNull();
    expect(decodeXPaymentHeader(withAuth({ ...auth, from: "not-an-address" }))).toBeNull();
    expect(decodeXPaymentHeader(withAuth({ ...auth, to: "0x123" }))).toBeNull();
    expect(decodeXPaymentHeader(withAuth({ ...auth, value: "0x10" }))).toBeNull();
    expect(decodeXPaymentHeader(withAuth({ ...auth, nonce: "0x1234" }))).toBeNull();
    expect(decodeXPaymentHeader(withAuth({ ...auth, validBefore: "soon" }))).toBeNull();
    const noSignature = { ...signed.payload } as Record<string, unknown>;
    noSignature.payload = { authorization: auth };
    expect(decodeXPaymentHeader(base64Json(noSignature))).toBeNull();
  });

  it("rejects malformed v2 accepted requirement copies", async () => {
    const signed = await signAuthorization();
    const good = signed.payload.accepted!;
    const withAccepted = (accepted: unknown) =>
      base64Json({ ...signed.payload, accepted });

    // accepted must be an object when present on a v2 payload
    expect(decodeXPaymentHeader(withAccepted("exact"))).toBeNull();
    expect(decodeXPaymentHeader(withAccepted(null))).toBeNull();
    expect(decodeXPaymentHeader(withAccepted([]))).toBeNull();

    // scheme
    expect(decodeXPaymentHeader(withAccepted({ ...good, scheme: "upto" }))).toBeNull();
    expect(decodeXPaymentHeader(withAccepted({ ...good, scheme: undefined }))).toBeNull();

    // network
    expect(decodeXPaymentHeader(withAccepted({ ...good, network: 8453 }))).toBeNull();
    expect(decodeXPaymentHeader(withAccepted({ ...good, network: "" }))).toBeNull();
    expect(decodeXPaymentHeader(withAccepted({ ...good, network: undefined }))).toBeNull();

    // amount
    expect(decodeXPaymentHeader(withAccepted({ ...good, amount: "abc" }))).toBeNull();
    expect(decodeXPaymentHeader(withAccepted({ ...good, amount: "0x10" }))).toBeNull();
    expect(decodeXPaymentHeader(withAccepted({ ...good, amount: "-10000" }))).toBeNull();
    expect(decodeXPaymentHeader(withAccepted({ ...good, amount: 10000 }))).toBeNull();

    // asset / payTo
    expect(decodeXPaymentHeader(withAccepted({ ...good, asset: "not-an-address" }))).toBeNull();
    expect(decodeXPaymentHeader(withAccepted({ ...good, asset: undefined }))).toBeNull();
    expect(decodeXPaymentHeader(withAccepted({ ...good, payTo: "0x123" }))).toBeNull();
    expect(decodeXPaymentHeader(withAccepted({ ...good, payTo: undefined }))).toBeNull();

    // maxTimeoutSeconds: wrong type/value when present
    expect(decodeXPaymentHeader(withAccepted({ ...good, maxTimeoutSeconds: "60" }))).toBeNull();
    expect(decodeXPaymentHeader(withAccepted({ ...good, maxTimeoutSeconds: 0 }))).toBeNull();
    expect(decodeXPaymentHeader(withAccepted({ ...good, maxTimeoutSeconds: -5 }))).toBeNull();

    // extra / top-level resource / extensions must be well-formed
    expect(decodeXPaymentHeader(withAccepted({ ...good, extra: "USD Coin" }))).toBeNull();
    expect(
      decodeXPaymentHeader(base64Json({ ...signed.payload, resource: { description: "no url" } })),
    ).toBeNull();
    expect(
      decodeXPaymentHeader(base64Json({ ...signed.payload, resource: "https://mpgrhub.xyz" })),
    ).toBeNull();
    expect(decodeXPaymentHeader(base64Json({ ...signed.payload, extensions: [] }))).toBeNull();

    // `accepted` is not a v1 field: a v1 payload without the required
    // top-level scheme/network fails even when an accepted copy is present
    const v1 = await signAuthorization({ version: 1 });
    const v1AcceptedOnly = base64Json({
      x402Version: 1,
      accepted: good,
      payload: v1.payload.payload,
    });
    expect(decodeXPaymentHeader(v1AcceptedOnly)).toBeNull();
    // …and a well-formed v1 payload still decodes with accepted ignored
    const v1WithAccepted = base64Json({
      ...v1.payload,
      accepted: good,
    });
    const decodedV1 = decodeXPaymentHeader(v1WithAccepted);
    expect(decodedV1).not.toBeNull();
    expect(decodedV1?.accepted).toBeUndefined();
    expect(decodedV1?.network).toBe("eip155:8453");
  });
});

describe("validateAcceptedRequirement", () => {
  const trusted = {
    scheme: "exact",
    network: X402_SUPPORTED_NETWORK,
    asset: USDC,
    payTo: PAY_TO,
    maxAmountRequired: "10000",
  };

  it("accepts a matching v2 accepted copy", async () => {
    const signed = await signAuthorization();
    const result = validateAcceptedRequirement(signed.payload.accepted, trusted);
    expect(result.ok).toBe(true);
  });

  it("skips legacy v1 payloads (no accepted copy)", () => {
    expect(validateAcceptedRequirement(undefined, trusted).ok).toBe(true);
  });

  it("treats Base network aliases as equivalent (base ≡ eip155:8453)", async () => {
    const signed = await signAuthorization({ network: "base" });
    const result = validateAcceptedRequirement(signed.payload.accepted, trusted);
    expect(result.ok).toBe(true);
  });

  it("rejects a non-exact scheme", async () => {
    const signed = await signAuthorization({ accepted: { scheme: "upto" } });
    // decode already refuses a non-exact accepted scheme…
    expect(decodeXPaymentHeader(signed.xPayment)).toBeNull();
    // …and the validator refuses it directly too.
    const result = validateAcceptedRequirement(
      { ...signed.payload.accepted!, scheme: "upto" },
      trusted,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("UNSUPPORTED_SCHEME");
  });

  it("rejects a mismatched network", async () => {
    const signed = await signAuthorization({ accepted: { network: "eip155:1" } });
    const result = validateAcceptedRequirement(signed.payload.accepted, trusted);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("REQUIREMENT_CHANGED");
  });

  it("rejects a mismatched amount", async () => {
    const signed = await signAuthorization({ accepted: { amount: "99999" } });
    const result = validateAcceptedRequirement(signed.payload.accepted, trusted);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("REQUIREMENT_CHANGED");
  });

  it("rejects an unparseable amount", async () => {
    const signed = await signAuthorization();
    const result = validateAcceptedRequirement(
      { ...signed.payload.accepted!, amount: "abc" },
      trusted,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("INVALID_AMOUNT");
  });

  it("rejects a mismatched asset", async () => {
    const signed = await signAuthorization({
      accepted: { asset: "0x1111111111111111111111111111111111111111" },
    });
    const result = validateAcceptedRequirement(signed.payload.accepted, trusted);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("REQUIREMENT_CHANGED");
  });

  it("rejects a mismatched payTo", async () => {
    const signed = await signAuthorization({
      accepted: { payTo: "0x2222222222222222222222222222222222222222" },
    });
    const result = validateAcceptedRequirement(signed.payload.accepted, trusted);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("REQUIREMENT_CHANGED");
  });
});

describe("installed @x402 client regression (v2 wire shape)", () => {
  it("accepts the exact payload generated by the installed @x402/core + @x402/evm client", async () => {
    const account = privateKeyToAccount(generatePrivateKey());

    // Real client stack, same wiring an SDK consumer uses:
    // x402Client.register(network, ExactEvmScheme) → createPaymentPayload.
    const client = new x402Client();
    client.register(X402_SUPPORTED_NETWORK as `${string}:${string}`, new ExactEvmScheme(toClientEvmSigner(account)));
    const paymentRequired = {
      x402Version: 2,
      resource: {
        url: RESOURCE,
        description: "MPGR / Base Stocks live tape snapshot",
        mimeType: "application/json",
      },
      accepts: [
        {
          scheme: "exact",
          network: X402_SUPPORTED_NETWORK as `${string}:${string}`,
          amount: "10000",
          asset: USDC,
          payTo: PAY_TO,
          maxTimeoutSeconds: 300,
          extra: { name: "USD Coin", version: "2" },
        },
      ],
    };

    const payload = await client.createPaymentPayload(paymentRequired);

    // The fixture really is the installed schema's v2 shape: accepted
    // requirement copy, NO top-level scheme/network.
    expect(isPaymentPayload(payload)).toBe(true);
    expect(payload).not.toHaveProperty("scheme");
    expect(payload).not.toHaveProperty("network");
    expect(payload.accepted.scheme).toBe("exact");
    expect(payload.accepted.network).toBe(X402_SUPPORTED_NETWORK);

    // Encode with the client's own header encoder, decode with ours.
    const header = encodePaymentSignatureHeader(payload);
    const decoded = decodeXPaymentHeader(header);
    expect(decoded).not.toBeNull();
    expect(decoded?.x402Version).toBe(2);
    expect(decoded?.network).toBe(X402_SUPPORTED_NETWORK);
    expect(decoded?.accepted?.scheme).toBe("exact");
    expect(decoded?.accepted?.network).toBe(X402_SUPPORTED_NETWORK);
    expect(decoded?.accepted?.amount).toBe("10000");
    expect(decoded?.accepted?.asset).toBe(USDC);
    expect(decoded?.accepted?.payTo).toBe(PAY_TO);
    expect(decoded?.accepted?.maxTimeoutSeconds).toBe(300);
    expect(decoded?.payload.signature).toBe(payload.payload.signature);
    // Our decoded result is still a valid v2 payload per the installed schema.
    expect(isPaymentPayload(decoded)).toBe(true);

    // …and it flows through the full submit pipeline.
    const record = storedRecord();
    mockClaim.mockResolvedValueOnce({ ok: true, record, claimToken: "claim_token_v2" });
    mockConsume.mockResolvedValueOnce({ ok: true, record: { ...record, status: "consumed" } });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    const result = await submitBoundX402Payment({
      registrationId: record.registrationId,
      xPayment: header,
    });
    expect(result.ok).toBe(true);
    expect(mockClaim).toHaveBeenCalledTimes(1);
    expect(mockConsume).toHaveBeenCalledWith(record.registrationId, "claim_token_v2");
  });
});

describe("verifyAgainstStoredRecord", () => {
  it("accepts a matching PayAI v2 payload (eip155:8453 signed, eip155:8453 stored)", async () => {
    const signed = await signAuthorization({ network: "eip155:8453" });
    const result = await verifyAgainstStoredRecord(
      storedRecord(),
      signed.authorization,
      signed.signature,
      "eip155:8453",
    );
    expect(result.ok).toBe(true);
  });

  it("ROOT CAUSE: accepts signed network 'base' against stored CAIP-2 eip155:8453", async () => {
    const signed = await signAuthorization({ network: "base" });
    const result = await verifyAgainstStoredRecord(
      storedRecord({ network: "eip155:8453" }),
      signed.authorization,
      signed.signature,
      "base",
    );
    expect(result.ok).toBe(true);
  });

  it("ROOT CAUSE: accepts signed CAIP-2 against a legacy stored alias 'base'", async () => {
    const signed = await signAuthorization({ network: "eip155:8453" });
    const result = await verifyAgainstStoredRecord(
      storedRecord({ network: "base" }),
      signed.authorization,
      signed.signature,
      "eip155:8453",
    );
    expect(result.ok).toBe(true);
  });

  it("REQUIREMENT_CHANGED when the signed network is a different chain", async () => {
    const signed = await signAuthorization({ network: "eip155:1" });
    const result = await verifyAgainstStoredRecord(
      storedRecord(),
      signed.authorization,
      signed.signature,
      "eip155:1",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("REQUIREMENT_CHANGED");
  });

  it("REQUIREMENT_CHANGED when payTo does not match the stored recipient", async () => {
    const signed = await signAuthorization({
      to: "0x1111111111111111111111111111111111111111",
    });
    const result = await verifyAgainstStoredRecord(
      storedRecord(),
      signed.authorization,
      signed.signature,
      "eip155:8453",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("REQUIREMENT_CHANGED");
  });

  it("REQUIREMENT_CHANGED when the signed amount does not match", async () => {
    const signed = await signAuthorization({ value: "1" });
    const result = await verifyAgainstStoredRecord(
      storedRecord(),
      signed.authorization,
      signed.signature,
      "eip155:8453",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("REQUIREMENT_CHANGED");
  });

  it("REQUIREMENT_CHANGED when the EIP-712 domain does not match what was signed", async () => {
    const signed = await signAuthorization({ eip712Name: "Not USDC" });
    const result = await verifyAgainstStoredRecord(
      storedRecord(),
      signed.authorization,
      signed.signature,
      "eip155:8453",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("REQUIREMENT_CHANGED");
  });

  it("INVALID_INPUT when the authorization has already expired", async () => {
    const signed = await signAuthorization({
      validAfter: "0",
      validBefore: "1",
    });
    const result = await verifyAgainstStoredRecord(
      storedRecord(),
      signed.authorization,
      signed.signature,
      "eip155:8453",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("INVALID_INPUT");
  });

  it("still matches payTo across mixed-case checksums", async () => {
    const signed = await signAuthorization({ to: PAY_TO.toLowerCase() });
    const result = await verifyAgainstStoredRecord(
      storedRecord({ payTo: PAY_TO }),
      signed.authorization,
      signed.signature,
      "eip155:8453",
    );
    expect(result.ok).toBe(true);
  });
});

describe("submitBoundX402Payment", () => {
  it("rejects an unusable xPayment before touching the store", async () => {
    const result = await submitBoundX402Payment({
      registrationId: "reg_12345678",
      xPayment: "not-valid-base64-json",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("INVALID_INPUT");
    expect(mockClaim).not.toHaveBeenCalled();
  });

  it("maps a missing registration onto INVALID_INPUT", async () => {
    const signed = await signAuthorization();
    mockClaim.mockResolvedValueOnce({
      ok: false,
      code: "NOT_FOUND",
      message: "This payment registration was not found or has expired.",
    });
    const result = await submitBoundX402Payment({
      registrationId: "reg_missing_1",
      xPayment: signed.xPayment,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("INVALID_INPUT");
  });

  it("settles a matching signed payment: claim → verify → PAYMENT-SIGNATURE GET → consume", async () => {
    const signed = await signAuthorization();
    const record = storedRecord();
    mockClaim.mockResolvedValueOnce({ ok: true, record, claimToken: "claim_token_1" });
    mockConsume.mockResolvedValueOnce({ ok: true, record: { ...record, status: "consumed" } });

    const settlement = Buffer.from(
      JSON.stringify({ success: true, transaction: "0xabc123" }),
      "utf-8",
    ).toString("base64");

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          "content-type": "application/json",
          "PAYMENT-RESPONSE": settlement,
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await submitBoundX402Payment({
      registrationId: record.registrationId,
      xPayment: signed.xPayment,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.status).toBe(200);
      expect(result.paymentResponse).toBe(settlement);
    }
    expect(mockClaim).toHaveBeenCalledTimes(1);
    expect(mockConsume).toHaveBeenCalledWith(record.registrationId, "claim_token_1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string | URL, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get("PAYMENT-SIGNATURE")).toBe(signed.xPayment);
    expect(headers.get("X-PAYMENT")).toBeNull();
  });

  it("v1 Coinbase resources still submit X-PAYMENT (not PAYMENT-SIGNATURE)", async () => {
    const signed = await signAuthorization({ version: 1, network: "base" });
    const record = storedRecord({ x402Version: 1, wireNetwork: "base", network: "base" });
    mockClaim.mockResolvedValueOnce({ ok: true, record, claimToken: "claim_token_v1" });
    mockConsume.mockResolvedValueOnce({ ok: true, record: { ...record, status: "consumed" } });

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await submitBoundX402Payment({
      registrationId: record.registrationId,
      xPayment: signed.xPayment,
    });
    expect(result.ok).toBe(true);
    const [, init] = fetchMock.mock.calls[0] as [string | URL, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get("X-PAYMENT")).toBe(signed.xPayment);
    expect(headers.get("PAYMENT-SIGNATURE")).toBeNull();
  });

  it("does not report settled when consume fails after the upstream GET", async () => {
    const signed = await signAuthorization();
    const record = storedRecord();
    mockClaim.mockResolvedValueOnce({ ok: true, record, claimToken: "claim_token_2" });
    mockConsume.mockResolvedValueOnce({
      ok: false,
      code: "STALE_CLAIM",
      message: "This payment submission is no longer the active claimant.",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(new Response("{}", { status: 200 })),
    );

    const result = await submitBoundX402Payment({
      registrationId: record.registrationId,
      xPayment: signed.xPayment,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("SUBMISSION_FAILED");
  });

  describe("v2 accepted requirement mismatches (never trust the client copy)", () => {
    async function expectMismatch(xPayment: string, expectedCode: string) {
      const record = storedRecord();
      mockClaim.mockResolvedValueOnce({ ok: true, record, claimToken: "claim_token_mismatch" });
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);

      const result = await submitBoundX402Payment({
        registrationId: record.registrationId,
        xPayment,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe(expectedCode);
      // Fails before any upstream GET and before marking anything settled.
      expect(fetchMock).not.toHaveBeenCalled();
      expect(mockConsume).not.toHaveBeenCalled();
    }

    it("REQUIREMENT_CHANGED when accepted.network targets another chain", async () => {
      const signed = await signAuthorization({ accepted: { network: "eip155:1" } });
      await expectMismatch(signed.xPayment, "REQUIREMENT_CHANGED");
    });

    it("REQUIREMENT_CHANGED when accepted.amount differs from the confirmed price", async () => {
      const signed = await signAuthorization({ accepted: { amount: "1" } });
      await expectMismatch(signed.xPayment, "REQUIREMENT_CHANGED");
    });

    it("REQUIREMENT_CHANGED when accepted.asset is not our USDC", async () => {
      const signed = await signAuthorization({
        accepted: { asset: "0x1111111111111111111111111111111111111111" },
      });
      await expectMismatch(signed.xPayment, "REQUIREMENT_CHANGED");
    });

    it("REQUIREMENT_CHANGED when accepted.payTo is not the confirmed recipient", async () => {
      const signed = await signAuthorization({
        accepted: { payTo: "0x2222222222222222222222222222222222222222" },
      });
      await expectMismatch(signed.xPayment, "REQUIREMENT_CHANGED");
    });

    it("INVALID_INPUT when accepted.scheme is not exact (rejected at decode)", async () => {
      const signed = await signAuthorization({ accepted: { scheme: "upto" } });
      const result = await submitBoundX402Payment({
        registrationId: "reg_test_abcdef",
        xPayment: signed.xPayment,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe("INVALID_INPUT");
      expect(mockClaim).not.toHaveBeenCalled();
      expect(mockConsume).not.toHaveBeenCalled();
    });
  });
});
