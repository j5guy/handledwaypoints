---
title: Admin panel
summary: Name and look, sign-up, email, directory sign-in, houses and the log.
space: administration
path: handled-admin-panel
parent: handled-waypoints-admin
published: true
sidebar_position: 2
---

# Admin panel

The shield at the top opens **Admin**. It is there for houses marked as administrators: the first house made is one, and
a server that already had houses before 0.2.0 makes its oldest house one on first start. If that house has a grown-up
PIN, Admin asks for it. Every page is a list or a short form that works on a phone.

| Page | What it does |
|---|---|
| **Name and look** | The site name and tagline (header, page titles, emails, the home-screen app), the accent color, and light, dark or match the device. Each house can pick its own color and light/dark under Settings. |
| **Icons and logo** | Pick the icon for each tab and top-bar button from a set of 25, and upload a logo (PNG, JPEG, WebP or SVG, under 68 KB) used in the header, browser tab, sign-in page and home-screen app. |
| **Sign-up** | Let new houses be made or not, the time zone new houses start with, and the site address used in emailed links. `SIGNUPS=closed` and `PUBLIC_URL` in the environment win over these. |
| **Email** | SMTP server, port, encryption, user, password and From address, and a button to send a test. The password is stored encrypted and never shown. |
| **Directory sign-in** | LDAP, Active Directory or FreeIPA. Preset buttons fill in the search boxes; **Test connection** and **Try a sign-in** check it without changing anything. Pick a house under **New people join** and everyone who signs in joins it with their own profile; with none chosen each person gets a house of their own. A person's first sign-in joins them straight away, straight away, or after approval: turn on **New people need approval** and optionally name a group whose members skip it. Waiting people appear at the top of **Houses** with Approve and Decline, and administrators with an email are told. Members of the administrators group become administrators (the last administrator is never demoted). A house with its own password is never taken over by a matching directory name. |
| **Directory users** | Everyone who has signed in with the directory: who is waiting for approval (Approve / Decline), which house each opens, and when they last signed in. Move someone to another house, or remove them. |
| **Houses** | Make or remove an administrator, set a new password, or remove a house and everything in it. The last administrator and your own house cannot be removed. |
| **Reports** | How much is getting done: chores done, points earned and spent for every house over the last 7, 30, 90 days or a year. Open a house for each person's done count, how much of their list got done, and a per-day chart. **Download as a spreadsheet** gives a CSV of every completion. |
| **Log** | The last 100 changes made here. |

## Email features

Email is optional. With it set up (and a site address known), the sign-in page offers **Forgot your password?**, houses
can add an email address in Settings, and grown-ups who gave one are emailed when a reward is claimed. The reset link
is built from the site address, never from the request, and works once for an hour.

## Upgrading from 0.1.0

Start the new version. On start it renames `stars` to `points` on chores and completions, copies `prizes` into
`rewards`, renames claim `prizeName` to `rewardName` (old claims count as given), and makes sure an administrator
exists. It is safe to run again. Take a database backup first if you like; there is nothing to do by hand.
