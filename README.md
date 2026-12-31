<p align="left">
  <img src="web/public/logo.png" alt="Small Print logo" width="84" />
</p>

# Small Print

**We read the small print, so you don't have to.**

Live: https://small-print-cauft.sprites.app

---

## The story

Ada uses GitHub every day. In April 2026 GitHub added a new section to its Terms of Service: code from private repositories that you send to Copilot may now be used to train AI, unless you switch it off. Nobody emailed Ada about it. The change sat inside a long legal page.

Small Print caught it. The next morning Ada opened the page and saw:

- the exact new sentence, marked up in red like a contract someone went over with a pen,
- a plain note in the margin: *"They can now train AI on code from your private repos when you use Copilot. You can switch this off."*,
- a **Worse for you** stamp, and a tag saying the quote was checked word for word,
- a button that goes straight to GitHub's Copilot settings, and another to download her data.

That is the whole app. It watches the terms and privacy pages of the apps you use, and when one changes, it tells you in plain words whether it is worse or better for you and what you can do about it.

---

## What you can do with it

- **See what changed.** Every change shows the old and new wording side by side, with edits that change nothing (dates, links, formatting, moved text) hidden and counted.
- **Get a verdict you can trust.** A model writes a short summary and a verdict, but the verdict is used only if the model quotes a sentence that really appears in the change. Otherwise fixed rules decide, and anything unclear says so.
- **Pick what you care about.** Tick boxes such as "They train AI on my stuff" or "I lose the right to go to court", and add your own words to watch for. Changes that touch them go to the top and are marked in red.
- **Act on it.** Each change has buttons for the app's privacy settings, downloading your data, an opt out letter when the policy offers one, and the full policy.
- **Listen to your week.** A weekly briefing is read aloud on the page, and the full digest can be downloaded.
- **Ask a question.** "Does Spotify train AI on my voice?" gets an answer with the exact sentences it came from.
- **Keep your own copy.** Every policy version, change and digest is saved to your own Box account, with a checksum so you can tell if a copy was altered.

---

## How it works

1. **We watch.** Each night a Fly.io Sprite wakes up, checks the policy pages of the apps on your list, and goes back to sleep. Past versions come from the public Open Terms Archive.
2. **We mark it up.** The new version is laid over the old one, and cosmetic edits are filtered out.
3. **We tell you.** The change is graded, explained, saved to Box, and added to the weekly briefing.

Connectors used on the Sprite (no API keys live inside it):

| Connector | What it does |
| --- | --- |
| Box | Stores every policy copy, change, red lines file and digest |
| OpenRouter | Writes the plain summary and the verdict |
| Deepgram | Reads the weekly briefing aloud |
| Pinecone | Finds the right sentences when you ask a question |
| GitHub (optional) | Raises the archive rate limit |

---

## Apps watched

- **With history from the archive (10):** Spotify, Reddit, X, LinkedIn, GitHub, Discord, Zoom, Substack, Linear, Cloudflare
- **Watched live, no history yet (10):** Dropbox, Notion, Figma, OpenAI, Anthropic, Slack, Adobe, Canva, Stripe, Vercel. Their changes show from the first one we catch.

---

## Run it yourself

No keys needed.

```bash
pnpm install
pnpm test        # 11 test suites, 31 tests, using fixtures in tests/fixtures/
pnpm replay:6m   # checks quotes against real archive history
pnpm build && pnpm start
```

Open http://localhost:8080 and press **Check now** (or run `pnpm nightly`). The page starts empty, because made up data is never loaded.

Useful routes: `GET /health`, `GET /api/runs/latest`, `GET /api/run/status`, `GET /api/digests/latest`.

---

## Deploy on a Fly.io Sprite

1. Create a Sprite (`sprite create small-print`) and attach the Box connector, plus OpenRouter, Deepgram, Pinecone and GitHub if you want them, in the Fly.io dashboard.
2. Find the connector addresses inside the Sprite with `sprite-env connectors list`. Never put raw API keys in the Sprite's environment.
3. Run the web service on port 8080:
   ```bash
   sprite-env services create small-print --http-port 8080 --restart always -- \
     /bin/sh -lc "cd /home/sprite/small-print && set -a && . ./.env.sprite && set +a && node dist/src/server/index.js"
   ```
4. Wake it each night, even while it sleeps:
   ```bash
   sprite-env automation create nightly-watch \
     --cron "0 2 * * *" --exec --after sleep_if_woken -- \
     /bin/sh -lc "cd /home/sprite/small-print && set -a && . ./.env.sprite && set +a && TRIGGER_SOURCE=sprite_automation node dist/scripts/nightly.js"
   ```
   An outside scheduler can also call `POST /api/cron/run` with `Authorization: Bearer <CRON_SECRET>`.

---

## Honest limits

- **Not legal advice.** Every summary links back to the exact source, and a person should read it before acting.
- **Checksums, not signatures.** Each saved copy has a SHA-256 checksum so you can spot changes to your copy. It is not legal proof of what a website showed.
- **The model can be wrong.** That is why its verdict counts only when its quote is found word for word in the change. Without a model, the rules alone decide.
- **History is limited.** Each check looks back over the last 12 archive versions of a document and keeps up to 3 real changes.
- **Public checks are limited.** Anyone can start one check every 3 hours (change it with `PUBLIC_RUNS_PER_WINDOW` and `PUBLIC_RUN_WINDOW_HOURS`). The limit survives restarts. The nightly run is separate.
- **Settings links are picked by hand.** Privacy settings and data download buttons exist for Spotify, GitHub, Reddit, X, LinkedIn and OpenAI so far. Other apps show the full policy instead.
- **Opt out letters only appear when the policy says so.** The button shows only when the changed text names an opt out channel or deadline.
- **Failures are shown, not hidden.** Sites that block us are logged and shown on the page, never reported as "no change".
- **Your files stay private.** No Box share links are made.
