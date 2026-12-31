import { describe, expect, it } from "vitest";
import { OpenRouterConnectorClient, parseGroundedVerdict } from "../src/connectors/openrouter.js";
import { applyVerifiedVerdict, gradePolicyDiff } from "../src/core/grade.js";
import { computePolicyDiff } from "../src/core/diff.js";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";

const removed = ["We do not use your messages to train our models."];
const added = ["We may use your messages to train and improve our AI models."];

describe("grounded model verdict", () => {
  it("keeps the verdict when the quote is copied exactly from the change", () => {
    const raw = `{"summary":"They can now train AI on your messages.","verdict":"worse","quote":"We may use your messages to train and improve our AI models."}`;
    expect(parseGroundedVerdict(raw, removed, added)).toMatchObject({ verdict: "worse", quoteSide: "added" });
  });

  it("drops the verdict when the quote was invented", () => {
    const raw = `{"summary":"x","verdict":"worse","quote":"We will sell your messages to advertisers."}`;
    const judged = parseGroundedVerdict(raw, removed, added);
    expect(judged?.verdict).toBeUndefined();
    expect(applyVerifiedVerdict(gradePolicyDiff(computePolicyDiff(removed[0], added[0])), judged ?? {}).source).toBe("rules");
  });

  it("returns null on text that is not JSON", () => {
    expect(parseGroundedVerdict("Sure! Here is my answer.", removed, added)).toBeNull();
  });

  it("applies a verified verdict through the client with a mocked model", async () => {
    const reply = {
      choices: [{ message: { content: `{"summary":"Minor tidy up.","verdict":"minor","quote":"We may use your messages to train and improve our AI models."}` } }]
    };
    const client = new OpenRouterConnectorClient({
      connectorUrl: "http://model.test",
      cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), "sp-")),
      fetchImpl: (async () => new Response(JSON.stringify(reply), { status: 200 })) as typeof fetch
    });
    const ruleGrade = gradePolicyDiff(computePolicyDiff(removed[0], added[0]));
    const explained = await client.explainChange({
      diffHash: "h1", serviceName: "Acme", docType: "privacy", grade: ruleGrade, removedLines: removed, addedLines: added
    });
    const grade = applyVerifiedVerdict(ruleGrade, explained);
    expect(grade.grade).toBe("minor");
    expect(grade.source).toBe("model_verified");
    expect(explained.text).toMatch(/Not legal advice/);
  });
});
