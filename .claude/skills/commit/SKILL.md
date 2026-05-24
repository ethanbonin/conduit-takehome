---
name: commit
description: Write and execute conventional commit messages for staged git changes. Use this skill whenever the user asks to commit, write a commit message, or says /commit. Also trigger when the user says "commit this", "commit my changes", "save my work", or similar phrasing about creating a git commit.
---

# Conventional Commit

Write a conventional commit message for the staged changes by analyzing the diff.

## Step 1 — Read the staged changes

Run these commands to understand what's being committed:

```bash
git diff --cached --stat
git diff --cached
git log --oneline -5
```

If nothing is staged, tell the user and stop — don't commit empty changes.

## Step 2 — Determine the commit type

Pick the single most appropriate type based on the primary intent of the change:

| Type       | When to use                                                    |
|------------|----------------------------------------------------------------|
| `feat`     | New functionality — new components, endpoints, features        |
| `fix`      | Bug fix — correcting broken behavior, null handling, errors    |
| `refactor` | Restructuring without behavior change — rename, extract, move  |
| `chore`    | Tooling and config — deps, CI, linting, build, release         |
| `test`     | Test changes — new tests, updated expectations, test utilities |

When a change spans multiple types (e.g., a feature that also fixes a bug), pick the type that best represents the **purpose** of the change, not the largest diff.

## Step 3 — Write the message

**Format:** `type: description` or `type(scope): description`

**Rules — these matter because semantic-release parses them for versioning:**

- **Imperative mood** — write it like a todo item: "add X", "fix Y", "update Z". Not "adds", "added", or "adding". This matches git's own convention (merge commits say "Merge ...", not "Merges ...").
- **Lowercase** after the colon — `feat: add ...` not `feat: Add ...`
- **Single concise line** describing what the change does — aim for under 72 characters
- **No trailing period**
- **Optional scope** in parentheses when changes are isolated to a specific area: `feat(auth):`, `fix(api):`, `chore(deps):`
- **Body for complex changes** — if the change needs more context, add a blank line after the summary, then bullet points explaining key details

**Examples:**

```
feat: add integer-only mode to currency input
fix: handle null values in settlement transaction display
refactor: centralize settlement record schema validation
chore: automate sandbox merchant processing status
test: update merchant status expectations in tests
feat(dashboard): add real-time transaction status indicators
```

**Multi-line example:**

```
feat: add invitation management system for organization members

- add invite creation endpoint with email validation
- add invite acceptance flow with Clerk integration
- add pending invitations table to org settings
```

## Step 4 — Commit

Present the proposed commit message to the user. Once confirmed, execute using a HEREDOC:

```bash
git commit -m "$(cat <<'EOF'
type: description here

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

If the commit fails due to a pre-commit hook, investigate the failure, fix the issue, re-stage, and create a **new** commit — never amend unless the user explicitly asks.
