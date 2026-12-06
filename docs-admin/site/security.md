---
title: Security
summary: What protects the server, and what you should set.
space: administration
path: handled-security
parent: handled-waypoints-admin
published: true
sidebar_position: 7
---

# Security

- **Sign-in**: one password per house, stored hashed (bcrypt). People are profiles inside a house. The optional grown-up PIN guards changes and the admin pages.
- **Browser protection**: a strict Content Security Policy (no inline scripts), CSRF tokens on every form, and secure sessions. Behind HTTPS, set `PUBLIC_URL` to an `https://` address so cookies become `Secure`, and `TRUST_PROXY=1` if one proxy sits in front.
- **Secrets**: set a long random `SESSION_SECRET`. The SMTP and directory passwords are encrypted with a key derived from it, so changing it means entering them again.
- **Uploads**: logos and pictures are checked by type, size and first bytes. A person's picture is never SVG and is only shown to their own house.
- **Directory**: use `ldaps://` or StartTLS. The service account only needs to search.
- **Sign-ups**: close them (**Admin > Sign-up** or `SIGNUPS=closed`) once everyone has a house, or use directory sign-in with approval.
- **Log**: **Admin > Log** shows the last 100 changes made in the admin pages.
