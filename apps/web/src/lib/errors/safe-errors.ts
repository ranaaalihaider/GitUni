import type { SafeErrorResponse } from "@gituni/contracts";
import type { ZodError } from "zod";
import { logSafeError } from "./redaction";

export function zodToSafeError(error: ZodError): SafeErrorResponse {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0] ? String(issue.path[0]) : "_form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  const firstMessage = error.issues[0]?.message ?? "Check the highlighted fields.";
  return {
    code: "VALIDATION_ERROR",
    message: firstMessage,
    fieldErrors,
  };
}

export function mapAuthError(
  context: string,
  rawMessage?: string
): SafeErrorResponse {
  const msg = (rawMessage ?? "").toLowerCase();
  logSafeError(context, "AUTH_ERROR", rawMessage);

  if (msg.includes("rate limit") || msg.includes("too many")) {
    return {
      code: "RATE_LIMITED",
      message: "Too many attempts. Please wait a few minutes and try again.",
    };
  }
  if (msg.includes("banned")) {
    return {
      code: "ACCOUNT_DISABLED",
      message: "Your account has been disabled by a System Administrator.",
    };
  }
  if (msg.includes("email not confirmed")) {
    return {
      code: "EMAIL_NOT_VERIFIED",
      message: "Please verify your email address before signing in.",
    };
  }
  if (msg.includes("already registered") || msg.includes("already exists")) {
    return {
      code: "EMAIL_ALREADY_REGISTERED",
      message: "An account with this email already exists. Try signing in instead.",
    };
  }
  if (msg.includes("expired") || msg.includes("invalid_grant")) {
    return {
      code: "TOKEN_EXPIRED",
      message: "Your link or session has expired. Please request a new one.",
    };
  }
  return {
    code: "INVALID_CREDENTIALS",
    message: "Invalid email or password.",
  };
}

export function mapDbError(
  context: string,
  pgCode?: string,
  rawMessage?: string
): SafeErrorResponse {
  logSafeError(context, pgCode ?? "DB_ERROR", rawMessage);
  if (pgCode === "23505") {
    return {
      code: "CONFLICT",
      message: "That username or value is already taken. Please choose another.",
      fieldErrors: { username: "This username is already taken." },
    };
  }
  if (pgCode === "42501") {
    return {
      code: "FORBIDDEN",
      message: "You do not have permission to perform this action.",
    };
  }
  return {
    code: "INTERNAL_ERROR",
    message: "Something went wrong while saving changes. Please try again.",
  };
}
