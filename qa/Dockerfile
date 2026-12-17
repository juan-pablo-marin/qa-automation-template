# QA runner: Node + Playwright browsers + Newman + k6 + jq in one image.
# Keep the Playwright tag in sync with @playwright/test in package.json.
FROM grafana/k6:2.2.0 AS k6

FROM mcr.microsoft.com/playwright:v1.66.0-noble
RUN apt-get update \
 && apt-get install -y --no-install-recommends jq curl \
 && rm -rf /var/lib/apt/lists/*
COPY --from=k6 /usr/bin/k6 /usr/bin/k6

WORKDIR /qa
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .

ENV CI=true \
    BASE_URL=http://sample-app:3000 \
    SUITES="api ui perf"
ENTRYPOINT ["bash", "run-tests.sh"]
CMD ["all"]
