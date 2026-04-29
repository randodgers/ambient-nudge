#!/usr/bin/env bash
# test-capture-roundtrip.sh
# Sends a test transcript to /capture and verifies a nudge row appears in Supabase.
# TODO (Phase 1): implement once /capture route is built.

set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000}"
SECRET="${NUDGE_SECRET:-}"

if [[ -z "$SECRET" ]]; then
  echo "Error: NUDGE_SECRET env var is required" >&2
  exit 1
fi

echo "Sending test transcript to $BASE_URL/capture ..."

# TODO: uncomment and fill in once /capture is implemented
# RESPONSE=$(curl -s -X POST "$BASE_URL/capture" \
#   -H "Content-Type: application/json" \
#   -H "x-nudge-secret: $SECRET" \
#   -d '{"transcript": "remind me to drink water every two hours during work"}')
#
# echo "Response: $RESPONSE"
# NUDGE_ID=$(echo "$RESPONSE" | jq -r '.id')
#
# if [[ -z "$NUDGE_ID" || "$NUDGE_ID" == "null" ]]; then
#   echo "FAIL: no nudge id in response" >&2
#   exit 1
# fi
#
# echo "OK: nudge created with id $NUDGE_ID"

echo "Placeholder — implement in Phase 1"
exit 0
