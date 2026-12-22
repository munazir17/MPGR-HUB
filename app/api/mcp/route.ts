// app/api/mcp/route.ts — MPGR Agent MCP server (Streamable HTTP, stateless,
// JSON responses). Non-custodial: tools return quotes, unsigned transactions
// and EIP-712 payloads only; the user's wallet signs and sends.
//
// Public read-only endpoint: CORS is open (*), rate-limit errors are
// well-formed JSON-RPC, Content-Type is always set.

import { requestIdFromRequest, withRequestId, readJsonBody } from "@/lib/api/request-guard";
import { resolveTrustedAppOrigin } from "@/lib/auth/config";
import { createMcpDeps, isMcpOriginAllowed } from "@/lib/mcp/mcp-deps";
import { handleMcpBody, JSONRPC_ERRORS, MCP_SUPPORTED_PROTOCOL_VERSIONS } from "@/lib/mcp/mcp-server";
import { checkRateLimit, clientIpFromRequest } from "@/lib/trade/trade-rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 64 * 1024;
const RATE_LIMIT = 120;
const RATE_WINDOW_MS = 60_000;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, MCP-Protocol-Version, Authorization",
  "Access-Control-Max-Age": "86400",
} as const;

const BASE_HEADERS = {
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
  ...CORS_HEADERS,
} as const;

function rpcErrorResponse(
  status: number,
  code: number,
  message: string,
  id: string | number | null = null,
  extra?: Record<string, string>,
  data?: unknown,
): Response {
  const error: { code: number; message: string; data?: unknown } = { code, message };
  if (data !== undefined) error.data = data;
  return new Response(JSON.stringify({ jsonrpc: "2.0", id, error }), {
    status,
    headers: { ...BASE_HEADERS, ...(extra ?? {}) },
  });
}

function appOriginOrNull(request: Request): string | null {
  try {
    return resolveTrustedAppOrigin(request);
  } catch {
    return null;
  }
}

/** Extract JSON-RPC id from a parsed body for proper error echoing. */
function extractRpcId(body: unknown): string | number | null {
  if (Array.isArray(body) && body.length > 0 && typeof body[0] === "object" && body[0] !== null) {
    const id = (body[0] as Record<string, unknown>).id;
    return typeof id === "string" || (typeof id === "number" && Number.isFinite(id)) ? id : null;
  }
  if (typeof body === "object" && body !== null) {
    const id = (body as Record<string, unknown>).id;
    return typeof id === "string" || (typeof id === "number" && Number.isFinite(id)) ? id : null;
  }
  return null;
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: Request): Promise<Response> {
  const requestId = requestIdFromRequest(request);
  const done = (r: Response) => withRequestId(r, requestId);

  // Public endpoint: still check origin for DNS-rebinding defence, but CORS headers
  // are always sent so browser clients can talk to it.
  if (!isMcpOriginAllowed(request.headers.get("origin"), appOriginOrNull(request))) {
    return done(rpcErrorResponse(403, JSONRPC_ERRORS.INVALID_REQUEST, "Origin not allowed"));
  }

  const version = request.headers.get("mcp-protocol-version");
  if (version && !(MCP_SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(version)) {
    return done(rpcErrorResponse(400, JSONRPC_ERRORS.INVALID_REQUEST, `Unsupported MCP-Protocol-Version: ${version.slice(0, 32)}`));
  }

  // Read body first so rate-limit (and other) errors can echo the real id.
  const bodyResult = await readJsonBody(request, MAX_BODY_BYTES);
  if (!bodyResult.ok) {
    const status = bodyResult.response.status;
    return done(
      rpcErrorResponse(
        status,
        status === 413 ? JSONRPC_ERRORS.INVALID_REQUEST : JSONRPC_ERRORS.PARSE_ERROR,
        status === 413 ? "Request body too large" : "Parse error",
      ),
    );
  }

  const rpcId = extractRpcId(bodyResult.value);

  const rate = await checkRateLimit(`${clientIpFromRequest(request)}:mcp`, RATE_LIMIT, RATE_WINDOW_MS);
  if (!rate.allowed) {
    return done(
      rpcErrorResponse(
        429,
        -32000, // server error / rate limit, not "invalid request"
        "Rate limit exceeded. Retry after 60s.",
        rpcId,
        { "Retry-After": String(rate.retryAfterSeconds) },
        { retryAfter: rate.retryAfterSeconds },
      ),
    );
  }

  const result = await handleMcpBody(bodyResult.value, createMcpDeps());
  if (result === null) return done(new Response(null, { status: 202, headers: { "Cache-Control": "no-store", ...CORS_HEADERS } }));
  return done(new Response(JSON.stringify(result), { status: 200, headers: BASE_HEADERS }));
}

function methodNotAllowed(): Response {
  return new Response(JSON.stringify({ error: "Method not allowed. POST JSON-RPC messages to this endpoint." }), {
    status: 405,
    headers: { ...BASE_HEADERS, Allow: "POST" },
  });
}

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
