---
name: verify-code-changes
description: Run the full validation suite (lint, unit tests with coverage, TypeScript build) for this Node.js + TypeScript API and auto-fix any failures. Use after making code changes to ensure everything passes. Analyzes errors, applies fixes, and re-runs until all checks pass cleanly.
---

# Verify Code Changes

Run the full validation suite and fix any failures. Execute each command in sequence — do not proceed to the next until the current one passes.

This project is a Node.js + TypeScript + Fastify API using `pnpm`, vitest for unit tests, ESLint, and `tsc` for the build. Use `pnpm` — never `npm` or `yarn`.

## Step 1 — Lint

```bash
pnpm lint
```

If it fails:
1. Read the error output carefully
2. Identify the files and lines with issues
3. Fix each issue (do not blanket-disable rules — fix the underlying code)
4. Re-run `pnpm lint`
5. Repeat until it passes cleanly

## Step 2 — Unit tests (with coverage)

```bash
pnpm test:coverage
```

If it fails:
1. Read the test failure or coverage-threshold output
2. Determine whether the failure is in the test or the implementation
3. Fix the root cause:
   - If the test expectation is correct → update the implementation
   - If the implementation is intentionally different from the old behavior → update the test
   - If coverage thresholds are unmet → add tests for the uncovered branches/lines/functions (do **not** lower the threshold)
4. Re-run `pnpm test:coverage`
5. Repeat until all tests pass and coverage thresholds are green

## Step 3 — Build (TypeScript compile)

```bash
pnpm build
```

If it fails:
1. Read the `tsc` error output
2. Fix type errors, missing imports, ESM `.js` extension mistakes, or other compilation issues
3. Re-run `pnpm build`
4. Repeat until the build succeeds

## Step 4 — Report

Once all three checks pass, report the results:

- **Lint:** passed
- **Tests:** passed (include test count and overall coverage % if visible)
- **Build:** passed

If any fixes were applied during this process, list them briefly so the user knows what changed.
