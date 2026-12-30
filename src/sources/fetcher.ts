import { cleanPolicyContent } from "../core/clean.js";
import { sha256Hex } from "../core/hash.js";
import type { PolicyDocType, PolicySnapshot, ServiceSpec } from "../core/types.js";
import { fetchFromOpenTermsArchive } from "./ota.js";

export type FetchLike = typeof fetch;

export interface FetchPolicyOptions {
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  etag?: string;
  allowOtaFallback?: boolean;
}

export interface FetchPolicyResult {
  status: "ok" | "not_modified" | "blocked" | "error";
  snapshot?: PolicySnapshot;
  etag?: string;
  httpStatus?: number;
  fallbackUsed?: boolean;
  reason?: string;
}

const USER_AGENT = "SmallPrintAgent/0.1 (+https://github.com/therealjhay/small-print; Fly.io Hack-mas)";

function looksLikeBotChallenge(status: number, body: string): boolean {
  if (status === 403 || status === 429 || status === 503) return true;
  const lower = body.slice(0, 4000).toLowerCase();
  return (
    lower.includes("cf-browser-verification") ||
    lower.includes("just a moment...") ||
    lower.includes("enable javascript and cookies to continue") ||
    lower.includes("attention required! | cloudflare")
  );
}

/**
 * Politely fetches a live policy page, cleans it deterministically, and falls back
 * to Open Terms Archive when a site blocks automated fetching.
 */
export async function fetchServicePolicy(
  service: ServiceSpec,
  docType: PolicyDocType,
  options: FetchPolicyOptions = {}
): Promise<FetchPolicyResult> {
  const doc = service.documents.find((d) => d.type === docType);
  if (!doc) {
    return { status: "error", reason: `Document type ${docType} not configured for ${service.id}` };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 12_000;
  const allowOtaFallback = options.allowOtaFallback ?? true;

  const headers: Record<string, string> = {
    "User-Agent": USER_AGENT,
    Accept: "text/html,text/plain,application/xhtml+xml;q=0.9,*/*;q=0.8"
  };
  if (options.etag) {
    headers["If-None-Match"] = options.etag;
  }

  let lastError = "";
  let blocked = false;
  let lastStatus: number | undefined;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(doc.url, { headers, signal: controller.signal, redirect: "follow" });
      clearTimeout(timer);
      lastStatus = res.status;

      if (res.status === 304) {
        return { status: "not_modified", httpStatus: 304, etag: options.etag };
      }

      const raw = await res.text();
      if (looksLikeBotChallenge(res.status, raw)) {
        blocked = true;
        lastError = `Site blocked direct fetch (HTTP ${res.status})`;
        break;
      }

      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
        continue;
      }

      const cleaned = cleanPolicyContent(raw);
      if (cleaned.text.length < 40) {
        blocked = true;
        lastError = "Fetched page returned empty or JS-gated content";
        break;
      }

      const fetchedAt = new Date().toISOString();
      const snapshot: PolicySnapshot = {
        serviceId: service.id,
        serviceName: service.name,
        docType,
        url: doc.url,
        fetchedAt,
        effectiveDate: cleaned.effectiveDate ?? fetchedAt.slice(0, 10),
        sourceType: "live",
        cleanText: cleaned.text,
        sha256: sha256Hex(cleaned.text),
        hiddenSegments: cleaned.hiddenSegments
      };

      return {
        status: "ok",
        snapshot,
        etag: res.headers.get("etag") ?? undefined,
        httpStatus: res.status,
        fallbackUsed: false
      };
    } catch (err) {
      clearTimeout(timer);
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  if (allowOtaFallback) {
    const otaSnapshot = await fetchFromOpenTermsArchive(service, docType, fetchImpl);
    if (otaSnapshot) {
      return {
        status: "ok",
        snapshot: otaSnapshot,
        httpStatus: lastStatus,
        fallbackUsed: true,
        reason: `${lastError}; served from Open Terms Archive fallback.`
      };
    }
  }

  return {
    status: blocked ? "blocked" : "error",
    httpStatus: lastStatus,
    fallbackUsed: false,
    reason: lastError || "Fetch failed"
  };
}
