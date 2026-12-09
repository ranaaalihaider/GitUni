import {
  categorySchema,
  registerSchema,
  sanitizeSafeRedirectPath,
  validatePasswordStrength,
  validateUsernameValue,
} from "../auth";
import { normalizeSkills, profileUpdateSchema } from "../profile";
import { redactSensitiveText } from "../../errors/redaction";

describe("TC-M1-U-01: Email & password strength validation", () => {
  it("rejects short, missing digit, missing letter, and >72-byte passwords", () => {
    expect(validatePasswordStrength("short1a")).not.toBeNull();
    expect(validatePasswordStrength("onlyletterslong")).not.toBeNull();
    expect(validatePasswordStrength("123456789012")).not.toBeNull();
    expect(validatePasswordStrength("a1".repeat(40))).not.toBeNull();
  });

  it("accepts compliant passwords", () => {
    expect(validatePasswordStrength("GitUni2026Pass")).toBeNull();
  });

  it("rejects invalid email on registration schema", () => {
    const res = registerSchema.safeParse({
      email: "not-an-email",
      password: "GitUni2026Pass",
      username: "valid-user",
      displayName: "Ali",
      category: "student",
    });
    expect(res.success).toBe(false);
  });
});

describe("TC-M1-U-02: Username validation & reserved names", () => {
  it("rejects invalid lengths, leading/trailing punctuation, and reserved names", () => {
    expect(validateUsernameValue("ab")).not.toBeNull();
    expect(validateUsernameValue("a".repeat(31))).not.toBeNull();
    expect(validateUsernameValue("-leading")).not.toBeNull();
    expect(validateUsernameValue("trailing_")).not.toBeNull();
    expect(validateUsernameValue("has space")).not.toBeNull();
    expect(validateUsernameValue("admin")).not.toBeNull();
    expect(validateUsernameValue("API")).not.toBeNull();
  });

  it("accepts valid lowercase handles", () => {
    expect(validateUsernameValue("ali_haider-01")).toBeNull();
  });
});

describe("TC-M1-U-03: Profile category enum", () => {
  it("accepts only student, developer, recruiter", () => {
    expect(categorySchema.safeParse("student").success).toBe(true);
    expect(categorySchema.safeParse("developer").success).toBe(true);
    expect(categorySchema.safeParse("recruiter").success).toBe(true);
    expect(categorySchema.safeParse("system_admin").success).toBe(false);
    expect(categorySchema.safeParse("").success).toBe(false);
  });
});

describe("TC-M1-U-04: Profile sanitizer, skills & open-redirect protection", () => {
  it("rejects non-https website URLs and oversized bios", () => {
    const badUrl = profileUpdateSchema.safeParse({
      username: "dev_user",
      displayName: "Dev User",
      headline: "",
      location: "",
      bio: "Hello",
      websiteUrl: "javascript:alert(1)",
      skills: [],
    });
    expect(badUrl.success).toBe(false);

    const longBio = profileUpdateSchema.safeParse({
      username: "dev_user",
      displayName: "Dev User",
      headline: "",
      location: "",
      bio: "x".repeat(501),
      websiteUrl: "https://example.com",
      skills: [],
    });
    expect(longBio.success).toBe(false);
  });

  it("deduplicates and caps skills at 30", () => {
    const list = normalizeSkills(["Next.js", "next.js", " TypeScript ", "", ...Array.from({ length: 40 }, (_, i) => `Skill-${i}`)]);
    expect(list.length).toBe(30);
    expect(list[0]).toBe("Next.js");
    expect(list[1]).toBe("TypeScript");
  });

  it("blocks external/protocol-relative redirect targets (SECR-12)", () => {
    expect(sanitizeSafeRedirectPath("https://evil.example")).toBe("/repositories");
    expect(sanitizeSafeRedirectPath("//evil.example/path")).toBe("/repositories");
    expect(sanitizeSafeRedirectPath("/settings/profile")).toBe("/settings/profile");
  });

  it("redacts GitHub tokens, Supabase keys, JWTs, and DB URIs (RL-SEC-01)", () => {
    const raw = "token ghp_CANARY987654321000 and sb_secret_ABCDEF123456 and postgresql://u:p@h/db";
    const safe = redactSensitiveText(raw);
    expect(safe).not.toContain("ghp_CANARY");
    expect(safe).not.toContain("sb_secret_");
    expect(safe).not.toContain("postgresql://");
  });
});
