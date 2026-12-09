import { z } from "zod";

export const PROFILE_CATEGORIES = ["student", "developer", "recruiter"] as const;

export const RESERVED_USERNAMES = new Set<string>([
  "admin",
  "api",
  "auth",
  "compare",
  "dashboard",
  "docs",
  "forgot-password",
  "gituni",
  "help",
  "login",
  "onboarding",
  "privacy",
  "profile",
  "register",
  "repositories",
  "reset-password",
  "settings",
  "support",
  "terms",
  "u",
  "verify-email",
]);

const USERNAME_REGEX = /^[a-z0-9](?:[a-z0-9_-]{1,28}[a-z0-9])$/;

export function validateUsernameValue(raw: string): string | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 3 || normalized.length > 30) {
    return "Username must be between 3 and 30 characters.";
  }
  if (!USERNAME_REGEX.test(normalized)) {
    return "Use lowercase letters, numbers, hyphens, or underscores (cannot start or end with - or _).";
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return "This username is reserved. Please choose another.";
  }
  return null;
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 10) {
    return "Password must be at least 10 characters long.";
  }
  if (Buffer.byteLength(password, "utf8") > 72) {
    return "Password must not exceed 72 bytes.";
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Password must include at least one letter and one number.";
  }
  return null;
}

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address.")
  .max(254, "Email address is too long.");

export const passwordSchema = z.string().superRefine((val, ctx) => {
  const err = validatePasswordStrength(val);
  if (err) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
  }
});

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .superRefine((val, ctx) => {
    const err = validateUsernameValue(val);
    if (err) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
    }
  });

export const categorySchema = z.enum(PROFILE_CATEGORIES, {
  message: "Select Student, Developer, or Recruiter.",
});

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  username: usernameSchema,
  displayName: z
    .string()
    .trim()
    .min(1, "Display name is required.")
    .max(80, "Display name must be 80 characters or fewer."),
  category: categorySchema,
});

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required.").max(200),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

export function sanitizeSafeRedirectPath(raw: string | null | undefined): string {
  if (!raw) return "/repositories";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/repositories";
  }
  return trimmed;
}
