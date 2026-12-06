#!/bin/sh
set -e

# Runs as root (see the Dockerfile) so it can fix ownership of the secrets mount every boot: a named volume can end up
# root-owned, and a bind mount is owned by whatever uid created it on the host.
SECRETS_DIR="/app/.secrets"
mkdir -p "$SECRETS_DIR"
chown -R app:app "$SECRETS_DIR"

# Without a sessionSecret env var, use the one in the secrets volume, creating it on first boot. It is generated here,
# at run time, so every install has its own (the same scheme as the other Waypoints apps).
if [ -z "$sessionSecret" ]; then
    if [ ! -s "$SECRETS_DIR/session-secret" ]; then
        (umask 077 && gosu app node -e "process.stdout.write(require('crypto').randomBytes(64).toString('hex'))" > "$SECRETS_DIR/session-secret")
        chown app:app "$SECRETS_DIR/session-secret"
    fi
    chmod 600 "$SECRETS_DIR/session-secret"
    export sessionSecret="$(cat "$SECRETS_DIR/session-secret")"
fi

# gosu execs directly, so signals (SIGTERM on `docker stop`) reach the real node process.
exec gosu app "$@"
