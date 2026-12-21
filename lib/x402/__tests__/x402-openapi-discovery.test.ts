// lib/x402/__tests__/x402-openapi-discovery.test.ts
//
// Discovery contract tests for x402scan registration.
//
// Ensures the public OpenAPI 3.1 document at /openapi.json:
//   - is valid OpenAPI 3.1 with required top-level fields
//   - advertises ONLY the genuinely implemented payable endpoint
//   - carries accurate x-payment-info (fixed USD price matching the runtime default)
//   - declares a 402 response
//   - uses the protocols array-of-objects shape expected by x402scan
//
// Payment-challenge behaviour itself is covered by app/api/x402/tape/route.test.ts
// (unpaid → 402 with accepts[], missing payTo → 503 fail-closed, etc.).

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { buildTapePaymentRequiredBody } from "../x402-tape-resource";
import { X402_TAPE_DESCRIPTION, X402_TAPE_PATH } from "../x402-tape-info";

const OPENAPI_PATH = resolve(__dirname, "../../../public/openapi.json");
const WELL_KNOWN_PATH = resolve(__dirname, "../../../public/.well-known/x402");

function loadJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf-8"));
}

describe("x402scan OpenAPI discovery document", () => {
  const doc = loadJson(OPENAPI_PATH) as Record<string, unknown>;

  it("is OpenAPI 3.1 with required top-level fields", () => {
    expect(doc.openapi).toBe("3.1.0");
    const info = doc.info as Record<string, unknown>;
    expect(typeof info.title).toBe("string");
    expect(info.title).toContain("MPGR HUB");
    expect(typeof info.version).toBe("string");
    expect(typeof info["x-guidance"]).toBe("string");
    expect(typeof doc.paths).toBe("object");
    expect(doc.paths).not.toBeNull();
  });

  it("advertises only the genuine payable endpoint GET /api/x402/tape", () => {
    const paths = doc.paths as Record<string, unknown>;
    const pathKeys = Object.keys(paths);
    expect(pathKeys).toEqual([X402_TAPE_PATH]);

    const tape = paths[X402_TAPE_PATH] as Record<string, unknown>;
    expect(tape.get).toBeDefined();
    expect(tape.post).toBeUndefined();
    expect(tape.put).toBeUndefined();
    expect(tape.delete).toBeUndefined();
  });

  it("has accurate x-payment-info and a 402 response definition", () => {
    const tape = (doc.paths as Record<string, Record<string, Record<string, unknown>>>)[X402_TAPE_PATH].get;
    const paymentInfo = tape["x-payment-info"] as Record<string, unknown>;
    expect(paymentInfo).toBeDefined();

    const price = paymentInfo.price as Record<string, unknown>;
    expect(price.mode).toBe("fixed");
    expect(price.currency).toBe("USD");
    expect(price.amount).toBe("0.02"); // matches X402_TAPE_PRICE_USDC_RAW default of 20000 atomic

    const protocols = paymentInfo.protocols as unknown[];
    expect(Array.isArray(protocols)).toBe(true);
    expect(protocols.length).toBeGreaterThan(0);
    expect(protocols[0]).toEqual({ x402: {} });

    const responses = tape.responses as Record<string, unknown>;
    expect(responses["402"]).toBeDefined();
    expect((responses["402"] as Record<string, unknown>).description).toMatch(/Payment Required/i);
  });

  it("documents the same description the runtime 402 advertises", () => {
    const tape = (doc.paths as Record<string, Record<string, Record<string, unknown>>>)[X402_TAPE_PATH].get;
    expect(String(tape.summary) + String(tape.description)).toContain("tape");
    // Runtime constant is the source of truth for the challenge description.
    expect(X402_TAPE_DESCRIPTION).toBe("MPGR / Base Stocks live tape snapshot");
  });

  it("does not advertise non-payable internal routes", () => {
    const raw = JSON.stringify(doc);
    expect(raw).not.toContain("/api/x402/discover");
    expect(raw).not.toContain("/api/x402/register");
    expect(raw).not.toContain("/api/x402/submit");
  });

  it("documents the runtime x402 v2 402 body exactly (schema ↔ runtime contract)", () => {
    const tape = (doc.paths as Record<string, Record<string, Record<string, unknown>>>)[X402_TAPE_PATH].get;
    const responses = tape.responses as Record<string, Record<string, unknown>>;
    const content = responses["402"].content as Record<string, Record<string, unknown>>;
    const schema = content["application/json"].schema as {
      required: string[];
      properties: Record<string, unknown>;
    };

    // The runtime challenge — same builder the route serves.
    const runtimeBody = buildTapePaymentRequiredBody(
      `https://mpgrhub.xyz${X402_TAPE_PATH}`,
      "0xE8e26183C0F8C44D8A46B9D2b78b0F2A0f7e5a6d" as `0x${string}`,
    );

    // Top-level: every schema-required key is served, and every served
    // key is documented (`error` is the optional one).
    expect(schema.required).toEqual(["x402Version", "resource", "accepts"]);
    schema.required.forEach((key) => expect(runtimeBody).toHaveProperty(key));
    Object.keys(runtimeBody).forEach((key) =>
      expect(Object.keys(schema.properties)).toContain(key),
    );

    // The top-level resource descriptor (v2) is documented with url.
    const resourceSchema = schema.properties.resource as { required: string[] };
    expect(resourceSchema.required).toEqual(["url"]);
    expect(runtimeBody.resource.url).toBe(`https://mpgrhub.xyz${X402_TAPE_PATH}`);

    // accepts[] uses the x402 v2 field names only — the runtime body
    // never serves the v1-only maxAmountRequired/resource/description/
    // mimeType fields inside an accept entry.
    const acceptSchema = (schema.properties.accepts as {
      items: { properties: Record<string, unknown>; required: string[] };
    }).items;
    const runtimeAccept = runtimeBody.accepts[0];
    Object.keys(runtimeAccept).forEach((key) =>
      expect(Object.keys(acceptSchema.properties)).toContain(key),
    );
    Object.keys(acceptSchema.properties).forEach((key) =>
      expect(Object.keys(runtimeAccept)).toContain(key),
    );
    expect(acceptSchema.required).toEqual([
      "scheme",
      "network",
      "amount",
      "payTo",
      "maxTimeoutSeconds",
      "asset",
    ]);
    acceptSchema.required.forEach((key) => expect(runtimeAccept).toHaveProperty(key));
    expect(Object.keys(acceptSchema.properties)).not.toContain("maxAmountRequired");
    expect(Object.keys(acceptSchema.properties)).not.toContain("resource");
    expect(runtimeAccept).not.toHaveProperty("maxAmountRequired");
  });
});

describe("/.well-known/x402 compatibility document", () => {
  const doc = loadJson(WELL_KNOWN_PATH) as Record<string, unknown>;

  it("has version 1 and lists the tape resource", () => {
    expect(doc.version).toBe(1);
    const resources = doc.resources as string[];
    expect(Array.isArray(resources)).toBe(true);
    expect(resources).toContain(`https://mpgrhub.xyz${X402_TAPE_PATH}`);
  });
});
