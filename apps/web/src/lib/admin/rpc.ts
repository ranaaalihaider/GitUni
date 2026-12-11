import "server-only";
import { logSafeError } from "@/lib/errors/redaction";
import { adminJsonResponse, type VerifiedAdminSession } from "./guard";

interface MappedAdminError {
  readonly status: number;
  readonly code: string;
  readonly message: string;
}

const KNOWN_RPC_ERRORS: Readonly<Record<string, MappedAdminError>> = {
  ADMIN_FORBIDDEN: { status: 403, code: "ADMIN_FORBIDDEN", message: "Administrator access required." },
  ADMIN_TARGET_NOT_FOUND: { status: 404, code: "ADMIN_TARGET_NOT_FOUND", message: "Requested user or job was not found." },
  ADMIN_SELF_ACTION_FORBIDDEN: { status: 409, code: "ADMIN_SELF_ACTION_FORBIDDEN", message: "Administrators cannot disable or enable their own account." },
  ADMIN_TARGET_PROTECTED: { status: 409, code: "ADMIN_TARGET_PROTECTED", message: "System Administrator accounts cannot be disabled through the web panel." },
  ADMIN_REASON_REQUIRED: { status: 422, code: "ADMIN_REASON_REQUIRED", message: "Provide a reason between 10 and 500 characters." },
  ADMIN_REASON_INVALID: { status: 422, code: "ADMIN_REASON_INVALID", message: "Select a valid reason code from the catalogue." },
  ADMIN_INVALID_FILTER: { status: 422, code: "ADMIN_INVALID_FILTER", message: "Invalid filter, sort key, or pagination parameter." },
};

export function mapAdminRpcError(
  context: string,
  rpcMessage: string | undefined,
  requestId: string,
) {
  const key = (rpcMessage ?? "").trim();
  const known = KNOWN_RPC_ERRORS[key];
  if (known) {
    return adminJsonResponse({ code: known.code, message: known.message, requestId }, known.status);
  }
  logSafeError(context, "ADMIN_RPC_ERROR", key);
  return adminJsonResponse(
    { code: "INTERNAL_ERROR", message: "An internal administrative error occurred.", requestId },
    500,
  );
}

export async function callAdminRpc<T>(
  session: VerifiedAdminSession,
  fnName: string,
  params?: Record<string, unknown>,
): Promise<{ readonly ok: true; readonly data: T } | { readonly ok: false; readonly response: ReturnType<typeof adminJsonResponse> }> {
  const { data, error } = params
    ? await session.supabase.rpc(fnName, params)
    : await session.supabase.rpc(fnName);

  if (error) {
    return { ok: false, response: mapAdminRpcError(fnName, error.message, session.requestId) };
  }
  return { ok: true, data: data as T };
}
