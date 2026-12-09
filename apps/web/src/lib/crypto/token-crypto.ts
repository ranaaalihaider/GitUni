import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const KEY_BYTES = 32;
export const CURRENT_TOKEN_KEY_VERSION = 1;

export interface EncryptedTokenPayload {
  readonly ciphertextHex: string;
  readonly ivHex: string;
  readonly authTagHex: string;
  readonly keyVersion: number;
}

export function resolveEncryptionKey(rawKey?: string): Buffer {
  const source = rawKey ?? process.env.GITHUB_TOKEN_ENC_KEY;
  if (!source) {
    throw new Error("GITHUB_TOKEN_ENC_KEY is not configured.");
  }
  const key = Buffer.from(source, "base64");
  if (key.length !== KEY_BYTES) {
    throw new Error("GITHUB_TOKEN_ENC_KEY must decode to exactly 32 bytes.");
  }
  return key;
}

export function toPgByteaHex(buf: Buffer): string {
  return `\\x${buf.toString("hex")}`;
}

export function fromPgBytea(value: string | Buffer): Buffer {
  if (Buffer.isBuffer(value)) return value;
  const cleaned = value.startsWith("\\x") ? value.slice(2) : value;
  return Buffer.from(cleaned, "hex");
}

export function encryptSecret(
  plaintext: string,
  rawKey?: string
): EncryptedTokenPayload {
  const key = resolveEncryptionKey(rawKey);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertextHex: toPgByteaHex(encrypted),
    ivHex: toPgByteaHex(iv),
    authTagHex: toPgByteaHex(authTag),
    keyVersion: CURRENT_TOKEN_KEY_VERSION,
  };
}

export function decryptSecret(
  payload: EncryptedTokenPayload,
  rawKey?: string
): string {
  if (payload.keyVersion !== CURRENT_TOKEN_KEY_VERSION) {
    throw new Error("TOKEN_KEY_VERSION_UNSUPPORTED");
  }
  const key = resolveEncryptionKey(rawKey);
  const iv = fromPgBytea(payload.ivHex);
  const authTag = fromPgBytea(payload.authTagHex);
  const ciphertext = fromPgBytea(payload.ciphertextHex);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}

export interface SignedOAuthState {
  readonly state: string;
  readonly userId: string;
  readonly mode: "public" | "private";
  readonly nextPath: string;
  readonly exp: number;
}

export function createSignedOAuthState(
  userId: string,
  mode: "public" | "private",
  nextPath: string,
  rawKey?: string
): { readonly state: string; readonly cookieValue: string } {
  const state = crypto.randomBytes(32).toString("hex");
  const payload: SignedOAuthState = {
    state,
    userId,
    mode,
    nextPath,
    exp: Date.now() + 10 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", resolveEncryptionKey(rawKey))
    .update(encoded)
    .digest("base64url");
  return { state, cookieValue: `${encoded}.${sig}` };
}

export function verifySignedOAuthState(
  cookieValue: string | undefined,
  expectedState: string | null,
  expectedUserId: string,
  rawKey?: string
): SignedOAuthState | null {
  if (!cookieValue || !expectedState) return null;
  const parts = cookieValue.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const expectedSig = crypto
    .createHmac("sha256", resolveEncryptionKey(rawKey))
    .update(parts[0])
    .digest("base64url");
  const a = Buffer.from(parts[1]);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(parts[0], "base64url").toString("utf8")
    ) as SignedOAuthState;
    if (parsed.exp < Date.now()) return null;
    if (parsed.state !== expectedState || parsed.userId !== expectedUserId) return null;
    return parsed;
  } catch {
    return null;
  }
}
