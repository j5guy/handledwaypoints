# Handled Waypoints

> Chores for the whole house. See what is on today, tap when it is done, earn points.

Handled is a self-hosted chore tracker for a family or a shared house. It is built around one rule: **if a page
takes more than a couple of words to explain, it is too complicated.**

| Page | In a couple of words |
|---|---|
| **Today** | Everyone's chores. Tap one when it's done. |
| **Chores** | What needs doing, who does it, and when. |
| **Points** | Earn points, claim rewards. |
| **People** | Who lives here. |

## How it works

- **One sign-in for the whole house.** People are just a name and a color, so kids never need a password. Sign in
  once on each phone or tablet and it stays signed in for a year.
- **Today is the home screen.** Each person gets a card with their chores for the day and a small route of dots
  that fills in as they go, ending at the red destination dot (the suite's mark). Tap a chore to check it off; tap
  again to take it back. Nothing carries over to tomorrow.
- **Chores say what, who and when.**
  - *Who*: nobody picked means whoever gets to it first; several people means each of them, or take turns.
  - *When*: repeats on the days you pick, or just once (it stays on the list until someone does it).
  - *Points*: 1, 2, 3, 5 or 10 for each time it is done.
- **Points buy rewards.** Make a reward list ("Pick the movie", 10 points). Tap your face to claim one; the grown-ups are told (on the Points tab and by email) and mark it given.
- **Grown-up PIN (optional).** Set one in Settings and adding or changing chores, people and rewards asks for it first. Looking and checking chores off never does. Five wrong guesses lock the PIN for five
  minutes, across every device in the house.
- **Wall tablet friendly.** Today and Points quietly refresh every 30 seconds, so a chore ticked on a phone shows up
  on the kitchen tablet.

## Try it

```powershell
cd handled
npm install
npm run dev
```

Opens on <http://localhost:5640> with a pretend house: sign in as `demo` / `demo-password-1`. It uses a throwaway
in-memory MongoDB, so nothing is kept (the first run downloads a MongoDB binary).

## Run it

Handled needs Node 24 and MongoDB, the same as the other Waypoints apps.

```powershell
docker compose -f docker-compose.yml -f docker-compose.mongo.yml up -d --build
```

Copy `.env.example` to `.env` first and set `mongoHost=mongo` for the bundled database. The image makes its own
session secret on first boot. Put a TLS reverse proxy in front for HTTPS and set `WEB_PROTOCOL=https`.
See `docs-admin/site/deployment.md` for everything else.

Without Docker: `npm ci`, `npm run build-css`, set `sessionSecret` and your MongoDB settings in `.env`, `npm start`.

## Developing

```powershell
npm test       # pure rules + the whole app against an in-memory MongoDB
npm run lint
```

- `services/schedule.js` is the heart: what is on for a given day, turn rotation, one-off chores. Pure functions, no
  database, so they are cheap to test.
- `services/dates.js` keeps every day as a plain `YYYY-MM-DD` in the house's own time zone.
- A chore is counted once per chore, person and day by a unique index, so a double tap or two phones at once cannot
  double-count it.
- Pages work without JavaScript; `public/js/app.js` only makes taps smoother and keeps the chore form tidy.

## Not in 0.1

Reminders and notifications, photos as proof, allowance in money, monthly or every-other-week schedules, reordering
people, per-person sign-in, and an admin area for running many houses. See `RELEASE_NOTES`.

See [RELEASE_NOTES](RELEASE_NOTES) for version history.
