---
title: Data and backups
summary: What is stored, and how to back it up.
space: administration
path: handled-data
parent: handled-waypoints-admin
published: true
sidebar_position: 3
---

# Data and backups

Everything lives in **one MongoDB database** (`handledwaypoints` by default). The only other state is the session
secret (`/app/.secrets/session-secret` in Docker). Losing it signs everyone out, nothing more.

| Collection | Holds |
|---|---|
| `households` | The house: name, sign-in name, bcrypt password hash, time zone, optional PIN hash and lockout counters. |
| `people` | Names and colors. |
| `chores` | What, who, when, points. |
| `completions` | One row per chore, person and day done, with the chore name and points copied in. |
| `rewards`, `claims` | The reward list, and points spent (name and cost copied in; `status` is `new` until given). |
| `notifications`, `chorerequests` | Each person's inbox, and chore requests. |
| `directoryusers` | Who signs in with the directory, and which house they open. |
| `settings` | One document: site name, look, sign-up, and the email and directory settings (their passwords are encrypted). |
| `audits` | The Admin log. |
| `sessions` | Sign-ins (managed by `connect-mongo`). |

A point balance is not stored: it is the sum of `completions.points` minus the sum of `claims.cost`. Restoring a backup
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
