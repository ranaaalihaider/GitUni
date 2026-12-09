import { z } from "zod";
import { categorySchema, usernameSchema } from "./auth";

export function normalizeSkills(rawList: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of rawList) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed.slice(0, 40));
    if (result.length >= 30) break;
  }
  return result;
}

export function parseSkillsInput(raw: string): string[] {
  return normalizeSkills(raw.split(","));
}

const httpsUrlSchema = z
  .string()
  .trim()
  .max(200, "Website URL is too long.")
  .refine((v) => v === "" || /^https:\/\/[^\s]+$/.test(v), {
    message: "Website URL must start with https://",
  })
  .transform((v) => (v === "" ? null : v));

const optionalTrimmed = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer.`)
    .transform((v) => (v === "" ? null : v));

export const onboardingSchema = z.object({
  username: usernameSchema,
  displayName: z
    .string()
    .trim()
    .min(1, "Display name is required.")
    .max(80, "Display name must be 80 characters or fewer."),
  category: categorySchema,
  universityId: z.string().uuid().nullable().optional(),
  otherUniversityName: z
    .string()
    .trim()
    .max(160, "University name must be 160 characters or fewer.")
    .optional(),
});

export const profileUpdateSchema = z.object({
  username: usernameSchema,
  displayName: z
    .string()
    .trim()
    .min(1, "Display name is required.")
    .max(80, "Display name must be 80 characters or fewer."),
  headline: optionalTrimmed(120, "Headline"),
  location: optionalTrimmed(80, "Location"),
  bio: optionalTrimmed(500, "Bio"),
  websiteUrl: httpsUrlSchema,
  skills: z
    .array(z.string().trim().min(1).max(40))
    .max(30, "You can list up to 30 self-declared skills.")
    .transform((list) => normalizeSkills(list)),
});

export const universityUpdateSchema = z.object({
  universityId: z.string().uuid().nullable().optional(),
  otherUniversityName: z
    .string()
    .trim()
    .max(160, "University name must be 160 characters or fewer.")
    .optional(),
});

export const privacyUpdateSchema = z.object({
  profileVisibility: z.enum(["private", "public"]),
  shareUniversity: z.boolean(),
  shareGithub: z.boolean(),
  shareSkills: z.boolean(),
  leaderboardOptIn: z.boolean(),
});
