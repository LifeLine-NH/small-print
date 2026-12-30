#!/usr/bin/env bash
set -euo pipefail

# Small Print — Fly.io Sprite Provisioning & Nightly Schedule Setup
# Prerequisites:
#   1. Signed in to Fly.io (`fly auth login` / `sprite login`)
#   2. Connectors configured in Fly.io Dashboard: Box, OpenRouter (optional: Pinecone, Deepgram)
#   3. ZERO raw API keys inside this Sprite environment.

echo "=== Small Print — Fly Sprite Setup ==="
pnpm install --prefer-offline
pnpm build

echo "Verifying deterministic tests and 6-month Open Terms Archive replay..."
pnpm test
pnpm replay:6m

echo "Seeding initial historical replay into configured EvidenceStore (${STORAGE_MODE:-local})..."
pnpm nightly -- --seed

echo "Setup complete. Start server with: pnpm start"
echo "Configure your Sprite nightly schedule to run: pnpm nightly (02:00 UTC daily)"
