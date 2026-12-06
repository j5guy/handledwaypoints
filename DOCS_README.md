# Docs Readme

The documentation for Handled Waypoints is plain Markdown in this repository, published to the docs site by the Gitea workflows (`.gitea/workflows/docs.yml` on `master`, `docs-test.yml` on `test`). The files here are the source of truth: edits made in the docs app are replaced by the next push.

| What | Where |
|---|---|
| User pages | `docs/site/` (space `handled-waypoints`) |
| Administrator and developer pages | `docs-admin/site/` (space `administration`) |

Each file starts with front matter (`title`, `summary`, `order` for user pages; `space`, `path`, `parent`, `published`, `sidebar_position` for admin pages). See the Answered Waypoints `DOCS_README.md` for the full list. A test (`test/docs.test.js`) checks that every page has it.

## Before the first sync

In the docs site, create the `handled-waypoints` space (the `administration` space already exists). In this repository's Settings > Actions:

| Name | Kind | Used by |
|---|---|---|
| `DOCS_URL` | variable | `docs.yml` |
| `DOCS_TOKEN`, `ADMIN_DOCS_TOKEN` | secrets | `docs.yml` (tokens allowed to write `handled-waypoints` and `administration`) |
| `DOCS_TEST_URL` | variable | `docs-test.yml` |
| `DOCS_TEST_TOKEN`, `ADMIN_DOCS_TEST_TOKEN` | secrets | `docs-test.yml` (tokens made on the test docs site) |
