---
title: Data and backups
summary: What is stored, and how to back it up.
space: administration
path: handled-data
parent: handled-waypoints-admin
published: true
sidebar_position: 2
---

# Data and backups

Everything lives in **one MongoDB database** (`handledwaypoints` by default). The only other state is the session
secret (`/app/.secrets/session-secret` in Docker). Losing it signs everyone out, nothing more.

| Collection | Holds |
|---|---|
| `households` | The house: name, sign-in name, bcrypt password hash, time zone, optional PIN hash and lockout counters. |
| `people` | Names and colors. |
| `chores` | What, who, when, stars. |
| `completions` | One row per chore, person and day done, with the chore name and stars copied in. |
| `prizes`, `claims` | The prize list, and stars spent (name and cost copied in). |
| `sessions` | Sign-ins (managed by `connect-mongo`). |

A star balance is not stored: it is the sum of `completions.stars` minus the sum of `claims.cost`. Restoring a backup
therefore never leaves a balance out of step.

## Backing up

```bash
mongodump --uri "$MONGO_URI" --out backup-$(date +%F)
```

Restore with `mongorestore`. For the bundled container, run them with `docker compose exec mongo`.

Back up the database only. `sessions` can be left out.

## Days and time zones

A completion's `date` is a plain `YYYY-MM-DD` in the house's time zone at the time it was done. Changing a house's time
zone later does not rewrite old days.
