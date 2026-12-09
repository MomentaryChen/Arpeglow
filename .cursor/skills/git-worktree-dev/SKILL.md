---
name: git-worktree-dev
description: >-
  Create and manage git worktrees in ANY repository so feature work runs on a new
  branch in a separate folder without disturbing the user's main checkout. Covers
  branch naming, worktree add/list/remove, dependency install, push + PR handoff,
  post-release integration-branch sync (develop ← main), and safe cleanup. Use when
  the user asks for a worktree, isolated branch development, side-by-side branches,
  sync develop after release, or 用 worktree 開新分支開發.
user-invocable: true
---

# Git worktree development (any repo)

Use **git worktree** so the user keeps their current checkout while implementing a
feature in a **new branch + separate folder**. This skill is project-agnostic: it
derives every path, branch, and tool from the repo you are in — nothing is hardcoded.

## Resolve repo facts first (don't assume)

Run these from inside the target repo and reuse the values throughout:

```bash
ROOT=$(git rev-parse --show-toplevel)      # main checkout
REPO=$(basename "$ROOT")                    # repo name, used in the worktree folder name
PARENT=$(dirname "$ROOT")                    # where the worktree root lives
WT_ROOT="$PARENT/worktree"                   # all worktrees for this repo go here
```

PowerShell (Windows):

```powershell
$ROOT   = git rev-parse --show-toplevel
$REPO   = Split-Path $ROOT -Leaf
$PARENT = Split-Path $ROOT -Parent
$WT_ROOT = Join-Path $PARENT "worktree"
```

**Worktree path convention:** `"$WT_ROOT/<REPO>--<slug>"`
(e.g. `.../worktree/myapp--feat-search`). The `<REPO>--` prefix avoids collisions
when several repos share the same `worktree` parent folder.

**Slug rule:** take the branch name, replace `/` and `\` with `-`, drop characters
unsafe in paths. `feat/terminal-search` → `feat-terminal-search`.

## Determine the base branch (don't hardcode)

Pick the integration branch the repo actually uses:

```bash
# Prefer develop if it exists, else fall back to the remote default (main/master).
if git show-ref --verify --quiet refs/heads/develop; then
  BASE=develop
else
  BASE=$(git symbolic-ref --short refs/remotes/origin/HEAD 2>/dev/null | sed 's@^origin/@@')
  BASE=${BASE:-main}
fi
```

Confirm the chosen base with the user once if it's ambiguous. Use `main`/`master`
directly only for hotfixes or when the repo has no `develop`.

## Safety (always)

- **Never** change git config.
- **Never** `git push --force` to a shared branch (`main`, `master`, `develop`) unless the user explicitly asks.
- **Never** skip hooks (`--no-verify`) unless the user asks.
- Before `worktree add`, confirm the target path does **not** exist and is not already in `git worktree list`.
- Run destructive commands (`worktree remove`, `branch -D`) only after the user confirms or the task is clearly finished. On uncommitted work, stop and ask — do not `--force` to discard without approval.

## When to use a worktree

- Start a feature without stashing or switching away from the current branch.
- Run two branches side by side (integration branch in the main folder, feature in another).
- Avoid `node_modules` / build churn from repeated `git checkout`.

Stay in the existing checkout only if the user explicitly wants a plain `git switch -c` in the same folder.

## Workflow

```
Worktree task:
- [ ] 1. Confirm branch name + base branch
- [ ] 2. Compute worktree path (<REPO>--<slug>)
- [ ] 3. git fetch + worktree add -b
- [ ] 4. Install deps in the worktree (detect package manager)
- [ ] 5. Implement / test in the worktree path only
- [ ] 6. Commit, push branch, PR (if requested)
- [ ] 7. Remove worktree when done (optional)
- [ ] 8. After release on main: sync integration branch back to main (see below)
```

### Step 1 — Branch name

- Prefer `feat/<topic>`, `fix/<topic>`, `chore/<topic>` — or match the repo's existing convention (`git branch -a` to check).
- If the user only describes the task, propose a name and confirm once.

### Step 2 — Worktree path

Ensure the worktree root exists, then build the path:

```bash
mkdir -p "$WT_ROOT"
WT="$WT_ROOT/${REPO}--feat-terminal-search"
```

```powershell
New-Item -ItemType Directory -Force -Path $WT_ROOT | Out-Null
$WT = Join-Path $WT_ROOT "$REPO--feat-terminal-search"
```

Override only if the user names a different base path.

### Step 3 — Create the worktree

From the **main** repo root:

```bash
git fetch origin
git worktree list           # verify branch/path not already used

# New branch from base:
git worktree add -b feat/terminal-search "$WT" "$BASE"
```

If the branch already exists locally:

```bash
git worktree add "$WT" feat/terminal-search
```

If it exists only on the remote:

```bash
git fetch origin feat/terminal-search:feat/terminal-search
git worktree add "$WT" feat/terminal-search
```

Then tell the user explicitly: **worktree path, branch name, base branch.**
All edits, commands, and tests for this task run with cwd = the **worktree path**.

### Step 4 — Bootstrap the worktree

Detect the package manager from lockfiles and install only if it's that kind of project:

| Lockfile | Install |
|----------|---------|
| `pnpm-lock.yaml` | `pnpm install` |
| `yarn.lock` | `yarn install` |
| `package-lock.json` | `npm install` |
| `bun.lockb` | `bun install` |
| `requirements.txt` / `pyproject.toml` | `pip install -r ...` / `uv sync` / `poetry install` |
| `go.mod` | `go mod download` |
| none | skip — not a dependency-managed project |

Worktrees do **not** share `node_modules`/build output, so a fresh install per worktree is expected. Run build/lint before the first PR if the repo defines them.

### Step 5 — Develop

- Commit on the worktree branch only; keep the main checkout clean.
- To pull in upstream changes mid-work:

```bash
git fetch origin
git merge origin/$BASE      # or: git rebase origin/$BASE (only if the user prefers rebase)
```

Resolve conflicts inside the worktree directory, then commit.

### Step 6 — Push and PR

```bash
git push -u origin HEAD
gh pr create --base "$BASE" --title "..." --body "..."   # when the user asks
```

Before `gh pr create`, run `git status`, `git diff`, and `git log` per the repo's PR rules.

### Step 7 — Cleanup (after merge or abandon)

```bash
cd "$ROOT"
git worktree remove "$WT"
```

If Git refuses due to uncommitted changes, **stop and ask** — only `--force` to discard
if the user explicitly approves. If the folder lingers but is unregistered, run
`git worktree prune`. Optional branch cleanup after merge:

```bash
git branch -d feat/terminal-search
git fetch origin --prune
```

### Step 8 — Sync integration branch after release (develop ← main)

Repos that use **feature → develop → main (release)** must bring **`develop` back to
`main`** after every release (or hotfix on `main`). If you skip this, `develop` drifts
behind and the next release merge reintroduces stale UI, wrong version numbers, and
painful conflicts — even when feature PRs already merged cleanly into `develop`.

**When to run:** right after `chore(release): vX.Y.Z` lands on `main`, after a hotfix
merged to `main`, or when the user asks to sync / 更新 develop.

**Check divergence first** (from any checkout):

```bash
git fetch origin
git log --oneline origin/develop..origin/main   # on main, missing from develop
git log --oneline origin/main..origin/develop   # on develop, missing from main
```

Interpretation:

| `main..develop` | `develop..main` | Meaning | Action |
|-----------------|-----------------|---------|--------|
| empty | non-empty | develop is behind (typical post-release) | fast-forward sync (A) |
| non-empty | non-empty | true divergence | merge sync (B); resolve conflicts |
| non-empty | empty | develop ahead of main (unreleased work) | **stop** — do not sync; release or reconcile first |
| empty | empty | already aligned | nothing to do |

#### A — Fast-forward sync (preferred when develop is an ancestor of main)

No checkout required; safe, no force:

```bash
git fetch origin
git push origin origin/main:develop
```

PowerShell equivalent:

```powershell
git fetch origin
git push origin origin/main:develop
```

If the push is rejected (non-fast-forward), fall through to **B**.

#### B — Merge sync (when develop has unique commits or fast-forward fails)

Use a **worktree** so the user's main checkout stays untouched:

```bash
git fetch origin
mkdir -p "$WT_ROOT"
SYNC_WT="$WT_ROOT/${REPO}--sync-develop"

git worktree list    # ensure SYNC_WT and develop are not already checked out elsewhere

# Attach existing develop, or create local develop tracking origin/develop:
git worktree add "$SYNC_WT" develop 2>/dev/null || \
  git worktree add -b develop "$SYNC_WT" origin/develop

cd "$SYNC_WT"
git merge origin/main
# resolve conflicts if any — prefer main for release/version/UI that shipped
git push origin develop

cd "$ROOT"
git worktree remove "$SYNC_WT"
```

PowerShell: same flow; `New-Item -ItemType Directory -Force -Path $WT_ROOT` for the root.

#### After sync

- Confirm: `git log --oneline -1 origin/develop` matches `origin/main` (or develop = merge of main + any intentional develop-only commits).
- Tell the user develop is aligned so the next feature worktree branches from current integration state.
- Optional: delete stale local `develop` ref if it predates sync — `git fetch origin develop:develop`.

**Never** `git push --force` to `develop` unless the user explicitly asks and understands what will be overwritten.

## Quick reference

| Action | Command |
|--------|---------|
| List worktrees | `git worktree list` |
| Add new branch + dir | `git worktree add -b <branch> <path> <base>` |
| Add existing branch | `git worktree add <path> <branch>` |
| Remove worktree | `git worktree remove <path>` |
| Prune stale metadata | `git worktree prune` |
| Sync develop ← main (FF) | `git push origin origin/main:develop` |
| Check develop drift | `git log origin/develop..origin/main` |

## Failure handling

| Problem | Action |
|---------|--------|
| Path already exists | Pick a new slug or ask the user to remove/rename the folder |
| Branch already checked out | `git worktree list` — one branch cannot be checked out in two places |
| Dependency install fails | Fix in the worktree; rebuild native modules if the repo documents that |
| User editing in the wrong folder | Remind them of the worktree path; `git branch --show-current` in each dir |
| `worktree remove` says "Directory not empty" (Windows) | git often still removed the admin record + tracked files; run `git worktree prune`, then delete leftover `node_modules`/build dirs manually |
| `push origin/main:develop` rejected | develop has commits not in main — use merge sync (Step 8 B) in a worktree |
| develop ahead of main after release | stop; main may not have merged develop yet — finish release merge first |

## Additional resources

- Conventions, multi-worktree notes, develop/main release flow, native-module troubleshooting, hotfix flow: [reference.md](reference.md)
