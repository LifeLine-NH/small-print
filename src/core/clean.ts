import * as cheerio from "cheerio";
import type { CleanedPolicy, HiddenTextSegment } from "./types.js";

const HIDDEN_STYLE_PATTERNS: Array<{ reason: string; regex: RegExp }> = [
  { reason: "display:none", regex: /display\s*:\s*none/i },
  { reason: "visibility:hidden", regex: /visibility\s*:\s*hidden/i },
  { reason: "opacity:0", regex: /opacity\s*:\s*0(?:\.0+)?(?:\s*;|\s*$)/i },
  { reason: "font-size:0", regex: /font-size\s*:\s*0(?:px|em|rem|%)?/i },
  { reason: "white-on-white", regex: /color\s*:\s*(?:#fff(?:fff)?|white|rgba?\(\s*255\s*,\s*255\s*,\s*255)/i }
];

const EFFECTIVE_DATE_REGEX =
  /(?:effective\s+date|last\s+updated|updated\s+on|effective)\s*:?\s*(\d{4}-\d{2}-\d{2}|(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2},?\s+\d{4})/i;

function normalizeDateString(raw: string): string | undefined {
  const isoMatch = raw.match(/(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString().slice(0, 10);
}

/**
 * Converts raw HTML or plain/markdown policy text into deterministic normalized lines,
 * while capturing any hidden DOM text segments before stripping them.
 */
export function cleanPolicyContent(raw: string): CleanedPolicy {
  const trimmed = raw.trim();
  const looksLikeHtml = /<(?:html|body|main|article|div|p|h1|h2|section)\b/i.test(trimmed);

  const hiddenSegments: HiddenTextSegment[] = [];
  let lines: string[] = [];

  if (!looksLikeHtml) {
    lines = trimmed
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter((line) => line.length > 0);
  } else {
    const $ = cheerio.load(trimmed);

    // 1. Capture hidden DOM text BEFORE stripping so injection detector can audit it
    $("[style], [hidden], [aria-hidden='true']").each((_, el) => {
      const $el = $(el);
      const style = $el.attr("style") ?? "";
      const isHiddenAttr = $el.attr("hidden") !== undefined;
      const matchedReasons: string[] = [];

      if (isHiddenAttr) matchedReasons.push("hidden-attribute");
      for (const pat of HIDDEN_STYLE_PATTERNS) {
        if (pat.regex.test(style)) matchedReasons.push(pat.reason);
      }

      if (matchedReasons.length > 0) {
        const text = $el.text().replace(/\s+/g, " ").trim();
        if (text.length > 0) {
          hiddenSegments.push({ reason: matchedReasons.join(", "), text });
        }
        $el.remove();
      }
    });

    // 2. Remove boilerplate elements
    $("script, style, noscript, nav, footer, header, iframe, svg, form, button, aside").remove();

    const root = $("main").length > 0 ? $("main").first() : $("article").length > 0 ? $("article").first() : $("body");

    const extracted: string[] = [];
    const blockSelector = "h1, h2, h3, h4, p, li, blockquote, tr";
    const blocks = root.find(blockSelector);

    if (blocks.length > 0) {
      blocks.each((_, el) => {
        const tag = el.tagName?.toLowerCase() ?? "";
        const text = $(el).text().replace(/\s+/g, " ").trim();
        if (!text) return;
        if (tag === "h1") extracted.push(`# ${text}`);
        else if (tag === "h2") extracted.push(`## ${text}`);
        else if (tag === "h3" || tag === "h4") extracted.push(`### ${text}`);
        else if (tag === "li") extracted.push(`- ${text}`);
        else extracted.push(text);
      });
    } else {
      const fallback = root.text().replace(/\r\n/g, "\n").split("\n");
      for (const l of fallback) {
        const clean = l.replace(/\s+/g, " ").trim();
        if (clean) extracted.push(clean);
      }
    }

    // Deduplicate adjacent identical lines
    lines = extracted.filter((line, idx) => idx === 0 || line !== extracted[idx - 1]);
  }

  const text = lines.join("\n");
  const dateMatch = text.match(EFFECTIVE_DATE_REGEX);
  const effectiveDate = dateMatch ? normalizeDateString(dateMatch[1]) : undefined;

  return {
    text,
    lines,
    hiddenSegments,
    effectiveDate
  };
}
