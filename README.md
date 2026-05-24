# Take Home Technical Thought Process


### Project Start

Current Time: 2:40PM, May 24th, 2026

I am going to be writing down my thoughts and architecture decisions as I move foward. From the start, reading the background and explanatation, I am going to need an DB and user association with account / transactions. 

I am going to keep my CLAUDE.md up to date to expedite development and keep relevant architecture decisions.

From here on out, I'll be using git to keep track of my changes and to keep my development bite sizes. You'll be able to track my thought process along side this read me as we move forward. 

### .claude commands and skills

I added my commands and skills folders inside .claude. This is to keep development consistent across the board while I develope this app out. There are 1 command and 4 skills I've created that I use on a daily basis for everyday development. 

- SKILL `commit`: I created this skill because I wanted to keep my commit messages clean, consistent and too the point. It uses conventional commits. Whenever I finish a ticket/batch of work/feature, I use this skill. 
- SKILL `verify-code-changes`: After running the implementation phase of `commands/magic`, I want claude to do a cursory check to ensure that all unit tests are passing (with coverage thresholds met via vitest), linting is throwing 0 errors, and the TypeScript build (`tsc`) is succeeding. 
- SKILL `no-checks`: I created this skill because `verify-code-changes` is complete overkill and claude does not need to invoke the above skill. Say, implementing a fix for a className on a button doesn't necessarily need a unit testing and linting. 
- COMMAND `magic`: This is my go to command. It immediately puts claude into plan mode, spawns two planning agents in parallel (one optimizing for pragmatic simplicity, one for robustness), resolves any open questions with me, and only writes code after I approve the synthesized plan. Claude then runs `verify-code-changes` to confirm lint, tests, and build all still pass.

#### Docs folder

For this project, I created a /docs folder to keep relevant architecture and design decisions inside there so I could properly reference them as I move forward. **The major** reason I added this: As a developer, you need to make sure other developers can come behind you and pick up the code base at any given time. With that being said, I've started using a plugin called `claude-md-management:revise-code-md` by Anthropic. There is now no excuses why you're commits can't be clean and your documentation up to date! 


### Why Fastify vs Express

It was for 2 reasons I chose Fastify over express. 1. Fastify comes out of the box for typescript setup. 2. I've used express.js with and without typescript for a decade. Because the requirements didn't specify that I had to use express, I thought I would explore with Fastify. From my understanding, it uses schema-based serialization out of the gate. 

### Why PNPM vs NPM

I used `yarn` for many years. It was beautiful. It had some many useful features that npm did not have at the time... Then I was introduced to pnpm for monorepo development (workspaces) and it made my life so much better. Currently at Prahsys we do not use monorepos, but it's my go to dependency manager for any project.

### Architecture decisions — Domain primitives & schemas

These are decisions I made while laying down the foundation layer (`src/domain/*` + `src/routes/schemas.ts`). Both are deliberate departures from "loose" JSON conventions, made because we are working on a ledger and ambiguity at the API boundary is what causes accounting incidents.

#### 1. `balance` is optional, but `null` is rejected

In `CreateAccountBodySchema`, `balance` is declared with `.optional()` — callers can omit the key when they want the system to apply a default (`0`). However an *explicit* `null` value will fail validation (zod's `.number()` rejects `null`), and any non-number type is rejected by the schema as well.

**Why:** finance values should be unambiguous at the boundary. There are exactly two semantics worth supporting: "I did not set a value" (omit the key) and "I set the value to X" (provide a number). `null` is a third state that conveys nothing useful and historically causes bugs where callers send `{"balance": null}` and a downstream layer silently coerces it to `0`. We reject it at the door so the caller has to be intentional about what they meant. The actual `0` default is applied at the route/service layer — *not* hidden inside the schema — so the defaulting is visible in the code path that handles the request.

#### 2. Wire DTOs always emit `null`, never `undefined`

`accountToWire` / `transactionToWire` coalesce a domain `name: string | undefined` into a wire `name: string | null`. The response JSON always contains the `name` key, with the value being either a string or `null`.

**Why:** API contracts should have a stable shape. If the helper returned `{ name: undefined, ... }`, `JSON.stringify` would silently drop the key, so clients see `name` sometimes present and sometimes absent depending on whether the account has been labeled. That kind of variability is the root cause of brittle client-side checks (`if (account.name !== undefined)` vs `if ('name' in account)` vs `if (account.name)`). Always emitting `null` for "no value set" removes the ambiguity: the field is always there, and `null` is the canonical "unset" signal. Even when the incoming request had no `name` field (the domain object holds `undefined`), the outgoing response normalizes it to `null`.

