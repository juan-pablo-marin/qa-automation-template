# QA Automation Template

[![QA pipeline](https://github.com/juan-pablo-marin/qa-automation-template/actions/workflows/qa-pipeline.yml/badge.svg)](https://github.com/juan-pablo-marin/qa-automation-template/actions/workflows/qa-pipeline.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A ready-to-use, end-to-end QA setup that you can point at any web application:
**API tests** (Postman/Newman), **UI tests** (Playwright + Page Object Model),
**performance tests** (k6 with SLO thresholds and Grafana dashboards),
**security scanning** (OWASP ZAP baseline), **static analysis** (SonarQube),
and an optional **AI-written summary** of each run. All of it runs locally, in Docker,
in GitHub Actions, and in Jenkins.

A small sample application (a task board with login) is included as the system under test,
so the whole pipeline runs out of the box.

## Screenshots

| Sample app (desktop) | Sample app (Pixel 7) |
|---|---|
| ![Task board on desktop](docs/images/sample-app.png) | ![Task board on a Pixel 7 viewport](docs/images/sample-app-mobile.png) |

| Playwright report: 14 UI tests on desktop and mobile | Newman report: 11 requests, 30 assertions |
|---|---|
| ![Playwright HTML report](docs/images/playwright-report.png) | ![Newman htmlextra report](docs/images/newman-report.png) |

## Architecture

```mermaid
flowchart LR
    subgraph SUT[System under test]
        APP[sample-app<br/>Node HTTP API + UI]
    end
    subgraph QA[qa/ runner]
        ORCH[run-tests.sh]
        NEWMAN[Newman<br/>API contract tests]
        PW[Playwright<br/>UI tests, desktop + mobile]
        K6[k6<br/>load tests + thresholds]
        ZAP[OWASP ZAP<br/>baseline scan]
        AI[ai-summary.sh<br/>Claude API]
    end
    ORCH --> NEWMAN & PW & K6 & ZAP
    NEWMAN & PW & K6 & ZAP --> APP
    K6 -. metrics .-> INFLUX[(InfluxDB)] --> GRAFANA[Grafana dashboard]
    ORCH --> REPORTS[reports/<br/>HTML, JUnit, JSON]
    REPORTS --> AI
    REPORTS --> CI[GitHub Actions / Jenkins]
```

## What's inside

| Path | Purpose |
|---|---|
| `sample-app/` | Application under test: REST API with token auth, static UI, unit tests with coverage (`node:test`) |
| `qa/api/` | Postman collection: happy paths, negative cases, schema and response-time checks |
| `qa/ui/` | Playwright tests with Page Objects and fixtures, run on desktop Chrome and a mobile viewport |
| `qa/performance/` | k6 script with `smoke` and `load` profiles, custom metrics and pass/fail thresholds |
| `qa/security/` | OWASP ZAP baseline rules (which findings fail the build) |
| `qa/scripts/ai-summary.sh` | Optional: sends the JSON results to Claude and writes `reports/ai-summary.md` |
| `qa/run-tests.sh` | Orchestrator: waits for the app, runs suites, collects reports, returns a single exit code |
| `monitoring/` | Grafana provisioning and a k6 dashboard backed by InfluxDB |
| `docker-compose.yml` | App, QA runner, ZAP, InfluxDB, Grafana and SonarQube (opt-in profiles) |
| `.github/workflows/qa-pipeline.yml` | CI: unit tests, all QA suites, job summary, reports as artifacts, Docker run |
| `Jenkinsfile` | Same pipeline for Jenkins, fully containerized |

## Quick start

### With Docker (only Docker needed)

```bash
cp .env.example .env
docker compose up -d sample-app                   # http://localhost:3000  (user: qa / qa-password)
docker compose run --rm qa-runner                 # API + UI + performance
docker compose --profile security run --rm zap    # security scan
docker compose down -v
```

Reports are written to `qa/reports/`.

### Locally (Node 22+, k6)

```bash
cd sample-app && npm start                        # terminal 1

cd qa                                             # terminal 2
npm ci
npx playwright install chromium
bash run-tests.sh all                             # or: api | ui | perf | security | summary
```

Use `PW_CHANNEL=chrome` to run the UI tests on an installed Google Chrome instead of the bundled Chromium,
and `ZAP_DOCKER=0` if ZAP is installed locally.

### Performance monitoring in Grafana

```bash
docker compose --profile monitoring up -d
K6_OUT=influxdb=http://influxdb:8086/k6 PROFILE=load docker compose run --rm qa-runner perf
```

Open http://localhost:3001 and pick the **k6 Load Testing** dashboard.

## Quality gates

The run fails when any of these is not met:

| Area | Gate |
|---|---|
| API | Every assertion passes; each response under `maxResponseMs` (1 s) |
| UI | All scenarios pass on desktop and mobile (traces, screenshots and video kept on failure) |
| Performance | `http_req_failed` < 1 %, `p(95)` < 500 ms, checks > 99 % |
| Security | No missing anti-clickjacking, `X-Content-Type-Options` or CSP headers (`qa/security/zap-rules.tsv`) |
| Static analysis | SonarQube quality gate (`sonar.qualitygate.wait=true`) |

## Reports

| Suite | Output in `qa/reports/` |
|---|---|
| API | `api/newman.html`, `api/junit.xml`, `api/summary.json` |
| UI | `ui/html/index.html`, `ui/junit.xml`, `ui/results.json`, `ui/artifacts/` |
| Performance | `performance/summary.json` and console summary |
| Security | `security/zap.html`, `security/zap.json` |
| AI summary | `ai-summary.md` |

In GitHub Actions the key numbers are also shown in the job summary, and every report is uploaded as the `qa-reports` artifact.

## Optional AI summary

When `ANTHROPIC_API_KEY` is set (a repository secret in GitHub, a `ANTHROPIC_API_KEY` secret-text credential in Jenkins),
`qa/scripts/ai-summary.sh` sends a compact JSON digest of the results — never the full reports or any secrets —
to the Claude API and writes a short Markdown summary with status, key metrics, risks and next steps.
Without the key the step is skipped and the pipeline is unaffected. The model can be changed with `CLAUDE_MODEL`.

## Using it for your own application

1. Point `BASE_URL` to your application (and set `APP_USER` / `APP_PASSWORD` for a test account).
2. Replace the requests in `qa/api/*.postman_collection.json` (or export your own collection from Postman).
3. Add Page Objects in `qa/ui/pages/` and specs in `qa/ui/tests/`.
4. Adapt the scenarios and thresholds in `qa/performance/load-test.js` to your SLOs.
5. Tune which ZAP findings fail the build in `qa/security/zap-rules.tsv`.
6. Update `sonar-project.properties` with your source and coverage paths.
7. Delete `sample-app/` and the `sample-app` service when you no longer need the demo.

## Jenkins

Create a Pipeline job from this repository. The agent needs Docker with the Compose plugin.
Build parameters: `K6_PROFILE`, `RUN_SECURITY`, `RUN_SONAR` (needs a SonarQube server named `sonarqube`)
and `RUN_AI_SUMMARY` (needs the `ANTHROPIC_API_KEY` credential). JUnit results and HTML reports are published on each build.

## License

[MIT](LICENSE)
