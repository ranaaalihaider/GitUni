import type { FindingSeverity } from "@gituni/contracts";

export interface SecretPatternRule {
  readonly ruleId: string;
  readonly provider: string;
  readonly layer: "provider_signature" | "connection_string";
  readonly severity: FindingSeverity;
  readonly regex: RegExp;
  readonly remediation: string;
}

export const SECRET_PATTERN_RULES: readonly SecretPatternRule[] = [
  { ruleId: "SEC-GROQ-KEY", provider: "Groq API Key", layer: "provider_signature", severity: "critical", regex: /\bgsk_[A-Za-z0-9]{24,}\b/g, remediation: "Revoke the Groq key in console.groq.com, move it to server-side process.env.GROQ_API_KEY, and add .env* to .gitignore." },
  { ruleId: "SEC-OPENAI-KEY", provider: "OpenAI API Key", layer: "provider_signature", severity: "critical", regex: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{24,}\b/g, remediation: "Revoke the OpenAI key in platform.openai.com and load it strictly from environment variables." },
  { ruleId: "SEC-ANTHROPIC-KEY", provider: "Anthropic API Key", layer: "provider_signature", severity: "critical", regex: /\bsk-ant-(?:api03-)?[A-Za-z0-9_-]{24,}\b/g, remediation: "Revoke the Anthropic key in console.anthropic.com and move it out of source control." },
  { ruleId: "SEC-GITHUB-TOKEN", provider: "GitHub Token", layer: "provider_signature", severity: "critical", regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{30,}\b/g, remediation: "Revoke the GitHub token in GitHub Settings → Developer Settings and rotate credentials." },
  { ruleId: "SEC-AWS-KEY", provider: "AWS Access Key ID", layer: "provider_signature", severity: "critical", regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, remediation: "Deactivate and rotate the AWS IAM access key immediately and use IAM roles or env secrets." },
  { ruleId: "SEC-SUPABASE-SECRET", provider: "Supabase Secret Key", layer: "provider_signature", severity: "critical", regex: /\bsb_secret_[A-Za-z0-9_-]{16,}\b|\bsbp_[A-Za-z0-9]{24,}\b/g, remediation: "Rotate the Supabase secret key in Supabase Project Settings → API and keep it server-only." },
  { ruleId: "SEC-STRIPE-KEY", provider: "Stripe / Payment Secret Key", layer: "provider_signature", severity: "critical", regex: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9_]{20,}\b/g, remediation: "Roll the payment API key in your payment provider dashboard and load it via process.env." },
  { ruleId: "SEC-WEBHOOK-SECRET", provider: "Webhook Signing Secret", layer: "provider_signature", severity: "critical", regex: /\bwhsec_[A-Za-z0-9_-]{16,}\b/g, remediation: "Rotate the webhook signing secret and move it to server-side environment variables." },
  { ruleId: "SEC-GOOGLE-KEY", provider: "Google Cloud / Gemini API Key", layer: "provider_signature", severity: "critical", regex: /\bAIza[0-9A-Za-z_-]{35}\b/g, remediation: "Restrict or regenerate the Google API key in Google Cloud Console and move it to env vars." },
  { ruleId: "SEC-SLACK-TOKEN", provider: "Slack Token", layer: "provider_signature", severity: "critical", regex: /\bxox[baprs]-[0-9]{10,}-[A-Za-z0-9-]{16,}\b/g, remediation: "Revoke the Slack token in api.slack.com and store it in secret management." },
  { ruleId: "SEC-SENDGRID-KEY", provider: "SendGrid API Key", layer: "provider_signature", severity: "critical", regex: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{20,}\b/g, remediation: "Delete and regenerate the SendGrid API key immediately." },
  { ruleId: "SEC-RESEND-KEY", provider: "Resend API Key", layer: "provider_signature", severity: "high", regex: /\bre_[A-Za-z0-9_]{24,}\b/g, remediation: "Revoke and recreate the Resend API key and load it from environment variables." },
  { ruleId: "SEC-PRIVATE-KEY", provider: "PEM Private Key", layer: "provider_signature", severity: "critical", regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/g, remediation: "Revoke the certificate/SSH keypair immediately and never commit private keys to Git." },
  { ruleId: "SEC-JWT-TOKEN", provider: "Hardcoded JWT / Service Token", layer: "provider_signature", severity: "high", regex: /\beyJ[A-Za-z0-9_-]{14,}\.eyJ[A-Za-z0-9_-]{14,}\.[A-Za-z0-9_-]{16,}\b/g, remediation: "Rotate the signed JWT/service-role key and inject tokens dynamically at runtime." },
  { ruleId: "SEC-CONN-STRING", provider: "Database / Broker Connection String with Password", layer: "connection_string", severity: "critical", regex: /\b(?:postgres(?:ql)?|mongodb(?:\+srv)?|mysql|mariadb|redis|rediss|amqp|amqps):\/\/[^/\s"'`]+:[^@\s"'`]{3,}@[^\s"'`]+/gi, remediation: "Change the database password immediately and inject the connection string via process.env." },
  { ruleId: "SEC-BEARER-TOKEN", provider: "Hardcoded Authorization Bearer Token", layer: "connection_string", severity: "high", regex: /\bAuthorization["']?\s*[:=]\s*["'`]Bearer\s+[A-Za-z0-9._~+/=-]{20,}["'`]/gi, remediation: "Read Bearer tokens from process.env or runtime auth sessions instead of hardcoding them." },
];

// Only match true template placeholders (exact/template syntax), NOT real-looking keys that happen to contain "dummy" or "test"
const STRICT_TEMPLATE_RX = /^(?:your[_-]?[a-z0-9_-]*|replace[_-]?[a-z0-9_-]*|change[_-]?[a-z0-9_-]*|insert[_-]?[a-z0-9_-]*|placeholder[_-]?[a-z0-9_-]*|todo|fixme|example[_-]?[a-z0-9_-]*|sample[_-]?[a-z0-9_-]*|xxxx+|000000+|<[^>]+>|\$\{[^}]+\}|\[[^\]]+\])$/i;
const CONN_TEMPLATE_PASS_RX = /^(?:pass(?:word)?|pwd|secret|db[_-]?pass(?:word)?|postgres|root|admin|changeme)$/i;
const CONN_TEMPLATE_USER_RX = /^(?:user(?:name)?|db[_-]?user(?:name)?|postgres|root|admin|your[_-]?[a-z0-9_-]*|replace[_-]?[a-z0-9_-]*|example[_-]?[a-z0-9_-]*|<[^>]+>|\$\{[^}]+\}|\[[^\]]+\])$/i;
const CONN_TEMPLATE_HOST_RX = /^(?:localhost|127\.0\.0\.1|host|db|database|postgres|example\.com|your[_-]?[a-z0-9._-]*|<[^>]+>|\$\{[^}]+\})/i;
const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PURE_HEX_40_RX = /^[0-9a-f]{40}$/i;
const URL_NO_AUTH_RX = /^https?:\/\/[^@\s]+$/i;
const FILE_PATH_RX = /^(?:\/|\.\/|\.\.\/|[A-Za-z]:\\|@[a-z0-9-]+\/)|(?:^|\/)[A-Za-z0-9_.-]+\.(?:tsx?|jsx?|mjs|cjs|css|scss|json|svg|png|jpe?g|webp|ico|md|prisma|sql|ya?ml|toml|html)$/i;

export function isStrictTemplatePlaceholder(raw: string): boolean {
  const val = raw.trim();
  if (val.length < 4) return true;
  if (STRICT_TEMPLATE_RX.test(val)) return true;
  if (/process\.env\./i.test(val) || /^\$\{[^}]+\}$/.test(val)) return true;
  if (/^(?:true|false|null|undefined|localhost|127\.0\.0\.1|development|production|test)$/i.test(val)) return true;
  return false;
}

export function isSafeNonSecretValue(raw: string): boolean {
  const val = raw.trim();
  if (isStrictTemplatePlaceholder(val)) return true;
  if (UUID_RX.test(val) || PURE_HEX_40_RX.test(val)) return true;
  if (URL_NO_AUTH_RX.test(val) || FILE_PATH_RX.test(val)) return true;
  if (/^data:image\//i.test(val) || /^#[0-9a-f]{3,8}$/i.test(val)) return true;
  return false;
}

export function isTemplateConnectionString(raw: string): boolean {
  if (/\$\{[^}]+\}|<[^>]+>/.test(raw)) return true;
  const m = /^[a-z0-9+]+:\/\/([^/:@\s]+):([^@\s]+)@([^/:?\s]+)/i.exec(raw.trim());
  if (!m) return false;
  const [, user = "", pass = "", host = ""] = m;
  if (isStrictTemplatePlaceholder(pass)) return true;
  if (CONN_TEMPLATE_PASS_RX.test(pass) && (CONN_TEMPLATE_USER_RX.test(user) || CONN_TEMPLATE_HOST_RX.test(host))) {
    return true;
  }
  return false;
}

export function maskSecretValue(raw: string): string {
  const s = raw.trim();
  const connMatch = /^([a-z0-9+]+:\/\/[^/:]+:)([^@]+)(@.+)$/i.exec(s);
  if (connMatch) return `${connMatch[1]}••••${connMatch[3]}`;
  if (s.includes("PRIVATE KEY")) return "-----BEGIN •••• PRIVATE KEY-----";
  if (s.length <= 10) return "••••••";
  return `${s.slice(0, 4)}••••${s.slice(-3)}`;
}

export function computeShannonEntropy(input: string): number {
  if (input.length === 0) return 0;
  const freq = new Map<string, number>();
  for (const ch of input) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  let entropy = 0;
  for (const count of freq.values()) {
    const p = count / input.length;
    entropy -= p * Math.log2(p);
  }
  return Number(entropy.toFixed(3));
}

export function isHighEntropySecretCandidate(raw: string): { readonly isSecret: boolean; readonly entropy: number } {
  const s = raw.trim();
  if (s.length < 20 || s.length > 220 || /\s/.test(s)) return { isSecret: false, entropy: 0 };
  if (isSafeNonSecretValue(s)) return { isSecret: false, entropy: 0 };
  if (s.includes("/") && !s.includes("://") && /^[A-Za-z0-9_./-]+$/.test(s)) return { isSecret: false, entropy: 0 };
  if (/^[a-z-]+$/.test(s) || /^[A-Za-z]+$/.test(s)) return { isSecret: false, entropy: 0 };

  const hasLower = /[a-z]/.test(s);
  const hasUpper = /[A-Z]/.test(s);
  const hasDigit = /[0-9]/.test(s);
  const classes = Number(hasLower) + Number(hasUpper) + Number(hasDigit);
  const entropy = computeShannonEntropy(s);

  if (classes >= 3 && entropy >= 4.2) return { isSecret: true, entropy };
  if (s.length >= 28 && hasDigit && (hasLower || hasUpper) && entropy >= 3.85) return { isSecret: true, entropy };
  return { isSecret: false, entropy };
}
