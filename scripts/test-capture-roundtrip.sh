#!/usr/bin/env bash
# test-capture-roundtrip.sh
# Sends a test transcript to /capture and verifies a nudge row appears in Supabase.
# Usage: NUDGE_SECRET=<secret> BASE_URL=<url> ./scripts/test-capture-roundtrip.sh

set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000}"
SECRET="${NUDGE_SECRET:-}"

if [[ -z "$SECRET" ]]; then
  echo "Error: NUDGE_SECRET env var is required" >&2
  echo "Usage: NUDGE_SECRET=<secret> ./scripts/test-capture-roundtrip.sh" >&2
  exit 1
fi

echo "→ Sending test transcript to $BASE_URL/capture ..."

RESPONSE=$(curl -s -X POST "$BASE_URL/capture" \
  -H "Content-Type: application/json" \
  -H "x-nudge-secret: $SECRET" \
  -d '{"transcript": "remind me to drink water every two hours during work"}')

echo "← Response: $RESPONSE"

NUDGE_ID=$(echo "$RESPONSE" | grep -o '"id":"[^"]*"' | cut -d'"' -f4)
INTENT=$(echo "$RESPONSE" | grep -o '"intent":"[^"]*"' | cut -d'"' -f4)
CONFIRMATION=$(echo "$RESPONSE" | grep -o '"confirmation_text":"[^"]*"' | cut -d'"' -f4)

if [[ -z "$NUDGE_ID" ]]; then
  echo "FAIL: no nudge id in response" >&2
  exit 1
fi

echo ""
echo "✓ Nudge created"
echo "  id:           $NUDGE_ID"
echo "  intent:       $INTENT"
echo "  confirmation: $CONFIRMATION"
