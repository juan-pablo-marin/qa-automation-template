#!/usr/bin/env bash
# QA orchestrator: runs one or all suites against BASE_URL and collects reports.
#
#   bash run-tests.sh [api|ui|perf|security|summary|all]
#
# Environment:
#   BASE_URL      application under test        (default http://localhost:3000)
#   APP_USER      test user                     (default qa)
#   APP_PASSWORD  test password                 (default qa-password)
#   PROFILE       k6 profile: smoke | load      (default smoke)
#   K6_OUT        extra k6 output, e.g. influxdb=http://influxdb:8086/k6
#   ZAP_DOCKER    run ZAP through Docker when 1 (default 1)
#   SUITES        suites run by "all"           (default "api ui perf security")
set -uo pipefail
cd "$(dirname "$0")"

SUITE="${1:-all}"
export BASE_URL="${BASE_URL:-http://localhost:3000}"
export APP_USER="${APP_USER:-qa}"
export APP_PASSWORD="${APP_PASSWORD:-qa-password}"
REPORTS="reports"
declare -A RESULT=()

log() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

wait_for_app() {
  log "Waiting for $BASE_URL/health"
  for _ in $(seq 1 60); do
    curl -sf "$BASE_URL/health" >/dev/null && return 0
    sleep 2
  done
  echo "Application not reachable at $BASE_URL" >&2
  exit 1
}

run_api() {
  log "API tests (Newman)"
  mkdir -p "$REPORTS/api"
  npx newman run api/task-board.postman_collection.json \
    -e api/local.postman_environment.json \
    --env-var "baseUrl=$BASE_URL" --env-var "username=$APP_USER" --env-var "password=$APP_PASSWORD" \
    -r cli,htmlextra,junit,json \
    --reporter-htmlextra-export "$REPORTS/api/newman.html" \
    --reporter-junit-export "$REPORTS/api/junit.xml" \
    --reporter-json-export "$REPORTS/api/summary.json"
}

run_ui() {
  log "UI tests (Playwright)"
  npx playwright test
}

run_perf() {
  log "Performance tests (k6, profile ${PROFILE:-smoke})"
  mkdir -p "$REPORTS/performance"
  local out=()
  [[ -n "${K6_OUT:-}" ]] && out=(--out "$K6_OUT")
  REPORTS_DIR="$REPORTS/performance" k6 run "${out[@]}" \
    -e BASE_URL="$BASE_URL" -e APP_USER="$APP_USER" -e APP_PASSWORD="$APP_PASSWORD" \
    -e PROFILE="${PROFILE:-smoke}" -e REPORTS_DIR="$REPORTS/performance" \
    performance/load-test.js
}

run_security() {
  log "Security scan (OWASP ZAP baseline)"
  mkdir -p "$REPORTS/security"
  local cmd=(zap-baseline.py -t "$BASE_URL" -c zap-rules.tsv -r zap.html -J zap.json -m 1)
  if [[ "${ZAP_DOCKER:-1}" == "1" ]]; then
    cp security/zap-rules.tsv "$REPORTS/security/"
    chmod -R a+rwX "$REPORTS/security"   # the ZAP image runs as a non-root user
    docker run --rm --network host -v "$PWD/$REPORTS/security:/zap/wrk:rw" \
      ghcr.io/zaproxy/zaproxy:stable "${cmd[@]}"
  else
    (cd "$REPORTS/security" && cp ../../security/zap-rules.tsv . && "${cmd[@]}")
  fi
  # zap-baseline exit codes: 0 = pass, 1 = FAIL rules hit, 2 = only warnings
  local rc=$?
  [[ $rc -eq 2 ]] && return 0
  return $rc
}

run_suite() {
  local name="$1"
  if "run_$name"; then RESULT[$name]="PASS"; else RESULT[$name]="FAIL"; fi
}

case "$SUITE" in
  api|ui|perf|security) wait_for_app; run_suite "$SUITE" ;;
  summary) bash scripts/ai-summary.sh "$REPORTS"; exit 0 ;;
  all)
    wait_for_app
    for s in ${SUITES:-api ui perf security}; do run_suite "$s"; done
    bash scripts/ai-summary.sh "$REPORTS"
    ;;
  *) echo "Usage: $0 [api|ui|perf|security|summary|all]" >&2; exit 2 ;;
esac

log "Results"
status=0
for s in "${!RESULT[@]}"; do
  printf '  %-9s %s\n' "$s" "${RESULT[$s]}"
  [[ "${RESULT[$s]}" == "FAIL" ]] && status=1
done
echo "  Reports:  $PWD/$REPORTS"
exit $status
