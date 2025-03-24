# KoSIT validator with the XRechnung configuration, running as an HTTP daemon.
# Versions and checksums must match infra/versions.json.
# Built and run in CI (integration job); see docker-compose.yml.
FROM eclipse-temurin:21-jre

ARG VALIDATOR_VERSION=1.6.3
ARG VALIDATOR_SHA256=799e64befca97d4080e03608c80b85dd5a5ecc5f4ae4f35d1116ec2855b9a7c9
ARG CONFIG_TAG=v2026-08-31
ARG CONFIG_ASSET=xrechnung-3.0.2-validator-configuration-2026-08-31.zip
ARG CONFIG_SHA256=2530cd107c414511c5d0462ec10f886910395abfca820db82e83d70bf01221a8

WORKDIR /opt/kosit
RUN apt-get update && apt-get install -y --no-install-recommends curl unzip \
  && rm -rf /var/lib/apt/lists/* \
  && curl -fsSL -o validator.jar \
     "https://github.com/itplr-kosit/validator/releases/download/v${VALIDATOR_VERSION}/validator-${VALIDATOR_VERSION}-standalone.jar" \
  && echo "${VALIDATOR_SHA256}  validator.jar" | sha256sum -c - \
  && curl -fsSL -o config.zip \
     "https://github.com/itplr-kosit/validator-configuration-xrechnung/releases/download/${CONFIG_TAG}/${CONFIG_ASSET}" \
  && echo "${CONFIG_SHA256}  config.zip" | sha256sum -c - \
  && unzip -q config.zip -d configuration && rm config.zip \
  && useradd --system kosit
USER kosit

EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=10 \
  CMD curl -sf http://127.0.0.1:8080/server/health || exit 1
CMD ["java", "-jar", "validator.jar", "-s", "configuration/scenarios.xml", "-r", "configuration", "-D", "-H", "0.0.0.0", "-P", "8080", "-G"]
