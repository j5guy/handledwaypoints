---
title: Email setup
summary: SMTP for password resets, reward claims and message emails.
space: administration
path: handled-email
parent: handled-waypoints-admin
published: true
sidebar_position: 6
---

# Email setup

Email is optional. Set it under **Admin > Email**: server, port, encryption, user, password and From address, then **Send a test**. The password is stored encrypted and never shown again.

Also set the site address under **Admin > Sign-up** (or `PUBLIC_URL`), because links in emails are built from it and never from the request.

With email working:

- The sign-in page offers **Forgot your password?**. The link works once, for an hour.
- Grown-ups who gave an email address are told when a reward is claimed or a chore is requested.
- Anyone can switch on **Also email me** on their profile to get their messages (chores changed, almost due, overdue) by email too.

Messages always appear in the app, with or without email. Reminders are checked every five minutes, and each is sent only once.
