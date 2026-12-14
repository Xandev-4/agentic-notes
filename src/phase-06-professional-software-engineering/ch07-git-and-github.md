# Chapter 7: Git and GitHub

> **Navigation:** [← Chapter 6: Code Quality](./ch06-code-quality.md) | [Phase 6 Home](./README.md) | [Chapter 8: Design Patterns in Python →](./ch08-design-patterns-in-python.md)

---

## 1. Introduction

Imagine writing a 3,000-line Python backend without ever hitting Undo—or emailing `final_v2_REAL_final.zip` back and forth with three teammates while everyone edits the same files. One accidental delete or conflicting edit, and hours of work vanish.

**Git** and **GitHub** solve this completely. Git is the time-traveling **save-point system** on your machine that tracks every change to your code, lets you experiment safely on parallel timelines, and pinpoints the exact change that introduced a bug. GitHub is the **shared cloud headquarters** where teams review each other's work, run automated tests on every change, and ship releases to users.

By the end of this chapter, you will know how to:
- Explain **version control**, **repositories**, **commits**, and **branches** using clear mental models.
- Combine work safely with **merging**, **rebasing**, **pull requests (PRs)**, and **conflict resolution**.
- Keep secrets, virtual environments, and bytecode out of Git using a Python **`.gitignore`**.
- Choose between **trunk-based development** and **Git Flow** in real teams.
- Automate testing and releases with **GitHub Actions** (including **Python version matrices**, **dependency caching**, and **automated releases**).
- Hunt down regression bugs with **`git bisect`** and prove commit authorship with **signed commits**.

---

## 2. Prerequisites

Before starting this chapter, make sure you are comfortable with:
- **Basic terminal navigation** (`cd`, `ls`, `mkdir`).
- **Python project structure and `pyproject.toml`** (Phase 6 Chapters 1–2).
- **Running `pytest` and `ruff` locally** (Phase 6 Chapters 5–6).

---

## 3. Simple Point-by-Point Explanations

### 3.1 Version Control and Repositories (The "Time Machine" Analogy)

**Version control** is a system that records snapshots of your files over time so you can inspect history, compare changes, and roll back mistakes.

A **repository (repo)** is simply your project folder *plus* a hidden `.git/` directory inside it that stores the entire history of every saved snapshot:
- **Local repository:** Lives on your laptop. You can commit, branch, and inspect history completely offline.
- **Remote repository:** Lives on a server like **GitHub**, **GitLab**, or **Bitbucket** (usually named `origin`). Teams push their local snapshots to the remote and pull teammates' snapshots from it.

```bash
# Start a brand-new local repository
git init

# Or download an existing remote repository
git clone https://github.com/example/my-python-api.git
```

---

### 3.2 Commits (The "Video Game Save Point" Analogy)

A **commit** is like a **video game save point** before a boss fight. If something goes wrong later, you can reload that exact save point—or inspect what changed between Save Point A and Save Point B.

Creating a commit happens in **two deliberate steps** via the **staging area (index)**:
1. **Stage (`git add`):** Place the specific changes you want in the next save point onto a "packing table."
2. **Commit (`git commit`):** Seal the box on the packing table with a unique ID (a SHA-1 hash like `a3f9c12`), your name, a timestamp, and a descriptive message.

```bash
git status                  # See modified, staged, and untracked files
git add src/orders.py       # Stage one file (or `git add .` for all)
git commit -m "feat(orders): validate negative quantities"
```

---

### 3.3 Branches (The "Parallel Timeline" Analogy)

A **branch** is a **parallel timeline** split off from your main story. You can try a risky refactor, build a new API endpoint, or fix a bug on your branch without breaking the stable `main` timeline for your teammates.

Under the hood, a branch in Git isn't a full copy of your folder—it's just a tiny **movable sticky note (pointer)** pointing to a specific commit. Creating a branch takes milliseconds.

```bash
git switch -c feat/add-payments   # Create and switch to a new branch
git switch main                   # Jump back to main
git branch -d feat/add-payments   # Delete a branch after merging
```

```mermaid
flowchart LR
    C1["c1: init (main)"] --> C2["c2: add healthcheck (main)"]
    C2 --> C5["c5: fix typo in README (main)"]
    C2 --> C3["c3: add stripe client (feat/payments)"]
    C3 --> C4["c4: add webhook test (feat/payments)"]
    C5 --> C6["c6: merge payments (main)"]
    C4 --> C6
```

---

### 3.4 Merging vs. Rebasing

Once your feature branch is ready, you need to combine it with `main`. Git gives you two main strategies:

1. **Merging (`git merge`):** Ties the two timelines together with a **new merge commit** that has two parents.
   - **Pros:** Preserves the exact historical truth of when branches diverged and joined. Safe on shared branches.
   - **Cons:** History can look like a tangled subway map on busy teams.

2. **Rebasing (`git rebase`):** Picks up your feature commits and **replays them one by one** on top of the latest `main` commit—as if you had started your branch today.
   - **Pros:** Produces a clean, straight-line history.
   - **Cons:** Rewrites commit hashes!

> **Deep Dive (Optional / Skim for Now): The Golden Rule of Rebasing**
>
> **Never rebase commits that you have already pushed to a shared branch** (like `main` or a branch teammates are pulling from). Because rebasing creates brand-new commit IDs for your replayed commits, your teammates' local history will diverge from the remote, causing duplicate commits and painful conflicts. Rebase *your own* unpushed or personal feature branch onto `main` before opening or updating a PR—that's completely safe (and if you already pushed your personal PR branch, use `git push --force-with-lease`, never raw `--force`).

```mermaid
flowchart LR
    subgraph Merge["Merge (Preserves Branching)"]
        M1["c1 (main)"] --> M2["c2 (main)"]
        M1 --> M3["f1 (feat)"]
        M3 --> M4["f2 (feat)"]
        M2 --> M5["Merge Commit"]
        M4 --> M5
    end

    subgraph Rebase["Rebase (Linear History)"]
        R1["c1 (main)"] --> R2["c2 (main)"]
        R2 --> R3["f1' (replayed)"]
        R3 --> R4["f2' (replayed)"]
    end
```

---

### 3.5 Pull Requests (PRs) and Conflict Resolution

A **Pull Request (PR)** (called a Merge Request on GitLab) is a **formal proposal on GitHub** asking to merge your branch into `main`. It gives teammates a place to:
- Read your diff line by line and leave review comments.
- Watch automated **CI checks** (`pytest`, `ruff`, `mypy`) pass or fail before merging.
- Choose a merge strategy on GitHub (**Create a merge commit**, **Squash and merge**, or **Rebase and merge**).

**Conflict Resolution:**
A **merge conflict** happens when two branches edited the **exact same lines** of the same file differently (or one deleted a file the other modified). Git refuses to guess and pauses, marking the file with conflict markers:

```text
<<<<<<< HEAD
TIMEOUT_SECONDS = 30
=======
TIMEOUT_SECONDS = 60
>>>>>>> feat/increase-timeout
```

*(Here, `HEAD` is a pointer to your currently checked-out commit.)*

To resolve a conflict:
1. Open the file and decide what the final code should be (keep one side, or combine both).
2. **Delete** the `<<<<<<<`, `=======`, and `>>>>>>>` marker lines completely.
3. Run your tests to verify the merged code actually works.
4. Stage the fixed file (`git add <file>`) and finish (`git commit` for merge, or `git rebase --continue` for rebase).

---

### 3.6 `.gitignore` for Python

Never commit generated artifacts, virtual environments, IDE settings, or secrets to Git. A **`.gitignore`** file tells Git which paths to ignore completely.

Every Python project should ignore at least:

```gitignore
# Bytecode and caches
__pycache__/
*.py[cod]
*.egg-info/
.pytest_cache/
.ruff_cache/
.mypy_cache/

# Virtual environments
.venv/
venv/

# Build outputs & coverage
dist/
build/
.coverage
htmlcov/

# Secrets & local config (NEVER commit!)
.env
.env.local
*.pem
*.key

# OS & editor noise
.DS_Store
.vscode/
.idea/
```

> **Warning:** `.gitignore` only ignores *untracked* files. If you accidentally committed `.env` earlier, adding `.env` to `.gitignore` won't remove it from Git—you must run `git rm --cached .env` and rotate any leaked secrets immediately.

---

### 3.7 Professional Git Workflows: Trunk-Based vs. Git Flow

Teams organize branching using one of two main models:

| Feature | Trunk-Based Development | Git Flow |
| :--- | :--- | :--- |
| **Core idea** | Everyone merges small, short-lived branches (hours to 1–2 days) directly into `main` ("the trunk"). | Long-lived `main` (production) and `develop` (integration) branches, plus `feature/`, `release/`, and `hotfix/` branches. |
| **Best for** | Web backends, SaaS, CI/CD teams shipping daily or multiple times a day. | Versioned desktop/mobile apps or enterprise software with scheduled release trains and multiple supported versions. |
| **Release mechanism** | Feature flags + tags on `main` (e.g., `v1.4.0`). | Merging `release/1.4` into `main` and `develop`. |
| **Merge pain** | Very low—branches stay tiny. | Higher—long-lived branches accumulate conflicts. |

Modern Python backend teams overwhelmingly prefer **trunk-based development** paired with **GitHub Flow** (create branch from `main` -> open PR -> pass CI + review -> merge to `main` -> deploy).

---

### 3.8 GitHub Actions Introduction (CI, Matrix, and Caching)

**Continuous Integration (CI)** means automatically running your linter, type checker, and test suite on a clean cloud machine every time someone pushes or opens a PR. **GitHub Actions** runs workflows defined in `.github/workflows/*.yml`.

Two essential features for Python CI:
1. **Matrix (`strategy.matrix`):** Runs your test suite in parallel across multiple Python versions (e.g., `3.12` and `3.13`) or operating systems so you catch version-specific bugs early.
2. **Dependency caching:** Downloading and installing packages from PyPI on every single commit wastes minutes. Caching (`actions/cache` or `setup-python`'s `cache` / `astral-sh/setup-uv`'s `enable-cache`) reuses downloaded packages across runs when your lockfile hasn't changed.

```mermaid
flowchart TD
    A["Push / Pull Request to main"] --> B["GitHub Actions Triggered"]
    B --> C["Lint & Type Check (ruff, mypy)"]
    B --> D["Matrix Job: Python 3.12 (Cached Deps -> pytest)"]
    B --> E["Matrix Job: Python 3.13 (Cached Deps -> pytest)"]
    C --> F{"All Checks Green?"}
    D --> F
    E --> F
    F -- Yes --> G["Ready to Merge PR"]
    F -- No --> H["Block Merge & Notify Author"]
```

---

### 3.9 Automated Releases

Instead of manually running `uv build`, uploading wheels, and writing release notes by hand, you can trigger **automated releases** whenever you push a **version tag** (like `v1.2.0`):
1. Bump the version in `pyproject.toml` and commit.
2. Create an annotated tag: `git tag -a v1.2.0 -m "Release 1.2.0"` and `git push origin v1.2.0`.
3. A GitHub Actions release workflow triggers on `tags: ["v*"]`, builds the wheel/sdist, creates a GitHub Release with auto-generated release notes, and optionally publishes to PyPI using **Trusted Publishing (OIDC)**—no long-lived API tokens required.

---

### 3.10 `git bisect` and Signed Commits

> **Deep Dive (Optional / Skim for Now): Hunting Regressions & Verifying Authorship**
>
> **`git bisect` (Binary Search for Bugs):**
> Suppose your tests pass on commit `v1.0` (100 commits ago), but fail today on `HEAD`, and you have no idea which of those 100 commits broke things. Instead of checking all 100 commits one by one, **`git bisect`** performs a **binary search**—finding the exact offending commit in at most **7 steps** ($\log_2 100 \approx 7$)!
>
> ```bash
> git bisect start
> git bisect bad                 # Current commit is broken
> git bisect good v1.0           # Known good commit
> # Git checks out the midpoint commit. Run your test!
> pytest tests/test_orders.py
> # Tell Git if this midpoint passed or failed:
> git bisect good   # (or `git bisect bad`)
> # Repeat until Git prints: "<hash> is the first bad commit"
> git bisect reset               # Return to your original branch
> ```
>
> Even better, you can automate the entire search in one command:
> ```bash
> git bisect start HEAD v1.0
> git bisect run pytest tests/test_orders.py
> ```
>
> **Signed Commits (GPG or SSH):**
> By default, anyone can set `git config user.name "Linus Torvalds"` and forge a commit's author metadata. **Signing commits** attaches a cryptographic signature (using your **SSH key** or **GPG key**) that proves *you* actually created the commit. GitHub displays a green **Verified** badge next to signed commits, and many organizations require signed commits on protected branches:
> ```bash
> # Modern, simple setup using your existing SSH key:
> git config --global gpg.format ssh
> git config --global user.signingkey ~/.ssh/id_ed25519.pub
> git config --global commit.gpgsign true
> ```

---

## 4. How It Works Under the Hood

Git is fundamentally a **content-addressable filesystem** stored in `.git/objects/`:
- **Blob:** Stores the compressed contents of a single file (no filename, just content).
- **Tree:** Like a directory—maps filenames and permissions to blobs and sub-trees.
- **Commit:** Points to one root **tree** snapshot, zero or more **parent commit** hashes, the author/committer, and the commit message.

Because every commit points to its parent(s), Git history forms a **Directed Acyclic Graph (DAG)**. Branches (`refs/heads/main`) and tags (`refs/tags/v1.0.0`) are just tiny text files inside `.git/refs/` containing a 40-character commit hash. That's why creating a branch, switching branches, and running `git bisect` are nearly instantaneous—Git only updates a 40-byte pointer and swaps changed files in your working directory.

---

## 5. Step-by-Step Code Examples

### Example 1: Complete GitHub Actions CI Workflow (`.github/workflows/ci.yml`)

Here is a production-ready CI workflow using `uv`, dependency caching, Ruff linting, and a Python version matrix:

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v5
        with:
          enable-cache: true
      - run: uv sync --frozen
      - run: uv run ruff check .
      - run: uv run ruff format --check .

  test:
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        python-version: ["3.12", "3.13"]
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v5
        with:
          python-version: ${{ matrix.python-version }}
          enable-cache: true
      - run: uv sync --frozen
      - run: uv run pytest --cov=src --cov-report=term-missing
```

### Example 2: Automated Release Workflow (`.github/workflows/release.yml`)

Triggered when a `v*` tag is pushed, this workflow builds the package and creates a GitHub Release:

```yaml
name: Release

on:
  push:
    tags:
      - "v*"

permissions:
  contents: write

jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v5
      - run: uv build
      - uses: softprops/action-gh-release@v2
        with:
          files: dist/*
          generate_release_notes: true
```

---

## 6. Common Beginner Mistakes

1. **Committing `.env`, API keys, or `.venv/`:** Once pushed to GitHub, secrets live in Git history forever even if you delete the file in a later commit. Always create `.gitignore` *before* your first `git add .`, and rotate any leaked key immediately.
2. **Working directly on `main`:** Pushing unreviewed experiments straight to `main` breaks teammates and bypasses CI. Always branch off `main` and open a PR.
3. **Force-pushing (`git push --force`) on shared branches:** Raw `--force` blindly overwrites teammates' commits. Use `--force-with-lease` on *personal* PR branches after a rebase, and never force-push to `main`.
4. **Giant "dump truck" commits:** Committing 40 unrelated files with `git commit -m "wip"` makes code review and `git bisect` painful. Make small, focused commits that pass tests.
5. **Leaving conflict markers in code:** Forgetting to delete `<<<<<<<` / `=======` / `>>>>>>>` causes immediate Python `SyntaxError`s. Always run `ruff` and `pytest` after resolving a conflict.

---

## 7. Real-World Usage

In a professional Python team:
- **`main` is protected:** Direct pushes are blocked on GitHub. Merging requires at least 1 approving code review and all GitHub Actions checks (Ruff, mypy, `pytest` matrix) to pass.
- **Squash and merge:** Many teams squash a PR's messy `"fix typo"`, `"oops"` commits into one clean commit on `main` with a Conventional Commit title.
- **Dependabot / Renovate:** Automatically opens PRs to bump dependencies; CI verifies nothing breaks before you click Merge.
- **Automated releases:** Pushing `v1.4.2` builds wheels, attaches release notes, and publishes to PyPI or builds a Docker image automatically.

---

## 8. Quick Cheat Sheet

| Task | Command |
| :--- | :--- |
| Check working tree status | `git status` |
| Stage changes & commit | `git add <file>` then `git commit -m "msg"` |
| Create & switch branch | `git switch -c feat/my-feature` |
| Update branch with latest `main` (merge) | `git merge main` |
| Replay personal branch onto `main` | `git rebase main` |
| Safe force-push after rebase | `git push --force-with-lease` |
| Inspect visual commit graph | `git log --oneline --graph --decorate -n 15` |
| Find regression commit automatically | `git bisect start HEAD v1.0` then `git bisect run pytest` |
| Create annotated release tag | `git tag -a v1.2.0 -m "Release 1.2.0"` |

---

## 9. Practice Exercises

1. **Branch, Conflict, and Resolve:** Create a repo with a `config.py` file. Create two branches (`feat/a` and `feat/b`), edit the same line differently on each, merge `feat/a` into `main`, then merge `feat/b` into `main` and resolve the conflict cleanly.
2. **Python `.gitignore` Audit:** Initialize a dummy Python project with a `.venv/`, `.env`, and `__pycache__/`, add a proper `.gitignore`, and verify with `git status` that none of those appear as untracked files.
3. **Automated `git bisect`:** Create a small Python function and a `pytest` test. Make 8 commits—one in the middle intentionally breaks the function—and use `git bisect run pytest` to let Git automatically identify the exact bad commit.

---

## 10. Mastery Checkpoint

Before moving on to Chapter 8, make sure you can answer **yes** to every item:

- [ ] Can I explain what a **repository**, **commit**, and **branch** are, and how the **staging area** works?
- [ ] Do I understand the difference between **`git merge`** and **`git rebase`**, and why we never rebase shared branches?
- [ ] Can I open a **Pull Request** and resolve a **merge conflict** without leaving conflict markers behind?
- [ ] Does every Python project I start have a **`.gitignore`** that excludes `.venv/`, `__pycache__/`, and `.env`?
- [ ] Can I compare **trunk-based development** vs. **Git Flow**, and explain why backend teams favor trunk-based?
- [ ] Can I read and write a **GitHub Actions** workflow with a **Python version matrix**, **dependency caching**, and **tag-triggered automated releases**?
- [ ] Do I know how **`git bisect`** finds regressions in $O(\log N)$ steps and why **signed commits** prove authorship?

---

> **Next:** [Chapter 8: Design Patterns in Python →](./ch08-design-patterns-in-python.md)
