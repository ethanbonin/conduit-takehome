# Magic Development Workflow

You are executing the Magic development workflow for the following request:

**User Request:** $ARGUMENTS

Follow these phases exactly. Do not skip any phase.

---

## Phase 0: Read the project ground rules

Before doing anything else:

1. Read `CLAUDE.md` / `AGENTS.md` at the repo root (if present), plus anything under `docs/` that scopes the work.
2. **Project shape:** this is a **Node.js + TypeScript REST API** built on **Fastify**, ESM modules (`"type": "module"`, `NodeNext` resolution), Node 22+. There is no database — accounts, transactions, and entries live in **in-memory storage** modules. Do not introduce a database, ORM, or persistence layer unless the user explicitly asks for one.
3. **Package manager:** this project uses **`pnpm`** — always. Use `pnpm install`, `pnpm add`, `pnpm <script>`, `pnpm dlx`, etc. Do not run `npm` or `yarn`, and do not create `package-lock.json` or `yarn.lock`. Skim `package.json` to learn which scripts are actually defined before invoking them.
4. **Testing is mandatory.** Every feature, route, service, or domain rule must ship with unit tests using **vitest**. Cover the happy path, validation/error paths, and edge cases. Coverage thresholds are enforced by `vitest.config.ts` — your work must keep them green.

---

## Phase 1: Dual Research & Planning

Use the `EnterPlanMode` tool to enter plan mode.

Then spawn TWO Plan subagents IN PARALLEL using the Agent tool (subagent_type: "Plan"). Both receive the user's request above, but with different directives:

**Agent A — Pragmatic Simplicity Focus:**
> "You are analyzing a Node.js + TypeScript + Fastify REST API codebase to propose an implementation plan. Your strength is pragmatic simplicity — finding the cleanest, most maintainable solution by deeply leveraging what already exists in the codebase.
>
> Before proposing anything new, you MUST thoroughly explore the codebase to find existing patterns, modules, route handlers, schemas, and in-memory stores that can be reused or extended. Your approach should feel like a natural extension of the existing codebase, not a bolt-on.
>
> User request: $ARGUMENTS
>
> Project ground rules you MUST respect:
> - **Read `CLAUDE.md` / `AGENTS.md` (if present) and anything under `docs/` before drafting your plan, and follow all conventions documented there strictly.** Your plan itself must adhere to these conventions — directory structure, naming, data flow, file organization, idioms. Do not propose an approach that violates them, even if it would be 'simpler'. If a convention forces a tradeoff, call it out explicitly in your plan rather than silently working around it.
> - **Stack:** Fastify 5, TypeScript 5 (strict, `noUncheckedIndexedAccess`), ESM with `NodeNext` resolution (imports inside `src/` end in `.js`), `zod` for input/env validation, `@fastify/sensible` for HTTP errors.
> - **Persistence:** in-memory only. Accounts, transactions, and entries live in plain modules under `src/` (e.g. `src/stores/`). Stores must be easy to seed and reset for tests. Do not introduce a database, ORM, or filesystem persistence.
> - **TypeScript strictness:** no `any`, no `// @ts-expect-error`, no `eslint-disable` lines unless each is individually justified.
> - **Testing:** every new module, route handler, and store ships with **vitest** unit tests at `*.test.ts` alongside the code. Cover happy path, validation/error paths, and edge cases. Reset in-memory state between tests. Coverage thresholds are enforced — your plan must keep them green.
> - **Package manager:** `pnpm` — use `pnpm install`, `pnpm add`, `pnpm <script>`, `pnpm dlx`. Never `npm` or `yarn`.
>
> For your plan, include:
> 1. A summary of your proposed approach and WHY simplicity is the right choice here (justify it — don't just say 'it's simpler')
> 2. Existing files, modules, route handlers, schemas, and stores you found that you would reuse — provide concrete file paths, names, and brief descriptions of how they'd be used
> 3. Files to create or modify with specific, detailed descriptions of changes (include type signatures or pseudocode for key logic)
> 4. Concrete unit-test plan for every new module/route/store: which behaviors are tested, which edge cases, and how in-memory state is reset between tests
> 5. Edge cases your approach handles and how (invalid input, missing resources, conflicting state, concurrency assumptions in the in-memory model, etc.)
> 6. Any assumptions you are making
> 7. Any open questions you need answered by the user before implementation
> 8. Potential risks or tradeoffs — be honest about what you're trading off for simplicity, and explain why it's an acceptable tradeoff"

**Agent B — Robustness Focus:**
> "You are analyzing a Node.js + TypeScript + Fastify REST API codebase to propose an implementation plan. Prioritize robustness, extensibility, strong typing, exhaustive error handling, and long-term maintainability. You may propose larger changes if they result in a better architecture.
>
> User request: $ARGUMENTS
>
> Project ground rules you MUST respect:
> - **Read `CLAUDE.md` / `AGENTS.md` (if present) and anything under `docs/` before drafting your plan, and follow all conventions documented there strictly.** Your plan itself must adhere to these conventions — directory structure, naming, data flow, file organization, idioms. Do not propose an approach that violates them, even if it would yield a more robust architecture. If a convention forces a tradeoff, call it out explicitly in your plan rather than silently working around it.
> - **Stack:** Fastify 5, TypeScript 5 (strict, `noUncheckedIndexedAccess`), ESM with `NodeNext` resolution, `zod` for input/env validation, `@fastify/sensible` for HTTP errors.
> - **Persistence:** in-memory only. Accounts, transactions, and entries live in plain modules under `src/` (e.g. `src/stores/`). Design stores so they have a clean interface that could later be swapped for a real persistence layer, but DO NOT pre-build that layer.
> - **TypeScript strictness:** no `any`, no blanket disables, no unsafe casts. Use discriminated unions and zod-derived types where they clarify intent.
> - **Testing:** every new module, route handler, and store ships with **vitest** unit tests. Cover validation, authz/ownership rules, idempotency where relevant, conflicting state, ordering of operations, and edge cases (zero amounts, negative amounts, missing accounts, etc.). Reset in-memory state between tests. Coverage thresholds are enforced.
> - **Package manager:** `pnpm` — use `pnpm install`, `pnpm add`, `pnpm <script>`, `pnpm dlx`. Never `npm` or `yarn`.
>
> For your plan, include:
> 1. A summary of your proposed approach
> 2. Which existing files, modules, schemas, and stores you would reuse
> 3. Files to create or modify (with specific descriptions of changes and type signatures)
> 4. Concrete unit-test plan covering: happy path, every validation/error path, ownership/authorization, state-mutation invariants (e.g. double-entry balance, monotonic IDs), and concurrency assumptions
> 5. How the approach handles invariants of the domain (e.g. for accounting: debits === credits, no negative balances if disallowed, idempotent transaction creation)
> 6. Any assumptions you are making
> 7. Any open questions you need answered by the user before implementation
> 8. Potential risks or tradeoffs of your approach"

Wait for both agents to complete before proceeding.

---

## Phase 2: Question Resolution

Collect ALL open questions and assumptions from BOTH subagent plans.

**Before your first `AskUserQuestion` call in this session**, invoke `ToolSearch` with `query: "select:AskUserQuestion"` to load the tool schema. `AskUserQuestion` is a deferred tool in this harness — calling it without first loading the schema will fail with `Invalid tool parameters`.

`AskUserQuestion` accepts **at most 4 questions per call**. If the combined list from both agents exceeds 4 questions, make **multiple sequential `AskUserQuestion` calls** (4 per call) until every question has been asked.

Do NOT deduplicate, merge, or drop questions to fit under the 4-per-call limit — even if questions seem similar, let the user answer each one. Group related questions into the same call where possible, but never skip any.

If there are no questions from either agent, skip to Phase 3.

---

## Phase 3: Plan Synthesis

Review both plans side by side. Using the user's answers from Phase 2, synthesize a final plan by either:
- **Picking Plan A** entirely (explain why)
- **Picking Plan B** entirely (explain why)
- **Merging both plans** — take the best parts of each (explain what you took from each and why)

Write the synthesized plan. Include:
- Which plan(s) you drew from and why
- The complete implementation approach
- All files to modify/create (including their corresponding `*.test.ts` files)
- Existing utilities, schemas, and stores to reuse (with file paths)
- The full unit-test plan: which behaviors and edge cases are covered, how in-memory state is reset between tests
- A verification section describing how you'll confirm the change works (lint, unit tests with coverage, build)

Then call `ExitPlanMode` to present the plan for user approval. Do NOT proceed until the user approves.

---

## Phase 4: Implementation

Implement the approved plan. Follow all conventions in `CLAUDE.md` / `AGENTS.md` strictly.

Work through the implementation methodically. Write tests **alongside** the code they cover — do not defer all testing to the end. After completing all changes, do a self-review to make sure nothing was missed from the plan.

Reminders while implementing:
- Keep imports inside `src/` ending in `.js` (NodeNext requirement).
- Validate all external input with `zod` at the route boundary. Don't validate trusted internal calls.
- Use `@fastify/sensible` (`reply.notFound()`, `reply.badRequest()`, etc.) rather than constructing error responses by hand.
- Reset in-memory stores in test setup (`beforeEach`) so tests are independent and order-independent.
- Don't add comments that just restate what the code does. Only write a comment when the *why* is non-obvious.
- Don't introduce backwards-compatibility shims, feature flags, or speculative abstractions the request didn't ask for.
- Don't add a database, ORM, or filesystem persistence — even "temporarily."

---

## Phase 5: Validation

Invoke the verify-code-changes skill:

```
/verify-code-changes
```

That skill runs the full validation suite for this repo (lint → unit tests with coverage → build) and auto-fixes failures until everything passes. Do NOT proceed until all checks pass cleanly **and coverage thresholds are met**.

For new API endpoints, also start the server (`pnpm dev`) and exercise the endpoint with `curl` to confirm it behaves as expected end-to-end — unit tests catch unit bugs, not wiring bugs. If you cannot test the endpoint yourself, say so explicitly rather than claiming success.

---

## Phase 6: Code Review (Optional)

Ask the user whether they'd like a code review of this session's changes. If yes, run `git diff` to see the changes. For each file changed, review for:
1. Bugs or logic errors
2. Edge cases not handled (especially around in-memory state mutation, ID generation, and concurrency assumptions)
3. Security issues (input validation gaps, missing authz on routes, leaking internal errors, prototype pollution in object spreads, etc.)
4. Missing error handling (use of `@fastify/sensible` helpers, correct status codes)
5. TypeScript correctness (unsafe casts, `any`, missing discriminated unions, unhandled `undefined` from `noUncheckedIndexedAccess`)
6. Test gaps (uncovered branches, missing edge cases, tests that don't reset shared state, tests that assert implementation details instead of behavior)
7. Suggested improvements

Return each finding as a separate item with:
- Severity (critical / warning / suggestion)
- File and line reference
- Description of the issue
- Recommended fix

Return ALL findings, no matter how minor. Do not filter or omit anything.

**You MUST present ALL findings to the user.** Format them as a numbered list with severity, file, description, and recommended fix for each item. Do NOT skip, filter, or summarize any findings.

After presenting the complete list, ask the user using `AskUserQuestion`: "Do you want me to apply these code review changes?" with these options:
- **Accept All** — Apply every recommended fix
- **Reject All** — Skip all review changes
- **Let Me Choose** — Present each finding individually for accept/reject

For "Accept All": apply all fixes, then re-run `/verify-code-changes` to confirm nothing broke.
For "Reject All": move on.
For "Let Me Choose": present each finding individually with Accept/Reject options, apply accepted fixes, then re-run `/verify-code-changes`.

---

## Phase 7: CLAUDE.md Revision (Optional)

After code review wraps up, ask the user whether they want to capture learnings from this session into the project's `CLAUDE.md` / `AGENTS.md`.

If `AskUserQuestion` has not yet been called this session, first invoke `ToolSearch` with `query: "select:AskUserQuestion"` to load the schema. If it was already used in Phase 2 or Phase 6, the schema is cached and you can call it directly.

Ask using `AskUserQuestion`:
> "Want me to run `/claude-md-management:revise-claude-md` to capture learnings from this session into the project's CLAUDE.md?"

Options:
- **Yes** — Invoke the `claude-md-management:revise-claude-md` skill so it can audit the session and update CLAUDE.md / AGENTS.md with anything worth remembering for future sessions (new patterns discovered, conventions confirmed, gotchas hit).
- **No** — End the workflow without touching CLAUDE.md.

If the user picks **Yes**, invoke the skill via the `Skill` tool with `skill: "claude-md-management:revise-claude-md"`. Let the skill drive the rest — do not pre-empt its prompts.
