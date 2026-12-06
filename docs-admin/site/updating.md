---
title: Updating
summary: Installing a new version and what happens on start.
space: administration
path: handled-updating
parent: handled-waypoints-admin
published: true
sidebar_position: 8
---

# Updating

1. Take a database backup (see [Data and backups](handled-data)).
2. Pull the new image or code and restart. With the Gitea runner, pushing to `master` does this.
3. On start, Handled runs its migrations by itself. They are safe to run again.

Release notes for each version are in the app at **What is new**, and in `RELEASE_NOTES` for developers.

## Upgrading from 0.1.0

On start the new version renames `stars` to `points` on chores and completions, copies `prizes` into `rewards`, renames claim `prizeName` to `rewardName` (old claims count as given), and makes sure an administrator exists. Nothing is needed by hand.

## Rolling back

Restore the database backup and start the older version. Newer data (requests, messages, pictures) is ignored by older versions.
