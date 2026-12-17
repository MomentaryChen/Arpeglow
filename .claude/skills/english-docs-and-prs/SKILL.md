---
name: english-docs-and-prs
description: Write this repository's documentation and pull requests in English. Use whenever creating or editing a Markdown document in this repo (README.md, docs/, CHANGELOG.md, mobile/README.md, packages/*/README.md), and whenever writing a pull request title or description, a PR comment, or a commit message, even when the conversation with the user is in Chinese.
---

# Documentation and pull requests are written in English

The conversation with the user can be in any language (often 繁體中文). What lands in the
repository or on GitHub as documentation or a pull request is written in English.

## What must be in English

| Item | Where |
|------|-------|
| Documentation | `README.md`, `CHANGELOG.md`, `docs/**/*.md`, `mobile/README.md`, `packages/*/README.md`, and any new Markdown document |
| Pull requests | Title, description, review replies, and PR comments (`gh pr create`, `gh pr edit`, `gh pr comment`) |
| Commit messages | Subject and body (keep the existing Conventional Commits style: `feat(web): ...`, `fix(mic): ...`) |

## What stays as it is

- **`README.zh-TW.md`** is the Traditional Chinese translation of `README.md`. When `README.md`
  changes, update `README.zh-TW.md` to match; it stays in Chinese.
- **Product text** that users see in the app (button labels, hints, error messages in `web/` and
  `mobile/`) keeps its current language. This rule is about documents, not the UI.
- **Quoting UI text.** When an English document or PR refers to a Chinese UI label, quote it as it
  appears and add the meaning once, e.g. 「和弦」 (chords). The CHANGELOG already does this.
- **Code comments** are not covered by this rule; follow the language of the surrounding file.
- **Replies to the user** in the chat follow the user's language, not this rule.

## Writing the PR

- Title: Conventional Commits style, short, in English, e.g.
  `feat(mic): listen for whole chords in the guitar chords method`.
- Description sections, in English:
  - `## Summary`: what changed and why, a few bullets.
  - `## Changes`: grouped by area or file, with paths in backticks.
  - `## Testing`: commands run and their results (for example
    `pnpm --filter ./packages/midi-core test`: 182 passed); say plainly what was not tested.
  - `## Limitations` when something is known not to work yet.
- Base branch is `develop` unless the user says otherwise.

## Checklist before publishing

- [ ] Every changed `.md` file except `README.zh-TW.md` reads in English.
- [ ] If `README.md` changed, `README.zh-TW.md` carries the same change in Chinese.
- [ ] PR title, description and commit messages are in English.
- [ ] Chinese appears only where it quotes UI text, and is glossed once.
