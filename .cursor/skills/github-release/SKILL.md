---
name: github-release
description: >-
  Ship a release for ANY GitHub repo when the user gives a version. Bumps the
  project's version manifest(s), adds a Keep-a-Changelog English section to
  CHANGELOG.md from git history (or user bullets), commits, pushes the release
  branch, and pushes an annotated tag — then lets a tag-triggered workflow build
  the GitHub Release, or creates it directly with `gh release create`. Use when
  the user says release, ship, cut a version, tag vX.Y.Z, write a CHANGELOG for a
  version, or publish a GitHub release.
user-invocable: true
disable-model-invocation: true
---

# GitHub release (version bump + CHANGELOG + tag)

> **Project-agnostic.** Detect everything from the repo you're in. Resolve the root
> with `git rev-parse --show-toplevel`; never hardcode paths or a project type.

When the user names a **semver** (with or without leading `v`), run this end-to-end
unless they only asked for a draft CHANGELOG.

## Parse version

- Accept `1.2.3` or `v1.2.3`. Normalize to **`X.Y.Z`** for files and **`vX.Y.Z`** for the git tag (or match the repo's existing tag style — check `git tag --list | tail`).
- Hard rules: **never** change git config; **never** `git push --force` to a shared branch (`main`/`master`/`develop`); **never** skip hooks (`--no-verify`) unless the user asks.

## Preconditions

1. `git status` — if unrelated uncommitted work exists, stop and ask whether to stash, discard, or include it.
2. Confirm the release branch. Default to the repo's release branch (`main`/`master`, from `git symbolic-ref --short refs/remotes/origin/HEAD`). If on another branch, confirm merge strategy or switch first.
3. Confirm `gh` is authenticated if a GitHub Release will be created directly: `gh auth status`.
4. Read the current version (see **Version bumps** for where) and ensure the new version is **strictly greater** (semver). If equal or lower, stop and ask.

## 1. `CHANGELOG.md` (canonical; becomes the GitHub Release body)

Format: [Keep a Changelog](https://keepachangelog.com/), English, new block **at the top** (after any intro), **newest first**:

```markdown
## [X.Y.Z] - YYYY-MM-DD

Short one-line summary for humans.

### Added | Changed | Fixed | Deprecated | Removed | Security
- ...
```

- Date: today's date from the user environment unless they specify otherwise.
- Content source, in order:
  1. **Release bullets the user pasted** in chat → use those (map to Added/Changed/Fixed).
  2. Else derive from git since the last tag:
     ```bash
     git log $(git describe --tags --abbrev=0)..HEAD --pretty=format:'- %s'
     ```
     Group into sections, de-duplicate, drop noise (`chore`, typo-only commits) unless the user wants full detail.
  3. **No prior tag** → summarize `git log --oneline -50` or ask for a short bullet list.
- Optional bottom reference link: `[X.Y.Z]: https://github.com/<owner>/<repo>/releases/tag/vX.Y.Z` — resolve `<owner>/<repo>` from `git remote get-url origin`.
- Only add the new `## [X.Y.Z]` section; don't duplicate prior releases.
- If the repo has **no** `CHANGELOG.md`, ask whether to create one (some teams rely solely on the GitHub Release body — in that case skip the file and pass notes via `--notes-file`/`--notes`).

## 2. Version bumps (detect the manifest; keep all copies aligned)

Find and bump every file that carries the version. Common cases:

| Project type | File(s) | Field |
|--------------|---------|-------|
| Node | `package.json` (+ workspace pkgs, e.g. `packages/*/package.json`) | `"version"` |
| Python | `pyproject.toml` / `setup.cfg` / `__init__.py` | `version = ` / `__version__` |
| Rust | `Cargo.toml` | `version = ` |
| Go | usually tag-only (no manifest) | — |
| Java | `pom.xml` / `build.gradle(.kts)` | `<version>` / `version =` |
| .NET | `*.csproj` / `Directory.Build.props` | `<Version>` |
| Generic | `VERSION` file | whole file |

- `grep -rn` the **current** version string to catch every spot (monorepos often have several). Confirm with the user if multiple manifests disagree.
- Prefer the tool's own bumper when available and non-interactive (`npm version --no-git-tag-version X.Y.Z`, `cargo set-version`, `poetry version X.Y.Z`) — but **don't** let it create the tag/commit; this skill controls that.
- Don't hardcode the version anywhere code already reads it from the manifest/build metadata.

## 3. Sanity check (recommended; detect from the repo)

Run whatever the repo defines, then fix failures or stop and report:

- Node: `pnpm lint && pnpm build` / `npm test` (per `package.json` scripts)
- Python: `ruff check . && pytest`
- Rust: `cargo test`
- …skip cleanly if the repo defines none.

## 4. Commit

Single release-prep commit (unless the user prefers split commits):

```text
chore(release): vX.Y.Z
```

## 5. Push branch, then tag

Order matters — branch first, then tag:

```bash
git push origin <release-branch>
git tag -a vX.Y.Z -m "<Project> X.Y.Z"
git push origin vX.Y.Z
```

## 6. Create the GitHub Release

Check whether a tag-triggered workflow already builds the release:

```bash
grep -rlE 'tags:|push:.*tag' .github/workflows/ 2>/dev/null
```

- **If a `v*`-triggered workflow exists** → pushing the tag already kicked it off. Tell the user to watch **Actions**; the workflow typically creates the Release and attaches build artifacts. Don't also create the release manually (you'd race the workflow).
- **If no such workflow** → create the Release yourself from the CHANGELOG section:

  ```bash
  # extract just this version's section into notes
  gh release create vX.Y.Z --title "vX.Y.Z" --notes-file <(awk '/^## \[X.Y.Z\]/{f=1;next} /^## \[/{f=0} f' CHANGELOG.md)
  # attach build artifacts if any: gh release create vX.Y.Z ... dist/*
  ```

  Use `--notes` for a one-liner if there's no CHANGELOG, or `--draft` if the user wants to review before publishing.

## 7. After push

Tell the user to verify on **Actions** (if a workflow ran) and **Releases**. Confirm:

- Any release workflow succeeded.
- The Release exists with the expected tag, title, notes, and any build artifacts.
- Published package version matches `X.Y.Z` if the repo also publishes to a registry (npm/PyPI/crates.io) — and the corresponding token secret is set if that step failed.

## If the user only wants CHANGELOG text

Do **Parse version**, **CHANGELOG**, and **Version bumps** only — no commit/push/tag/release unless they explicitly ask to continue.
