#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000}"
ENDPOINT="${BASE_URL}/api/agent"
CLIENT_ID="${CLIENT_ID:-smoke-client}"
ACTOR_USER_ID="${ACTOR_USER_ID:-11111111-1111-4111-8111-111111111111}"

json_body='{"action":"project.search","actor":{"userId":"'"$ACTOR_USER_ID"'","source":"assistant"},"payload":{"query":"test"}}'
tmp_prefix="/tmp/koreyaro_smoke_$$"

echo "[1/6] invalid content-type -> expect 415"
code=$(curl -s -o "${tmp_prefix}_1.json" -w "%{http_code}" \
  -X POST "$ENDPOINT" \
  -H "x-agent-client-id: $CLIENT_ID" \
  -H "Authorization: Bearer ${AGENT_API_KEY:-invalid}" \
  --data "$json_body")
echo "status=$code"

echo "[2/6] json without auth header -> expect 401 (or 500 if auth env is unset)"
code=$(curl -s -o "${tmp_prefix}_2.json" -w "%{http_code}" \
  -X POST "$ENDPOINT" \
  -H "content-type: application/json" \
  -H "x-agent-client-id: $CLIENT_ID" \
  --data "$json_body")
echo "status=$code"

if [[ -n "${AGENT_API_KEY:-}" ]]; then
  echo "[3/6] api key auth + valid json -> expect 200/422"
  code=$(curl -s -o "${tmp_prefix}_3.json" -w "%{http_code}" \
    -X POST "$ENDPOINT" \
    -H "content-type: application/json" \
    -H "x-agent-client-id: $CLIENT_ID" \
    -H "Authorization: Bearer $AGENT_API_KEY" \
    --data "$json_body")
  echo "status=$code"

  echo "[4/6] api key auth + invalid client id -> expect 401"
  code=$(curl -s -o "${tmp_prefix}_4.json" -w "%{http_code}" \
    -X POST "$ENDPOINT" \
    -H "content-type: application/json" \
    -H "x-agent-client-id: !!invalid!!" \
    -H "Authorization: Bearer $AGENT_API_KEY" \
    --data "$json_body")
  echo "status=$code"
fi

if [[ -n "${AGENT_API_SECRET:-}" ]]; then
  echo "[5/6] hmac auth + nonce"
  ts=$(date +%s)
  nonce="nonce-$(date +%s)-$$"
  sig_payload="${ts}.${nonce}.${json_body}"
  sig="v1=$(printf "%s" "$sig_payload" | openssl dgst -sha256 -hmac "$AGENT_API_SECRET" -hex | awk '{print $2}')"

  code=$(curl -s -o "${tmp_prefix}_5.json" -w "%{http_code}" \
    -X POST "$ENDPOINT" \
    -H "content-type: application/json" \
    -H "x-agent-client-id: $CLIENT_ID" \
    -H "x-agent-timestamp: $ts" \
    -H "x-agent-nonce: $nonce" \
    -H "x-agent-signature: $sig" \
    --data "$json_body")
  echo "status=$code"

  echo "[6/6] replay same nonce/signature -> expect 409"
  code=$(curl -s -o "${tmp_prefix}_6.json" -w "%{http_code}" \
    -X POST "$ENDPOINT" \
    -H "content-type: application/json" \
    -H "x-agent-client-id: $CLIENT_ID" \
    -H "x-agent-timestamp: $ts" \
    -H "x-agent-nonce: $nonce" \
    -H "x-agent-signature: $sig" \
    --data "$json_body")
  echo "status=$code"
fi

if [[ -n "${AGENT_API_KEY:-}" && -n "${AGENT_API_SECRET:-}" ]]; then
  echo "[extra] ambiguous auth (Bearer + HMAC) -> expect 400"
  ts=$(date +%s)
  nonce="nonce-ambiguous-$(date +%s)-$$"
  sig_payload="${ts}.${nonce}.${json_body}"
  sig="v1=$(printf "%s" "$sig_payload" | openssl dgst -sha256 -hmac "$AGENT_API_SECRET" -hex | awk '{print $2}')"
  code=$(curl -s -o "${tmp_prefix}_7.json" -w "%{http_code}" \
    -X POST "$ENDPOINT" \
    -H "content-type: application/json" \
    -H "x-agent-client-id: $CLIENT_ID" \
    -H "Authorization: Bearer $AGENT_API_KEY" \
    -H "x-agent-timestamp: $ts" \
    -H "x-agent-nonce: $nonce" \
    -H "x-agent-signature: $sig" \
    --data "$json_body")
  echo "status=$code"
fi

echo "done. responses: ${tmp_prefix}_{1..7}.json"
