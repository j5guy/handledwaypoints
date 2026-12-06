---
title: Architecture
summary: Where the rules live, for developers.
space: administration
path: handled-architecture
parent: handled-waypoints-admin
published: true
sidebar_position: 3
---

# Architecture

Node 24, Express 5, EJS, Mongoose, Sass. The same shape as the other Waypoints apps: `app.js` builds the app (so tests
can run it against a throwaway database), `server.js` connects and listens.

## Where things are

| Path | Purpose |
|---|---|
| `services/schedule.js` | **The rules.** What is on for a day, who is on duty, turn rotation, one-off chores. Pure functions on plain objects. |
| `services/dates.js` | Calendar days as `YYYY-MM-DD` in a house's time zone; weeks start Monday. |
| `services/house.js` | Reads a house's data and hands plain objects to the rules; star totals by aggregation. |
| `routes/` | One file per page: `today`, `chores`, `people`, `stars`, `settings` (also the PIN), `auth`, `misc`. |
| `middleware/house.js` | Loads the signed-in house; `requireGrownUp` guards changes when a PIN is set. |
| `models/` | `household`, `person`, `chore`, `completion`, `prize`, `claim`. |
| `public/scss/` | `main.scss`, and `_people.scss` (person colors; `test/units.test.js` keeps it matching `config/colors.js`). |

## Rules worth knowing

- **No carry-over.** A repeating chore not done on its day is simply gone from that day. A "just once" chore stays
  until done.
- **Turns** count scheduled days since the chore was made, so nothing is stored and a weekly chore still rotates.
- **Counted once.** `completions` has a unique index on `(chore, slot, date)`; `slot` is the person's id, or `any` for
  an "anyone" chore. Writers treat a duplicate-key error as success.
- **Every query is scoped to the signed-in house**, and ids from another house return 404. `test/app.test.js` checks
  each route.
- **Colors are classes.** The CSP forbids inline styles, so a person's color is a `pc-<name>` class, not a style
  attribute.

## Tests

`npm test` runs `test/*.test.js` with Node's test runner. The app tests start `mongodb-memory-server` (the first run
downloads a MongoDB binary) and empty the database before every test.
