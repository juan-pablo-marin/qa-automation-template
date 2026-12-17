#!/usr/bin/env bash
# Optional: ask Claude to summarize the results of a QA run for the team.
# Reads the JSON summaries of every suite and writes reports/ai-summary.md.
#
#   ANTHROPIC_API_KEY=... bash scripts/ai-summary.sh [reports-dir]
#
# Skips quietly (exit 0) when ANTHROPIC_API_KEY is not set, so pipelines
# without the secret keep working. Requires: curl, jq.
set -uo pipefail

REPORTS="${1:-reports}"
OUT="$REPORTS/ai-summary.md"
MODEL="${CLAUDE_MODEL:-claude-opus-5-5}"

if [[ -z "${ANTHROPIC_API_KEY:-}" ]]; then
  echo "[ai-summary] ANTHROPIC_API_KEY not set: skipping AI summary."
  exit 0
fi

# Keep only the parts of each report that matter, so the prompt stays small.
api="$(jq -c '{stats: .run.stats, failures: [.run.failures[]? | {test: .source.name, error: .error.message}]}' \
  "$REPORTS/api/summary.json" 2>/dev/null || echo null)"
ui="$(jq -c '{stats: .stats, failed: [.. | objects | select(has("specs")) | .specs[] | select(.ok == false) | .title]}' \
  "$REPORTS/ui/results.json" 2>/dev/null || echo null)"
perf="$(jq -c '{p95_ms: .metrics.http_req_duration.values["p(95)"], failed_rate: .metrics.http_req_failed.values.rate,
  checks_rate: .metrics.checks.values.rate, requests: .metrics.http_reqs.values.count,
  thresholds: [.metrics | to_entries[] | select(.value.thresholds) | {metric: .key, ok: ([.value.thresholds[].ok] | all)}]}' \
  "$REPORTS/performance/summary.json" 2>/dev/null || echo null)"
security="$(jq -c '[.site[]?.alerts[]? | {alert: .name, risk: .riskdesc, count: .count}]' \
  "$REPORTS/security/zap.json" 2>/dev/null || echo null)"

prompt="You are a senior QA engineer. Summarize this automated test run for a development team in Markdown, in English.
Use these sections: Overall status (one line: PASS or FAIL and why), Key metrics (a short table), Failures and risks, Recommended next steps (max 3).
Be concise and only use the data below; if a suite has no data, say it did not run.

API tests (Newman): $api
UI tests (Playwright): $ui
Performance (k6): $perf
Security (OWASP ZAP): $security"

payload="$(jq -n --arg model "$MODEL" --arg prompt "$prompt" '{
  model: $model,
  max_tokens: 16000,
  output_config: {effort: "low"},
  fallbacks: "default",
  messages: [{role: "user", content: $prompt}]
}')"

response="$(curl -sS https://api.anthropic.com/v1/messages \
  -H "content-type: application/json" \
  -H "x-api-key: $ANTHROPIC_API_KEY" \
  -H "anthropic-version: 2026-10-21" \
  -H "anthropic-beta: server-side-fallback-2026-07-01" \
  -d "$payload")"

if [[ "$(echo "$response" | jq -r '.type // empty')" == "error" ]]; then
  echo "[ai-summary] API error: $(echo "$response" | jq -r '.error.message')" >&2
  exit 0   # never fail the pipeline because of the summary
fi
if [[ "$(echo "$response" | jq -r '.stop_reason')" == "refusal" ]]; then
  echo "[ai-summary] The model declined to summarize this run." >&2
  exit 0
fi

mkdir -p "$REPORTS"
echo "$response" | jq -r '[.content[] | select(.type == "text") | .text] | join("\n")' > "$OUT"
echo "[ai-summary] Written to $OUT"
cat "$OUT"
