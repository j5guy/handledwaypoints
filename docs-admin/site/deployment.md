---
title: Deployment
summary: Docker, running without Docker, and every environment variable.
space: administration
path: handled-deployment
parent: handled-waypoints-admin
published: true
sidebar_position: 1
---

# Deployment

Handled needs **Node 24** and **MongoDB**. Nothing else: no git, no disk storage, no mail server.

## Docker

```bash
cp .env.example .env          # set mongoHost=mongo for the bundled database
docker compose -f docker-compose.yml -f docker-compose.mongo.yml up -d --build
```

The app listens on port **5640**. The image makes a session secret on first boot and keeps it in the `secrets-data`
volume, so sessions survive restarts. Put a TLS reverse proxy in front for HTTPS, then set `WEB_PROTOCOL=https` (it
switches cookies to `Secure` and adds the `__Host-` prefix to the CSRF cookie) and `TRUST_PROXY=1`.

To use your own MongoDB, leave out the `docker-compose.mongo.yml` overlay and set `MONGO_URI`.

## Without Docker

```bash
npm ci
npm run build-css
# set sessionSecret and the MongoDB settings in .env
npm start
```

## Environment variables

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `5640` | Port to listen on. |
| `sessionSecret` | none | 32+ random characters. Required outside Docker; the app refuses to start without it. |
| `MONGO_URI` | none | A full connection string. Wins over the four values below. |
| `mongoHost`, `mongoPort`, `mongoDBName`, `mongoUser`, `mongoPass` | `localhost`, `27017`, `handledwaypoints` | Build the connection string. |
| `WEB_PROTOCOL` | `http` | `https` when a proxy terminates TLS. |
| `TRUST_PROXY` | off | Number of proxies in front (usually `1`). Leave blank if people reach the app directly. |
| `TZ` | `America/New_York` | Time zone given to a new house. Each house changes its own in Settings. |
| `PUBLIC_URL` | none | The address people use, e.g. `https://chores.example.com`. Needed for emailed links (password reset). Can also be set in Admin > Sign-up. |
| `SIGNUPS` | open | `closed` stops new houses being made once the first exists. |

## Deploy workflows

A push to `test` runs `.gitea/workflows/test.yml` on the test server; a push to `master` runs `prod.yml` on the
production server. Both run lint and the tests before restarting the `handledwaypoints` service. Each server needs its
own `.env` in `/var/www/html/handledwaypoints`, made by hand.

After the restart, `prod.yml` publishes the version in `package.json` from a clean clone: Gitea and GitHub releases,
the `master` branch to GitHub, and container images. `scripts/publish-gate.sh` runs first and stops all publishing if a
commit has the wrong author email, or a secret, a denylisted string or a blocked file is found. The secrets and the
variable it needs are listed at the top of `prod.yml`.

## Health check

`GET /healthz` returns `{ "ok": true, "version": "..." }`. The Docker image uses it for its health check.

## Making houses

Anyone who can open the site can make a house while sign-ups are open. For a private server, make your own house
first, then set `SIGNUPS=closed` and restart. Several houses can share one server; each only ever sees its own data.
