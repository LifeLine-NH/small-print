import crypto from "node:crypto";

/**
 * Recursively sorts object keys for deterministic JSON serialization.
 */
export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj).sort();
  const entries = sortedKeys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`);
  return `{${entries.join(",")}}`;
}

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function hashObject(value: unknown): string {
  return sha256Hex(canonicalStringify(value));
}

export function verifyEvidenceHash(content: string, expectedSha256: string): boolean {
  const actual = sha256Hex(content);
  const a = Buffer.from(actual, "hex");
  const b = Buffer.from(expectedSha256.trim().toLowerCase(), "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
