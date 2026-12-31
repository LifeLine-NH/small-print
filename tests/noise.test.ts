import { describe, expect, it } from "vitest";
import { computePolicyDiff, isCosmeticHunk } from "../src/core/diff.js";

describe("cosmetic edit filter", () => {
  it("hides edits where only dates, links, formatting or repeated words changed", () => {
    expect(isCosmeticHunk(["#### Effective: September 29, 2025"], ["#### Effective: December 15, 2026"])).toBe(true);
    expect(
      isCosmeticHunk(
        ["Please visit [https://x.com/a](https://x.com/a) to see"],
        ["Please visit [GitHub Subprocessors](https://x.com/a) to see"]
      )
    ).toBe(true);
    expect(isCosmeticHunk(
        ["the UK Export Control Act 2002, the UK Export Control Act 2002 and the UK Export Control Order 2008"],
        ["the UK Export Control Act 2002 and the UK Export Control Order 2008"]
      )).toBe(true);
    expect(isCosmeticHunk(["at \\[URL\\] completely"], ["at [dis.gd/disputes](http://dis.gd/disputes) completely"])).toBe(true);
  });

  it("keeps edits that change meaning", () => {
    expect(isCosmeticHunk(["We do not sell your data."], ["We may sell your data."])).toBe(false);
    expect(isCosmeticHunk(["We do not train AI on your content."], ["We train AI on your content."])).toBe(false);
  });

  it("counts hidden edits and reports no change when every edit is cosmetic", () => {
    const diff = computePolicyDiff("Effective: May 1, 2025\n\nWe keep data.", "Effective: June 2, 2026\n\nWe keep data.");
    expect(diff.hasChanges).toBe(false);
    expect(diff.cosmeticCount).toBe(1);
  });
});
