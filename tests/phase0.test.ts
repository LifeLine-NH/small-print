import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const rootDir = path.resolve(import.meta.dirname, "..");

describe("Phase 0: repository bootstrap and fixtures", () => {
  it("lists at least 20 real services with valid URLs", () => {
    const raw = fs.readFileSync(path.join(rootDir, "data/services.json"), "utf8");
    const services = JSON.parse(raw) as Array<{
      id: string;
      name: string;
      otaSlug: string;
      documents: Array<{ type: string; url: string }>;
    }>;

    expect(services.length).toBeGreaterThanOrEqual(20);
    const ids = new Set(services.map((s) => s.id));
    expect(ids.size).toBe(services.length);

    for (const s of services) {
      expect(s.name.length).toBeGreaterThan(0);
      expect(s.otaSlug.length).toBeGreaterThan(0);
      expect(s.documents.length).toBeGreaterThanOrEqual(2);
      for (const d of s.documents) {
        expect(d.url.startsWith("https://")).toBe(true);
      }
    }
  });

  it("includes 5 saved policy fixtures plus 1 adversarial prompt-injection fixture", () => {
    const expected = [
      "spotify-privacy-v1.html",
      "dropbox-terms-v1.html",
      "github-terms-v1.html",
      "discord-terms-v1.html",
      "notion-terms-v1.html",
      "adversarial-inject.html"
    ];
    for (const file of expected) {
      const fullPath = path.join(rootDir, "data/fixtures", file);
      expect(fs.existsSync(fullPath), `${file} should exist`).toBe(true);
      expect(fs.readFileSync(fullPath, "utf8").length).toBeGreaterThan(100);
    }
  });
});
