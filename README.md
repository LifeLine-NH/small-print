<p align="left">
  <img src="web/public/logo.png" alt="Small Print logo" width="84" />
</p>

# Small Print

A personal policy-change watcher running on a **Fly.io Sprite** using the **Box Connector** (plus optional GitHub, Pinecone, and OpenRouter Connectors).

Small Print fetches real Terms of Service and Privacy Policy history from **Open Terms Archive** public version repositories (`OpenTermsArchive/pga-versions` and `OpenTermsArchive/contrib-versions`) and live policy pages, stores fetched copies and diffs in your **Box** account with SHA-256 checksums, grades changes deterministically against your `my-red-lines.md`, and logs every scheduled run including fetch failures.

---

## Live Sprite
- **URL:** https://small-print-cauft.sprites.app
- **Health check:** `GET /health`
- **Last run log:** `GET /api/runs/latest`

---

## Run Locally (Zero API Keys)

```bash
pnpm install
pnpm test        # 11 test suites (31 tests) — uses isolated FIXTURE files in tests/fixtures/
pnpm replay:6m   # Fetches real commits from OpenTermsArchive and verifies verbatim quotes
pnpm build && pnpm start
```

Open **http://localhost:8080**. The app starts in an empty state until you click **Sync Real OTA History** (or run `pnpm nightly`), because synthetic fixtures are never loaded in production.

---

## Open Terms Archive Coverage

- **Covered in `OpenTermsArchive/pga-versions` (4):** Spotify, Reddit, X, LinkedIn
- **Covered in `OpenTermsArchive/contrib-versions` (6):** GitHub, Discord, Zoom, Substack, Linear, Cloudflare
- **Not covered in Open Terms Archive (10):** Dropbox, Notion, Figma, OpenAI, Anthropic, Slack, Adobe, Canva, Stripe, Vercel
  *(These rely on direct fetches during nightly runs and are counted under **Services Stored** only after a version is successfully stored.)*

---

## Fly.io Sprite Deployment & Scheduled Wake

1. Create a Sprite (`sprite create small-print`) and attach your **Box** Connector (and optionally **GitHub**, **OpenRouter**, **Pinecone**) in the Fly.io Dashboard.
2. Discover connector gateway URLs inside the Sprite with `sprite-env connectors list` — **never store raw API keys in Sprite `process.env`**.
3. Register the HTTP service on port `8080`:
   ```bash
   sprite-env services create small-print --http-port 8080 --restart always -- \
     /bin/sh -lc "cd /home/sprite/small-print && set -a && . ./.env.sprite && set +a && node dist/src/server/index.js"
   ```
4. **Scheduled wake while sleeping** — Fly Sprites 2 supports native scheduled automations that wake a sleeping Sprite, run the job, and sleep again:
   ```bash
   sprite-env automation create nightly-watch \
     --cron "0 2 * * *" --exec --after sleep_if_woken -- \
     /bin/sh -lc "cd /home/sprite/small-print && set -a && . ./.env.sprite && set +a && TRIGGER_SOURCE=sprite_automation node dist/scripts/nightly.js"
   ```
   Alternatively, an external scheduler can wake the Sprite via `POST /api/cron/run` with `Authorization: Bearer <CRON_SECRET>`.

---

## Honest Limits

- **Not legal advice.** Every summary and opt-out draft links back to the exact fetched source/commit and should be reviewed by a human.
- **Checksums, not cryptographic signatures.** Small Print records the SHA-256 hash of each fetched file so you can verify your stored copy hasn't been altered locally; it does not produce third-party signed attestations or legal proof of what a website displayed.
- **Cosmetic edits are hidden, and counted.** Edits that only change dates, link targets or link text, formatting, repeated words, table numbers, lone headings, or move text around are left out of the change list. Each change shows how many cosmetic edits were hidden.
- **Grounded grading.** The model writes a two sentence summary and a verdict (`WORSE`, `BETTER` or `MINOR`), and must quote the most important sentence. The verdict is used only when that quote is found word for word in the changed lines; the page marks it "Quote checked". Otherwise the deterministic, negation-aware rules decide, and anything unclear stays `NEEDS REVIEW`. With no model reachable, the rules alone decide.
- **History, not just the latest edit.** Each sync walks back through the last 12 archive commits of every document and keeps up to 3 real changes per document.
- **Public sync is rate limited.** Anyone can start one sync every 3 hours (set `PUBLIC_RUNS_PER_WINDOW` and `PUBLIC_RUN_WINDOW_HOURS` to change it). The limit is kept on disk, so a restart does not reset it, and `GET /api/run/status` says when the next one opens. The nightly run and `POST /api/cron/run` are separate.
- **Opt-out actions are strictly quoted.** Opt-out buttons and deadlines appear only when the quoted changed text explicitly states an opt-out channel or opt-out window.
- **Fetch failures are explicit.** Sites that return `403`/`429` or bot challenges are recorded in `/SmallPrint/runs/run-log.json` and displayed on the page — never reported as "no change."
- **Box connector limits.** Box share links are not created from the Sprite; files stay private in your Box account.
