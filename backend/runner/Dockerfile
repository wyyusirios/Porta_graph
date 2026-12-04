FROM node:24-bookworm-slim
ARG SEMGREP_VERSION=1.188.0
ARG OSV_VERSION=2.7.1
ARG GITLEAKS_VERSION=8.30.1
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv curl ca-certificates git && rm -rf /var/lib/apt/lists/*
RUN python3 -m venv /opt/semgrep && /opt/semgrep/bin/pip install --no-cache-dir semgrep==${SEMGREP_VERSION}
RUN curl -fL --retry 3 https://github.com/google/osv-scanner/releases/download/v${OSV_VERSION}/osv-scanner_linux_amd64 -o /usr/local/bin/osv-scanner && chmod 755 /usr/local/bin/osv-scanner
RUN curl -fL --retry 3 https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz -o /tmp/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz && curl -fL --retry 3 https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_checksums.txt -o /tmp/checksums.txt && cd /tmp && grep " gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz$" checksums.txt | sha256sum -c - && tar -xzf gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz -C /usr/local/bin gitleaks && rm gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz checksums.txt
ENV PATH="/opt/semgrep/bin:${PATH}" HOME=/tmp CI=true SEMGREP_SEND_METRICS=off
COPY prepare.py inspect.mjs task.mjs node-reporter.mjs python-analysis.py rules.yml gitleaks.toml osv.toml /opt/runner/
RUN mkdir /work && chown node:node /work
USER node
WORKDIR /work
CMD ["node", "--version"]
