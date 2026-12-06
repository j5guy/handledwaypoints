# Debian-based (not alpine) so bcrypt's prebuilt native binary works without compiling from source.
FROM node:24-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
# build-essential/python3 are a fallback for platforms without a prebuilt bcrypt binary; installed and purged in this
# one layer. gosu drops root -> app in docker-entrypoint.sh.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates gosu build-essential python3 \
    && npm ci --omit=dev \
    && apt-get purge -y --auto-remove build-essential python3 \
    && rm -rf /var/lib/apt/lists/*

COPY . .
RUN npx sass public/scss/main.scss public/css/main.css --style=compressed --no-source-map

RUN groupadd -r app && useradd -r -g app app \
    && mkdir -p .secrets \
    && chown -R app:app /app

# Strip Windows line endings if checked out with them (a CRLF shebang fails at container start).
RUN sed -i 's/\r$//' docker-entrypoint.sh && chmod +x docker-entrypoint.sh

EXPOSE 5640

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5640)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "server.js"]
