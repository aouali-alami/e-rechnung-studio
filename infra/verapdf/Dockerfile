# veraPDF sidecar: Node HTTP wrapper around the official veraPDF CLI (PDF/A conformance).
FROM eclipse-temurin:21-jre
ARG VERAPDF_URL=https://software.verapdf.org/releases/verapdf-installer.zip
RUN apt-get update && apt-get install -y --no-install-recommends curl unzip ca-certificates \
  && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
  && apt-get install -y --no-install-recommends nodejs \
  && rm -rf /var/lib/apt/lists/*
COPY auto-install.properties /tmp/auto-install.properties
RUN curl -fsSL -o /tmp/verapdf.zip "${VERAPDF_URL}" \
  && unzip -q /tmp/verapdf.zip -d /tmp/verapdf \
  && java -jar /tmp/verapdf/*/verapdf-izpack-installer-*.jar -options /tmp/auto-install.properties \
  && rm -rf /tmp/verapdf /tmp/verapdf.zip \
  && useradd --system --create-home verapdf
COPY server.mjs /opt/verapdf-server/server.mjs
USER verapdf
ENV PORT=8083 VERAPDF=/opt/verapdf/verapdf
EXPOSE 8083
HEALTHCHECK --interval=10s --timeout=3s --retries=10 CMD curl -sf http://127.0.0.1:8083/health || exit 1
CMD ["node", "/opt/verapdf-server/server.mjs"]
