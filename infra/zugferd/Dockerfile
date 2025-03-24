# ZUGFeRD sidecar: Node HTTP wrapper around the official Mustangproject CLI.
FROM eclipse-temurin:21-jre
ARG MUSTANG_VERSION=2.26.0
ARG MUSTANG_SHA256=42d7868cb68264874a7b8cab4c3587b03b23ccc7cd72373da917f66758bb9736
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
  && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
  && apt-get install -y --no-install-recommends nodejs \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /opt/mustang \
  && curl -fsSL -o /opt/mustang/Mustang-CLI.jar \
     "https://github.com/ZUGFeRD/mustangproject/releases/download/core-${MUSTANG_VERSION}/Mustang-CLI-${MUSTANG_VERSION}.jar" \
  && echo "${MUSTANG_SHA256}  /opt/mustang/Mustang-CLI.jar" | sha256sum -c - \
  && useradd --system --create-home zugferd
COPY server.mjs /opt/zugferd/server.mjs
USER zugferd
ENV PORT=8082 MUSTANG_JAR=/opt/mustang/Mustang-CLI.jar JAVA_OPTS=-Xmx512m
EXPOSE 8082
HEALTHCHECK --interval=10s --timeout=3s --retries=10 CMD curl -sf http://127.0.0.1:8082/health || exit 1
CMD ["node", "/opt/zugferd/server.mjs"]
