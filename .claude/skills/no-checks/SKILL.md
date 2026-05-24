---
name: no-checks
description: Suppress automatic build, lint, and test runs for the rest of this session. Use this skill when the user says /no-checks, "skip checks", "don't run tests", "no building", "no linting", "stop running checks", "skip validation", or any similar phrasing indicating they want to code without automatic verification steps.
---

# No-Checks Mode

For the remainder of this session, follow these rules:

1. **Do not run build, lint, or test commands** unless the user explicitly asks you to. This includes:
   - `pnpm build`
   - `pnpm lint` / `pnpm lint:fix`
   - `pnpm test:unit` or any test runner
   - `pnpm format` / `pnpm format:fix`
   - Any equivalent commands (e.g., `npx jest`, `npx eslint`, `next build`)

2. **Do not invoke the `verify-code-changes` skill** automatically after making code changes.

3. **Still write correct code.** Skipping checks doesn't mean skipping quality — continue following project conventions and writing clean code. The user just doesn't want the overhead of running validation tools right now.

4. **Resume checks when asked.** If the user says "run tests", "check the build", "lint this", or explicitly requests any validation step, run it normally. This mode only suppresses *automatic* runs, not explicit requests.

Acknowledge activation by saying: "No-checks mode active — I won't run build, lint, or tests unless you ask."
