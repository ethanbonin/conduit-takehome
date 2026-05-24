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

These are decisions I made while building out the foundation layer (`src/domain/*` + `src/routes/schemas.ts`). Both are deliberate departures from loose JSON conventions. We're working on a ledger here, and any ambiguity at the API boundary is what causes accounting incidents down the line.

#### 1. `balance` is optional, but `null` is rejected

In `CreateAccountBodySchema`, `balance` is `.optional()` — callers can omit the key and the system applies a default of `0`. But an explicit `null` will fail validation (zod's `.number()` rejects `null`), and so will any non-number type.

The reasoning here is that finance values should be unambiguous at the boundary. There are really only two semantics worth supporting: "I didn't set a value" (omit the key) and "I set the value to X" (provide a number). `null` is a third state that doesn't convey anything useful, and from my experience it's how you end up with bugs where callers send `{"balance": null}` and a downstream layer silently coerces it to `0`. I'd rather reject it at the door so the caller has to be intentional about what they meant. The actual `0` default gets applied at the route/service layer — not hidden inside the schema — so the defaulting is visible in the code path that handles the request.

#### 2. Wire DTOs always emit `null`, never `undefined`

`accountToWire` / `transactionToWire` coalesce a domain `name: string | undefined` into a wire `name: string | null`. The response JSON always contains the `name` key, with the value being either a string or `null`.

API contracts should have a stable shape. If the helper returned `{ name: undefined, ... }`, `JSON.stringify` would silently drop the key, so clients would see `name` sometimes present and sometimes absent depending on whether the account has been labeled. That kind of variability is exactly what leads to brittle client-side checks (`if (account.name !== undefined)` vs `if ('name' in account)` vs `if (account.name)`). Always emitting `null` for "no value set" removes the ambiguity — the field is always there, and `null` is the canonical "unset" signal. Even when the incoming request had no `name` field (so the domain object holds `undefined`), the outgoing response normalizes it to `null`.

### Architecture decisions — Stores

These notes cover the in-memory persistence layer (`src/stores/account-store.ts`, `src/stores/transaction-store.ts`). The brief was essentially "two `Map`s behind two interfaces" — the interesting decisions are about what I deliberately did NOT add.

#### 1. Two thin stores behind interfaces — not a unified repository

`AccountStore` and `TransactionStore` are interfaces; `InMemoryAccountStore` and `InMemoryTransactionStore` implement them. The service layer always depends on the interfaces, never on the concrete classes.

The interface is the seam where the eventual real persistence layer (Postgres, SQLite, Redis — whatever you end up needing) plugs in. The day we swap implementations, the route/service code recompiles unchanged. I did think about building a unified `LedgerRepository` façade that composes both stores, but it would be invented scope. There's no shared transactional concern between accounts and transactions that the service can't coordinate itself, and building a façade before there's even a third store to compose is exactly the speculative-abstraction trap I try to avoid.

#### 2. `applyBatch` is two-phase — and it's the load-bearing invariant

`AccountStore.applyBatch(updates: ReadonlyMap<AccountId, Account>)` is the only "interesting" method in this layer. It runs in two phases:

1. Validate — walk every key in `updates`, confirm the store currently has that id. If any miss, throw before writing anything.
2. Commit — only after validation passes, `Map.set` every entry.

The reason is that a double-entry transaction by definition mutates ≥2 accounts. If the store ever leaves the system in a half-applied state (account A debited, account B's credit dropped because of a mid-loop throw), then debits no longer equal credits in storage. That's an accounting incident — exactly the bug class double-entry exists to prevent.

In a real DB this is just `BEGIN; …; COMMIT;`. In memory, with no I/O between phases and only pure `Map.set` calls in the write phase, the JS single-threaded event-loop model gives us atomicity for free — provided we structure the code to validate everything before writing anything. Two-phase commit is the structural commitment to that property. The tests pin it down by snapshotting every original via `structuredClone` and proving deep-equality after a forced failure.

#### 3. The deliberate asymmetry: `create(input)` vs `create(transaction)`

`AccountStore.create(input: CreateAccountInput)` takes an input bag; `TransactionStore.create(transaction: Transaction)` takes a fully-formed `Transaction`.

An `Account` is a flat 4-field record. The store has everything it needs to assemble it from `{ id, name, direction, balance }`, and rebuilding the object inside `create` keeps a seam for adding internal fields later (e.g., a `version` for optimistic concurrency in a future store). A `Transaction` on the other hand is a fully-formed aggregate — entries with ids, debits/credits balanced, account-existence verified. That assembly work belongs in the service, not the store. Trying to force symmetry would mean inventing a `CreateTransactionInput` that's a structural twin of `Transaction` — pure duplication for no benefit.

The asymmetry itself is a signal: `create` on the account store is a primary operation owned by the store; `create` on the transaction store is a write-through of work assembled upstream.

#### 4. No `Object.freeze` on stored objects — but documented where it would go

I thought about defensively freezing every `Account`/`Transaction` on the way into the store, so callers who `as`-strip the `readonly` brand still can't mutate state in place. I chose not to:

- `Account`/`Transaction` are structurally `readonly`. TS prevents mutation at the type level for first-party callers.
- Every caller in this codebase is first-party and code-reviewed.
- Freezing has a per-create / per-batch-entry cost that's small but real, and the noise (one `Object.freeze(...)` call wrapping every value) isn't free either.

Where I'd add it if the threat model changes — and where the code comment on `InMemoryAccountStore` already points the next developer — is inside `create` (after the `Account` is constructed) and inside the phase-2 commit loop of `applyBatch`:

```ts
this.#accounts.set(input.id, Object.freeze({ ...account }));
// ...
this.#accounts.set(id, Object.freeze({ ...next }));
```

The trigger would be exposing the store to plugin code or any untrusted in-process caller. Until then, "trust the type system" is the cheaper, cleaner default — same stance the codebase took on UUID re-validation (see #5).

#### 5. ID generation lives in the service, not the store

The store accepts a branded `AccountId`/`TransactionId` and trusts it. It doesn't generate ids, and it doesn't re-validate UUID v4 shape — that work happens in the route layer's zod schema (`schemas.ts`).

The brand IS the trust contract. A function that takes `AccountId` is documenting "I require a string that has passed validation upstream." Re-checking inside the store would duplicate the regex, couple the store to UUID-shape decisions the rest of the system might revisit (ULIDs? snowflakes?), and blur layer ownership. Equally important — having the store generate ids would force tests to mock `crypto.randomUUID`. Pushing id generation up to the service keeps the store deterministic and trivial to test.

### Architecture decisions — Accounts vertical (service, route, error mapping)

These notes cover the accounts vertical of the build: `AccountService`, the `accountRoutes` plugin, the `mapError` helper, and the wiring inside `buildApp()`. Every decision here was made under one constraint: each layer should be a textbook example of how a request flows from wire → zod → service → store → wire, with each layer doing exactly one job.

#### 1. Idempotent POST: 200 on hit, 201 on create, 409 on mismatch

`POST /accounts` carrying an explicit `id` is idempotent. If the id already exists and the body matches byte-for-byte on `(name, direction, balance-in-cents)`, the route returns **200** with the existing account. If the id exists but the body diverges on any of those three fields, the route returns **409** with `{code: 'DUPLICATE_ID', message: ...}`. Fresh ids (or no id) always return **201**.

The 200/201 distinction is the signal I care about for clients. `200` says "you already did this, nothing changed server-side" — safe retry. `201` says "I just created a record" — first request landed. Conflating them under `201` would let a client lose the "I'm out of sync" signal that a 409 mismatch would otherwise prove.

The 409 path uses `DuplicateIdError`, the same class the store throws on a raw id collision. They produce the same caller remediation ("pick a different id or send the same body"), and a finer-grained `DUPLICATE_ID_MISMATCH` variant would be speculative scope until someone asks for telemetry that needs to disambiguate.

#### 2. Idempotency comparison is byte-for-byte (strict `===`), in cents

Field absence is observably distinct from any explicit value. Originally storing `name: undefined` and retrying with `name: 'Cash'` is a 409, and vice versa. This generalizes the schema's earlier stance that an explicit `null` for `balance` is rejected — finance values must be unambiguous, so retries can't silently "round" two observably different requests into the same one.

The implication for client code: the retry must be byte-equivalent on every field. The implication for our codebase: a client that thought it set a value but didn't will get a 409 instead of a successful no-op, which is the correct failure mode.

Balance is compared as integer **cents**, not USD. Two retries that send `10` and `10.00` both round through `toCents` to `1000`, so they match. This sidesteps the float-equality trap (`0.1 + 0.2 !== 0.3` etc.) without ever having to write an epsilon comparison.

#### 3. Balance default lives in the service, not the schema

`CreateAccountBodySchema` does not default `balance`. If the key is omitted, `parsed.data.balance === undefined`. The service applies the default at the exact line where the business rule lives:

```ts
const balanceCents = toCents(input.balance ?? 0);
```

I deliberately did not put `z.number().default(0)` in the schema. The reason is the same as why the schema rejects explicit `null` — the schema's job is to **validate raw wire shape**, not to invent values. Hiding the default inside the schema would mean "the wire DTO has a default" — true at runtime, but invisible at the call site that actually applies it. Putting the default in the service keeps the line of code that owns it visible in the request flow.

#### 4. `toCents`'s `RangeError` is defense-in-depth, not unreachable

`toCents(usd)` throws `RangeError` on `Infinity`, `NaN`, or values outside safe-integer range. The schema's `.finite()` guard makes this unreachable on the HTTP path *today*. I left the throw in anyway because:

- The transactions vertical will perform arithmetic — balance updates from `applyBatch` — and the intermediate values pass through `toCents` *without* going through the route schema. Keeping the throw makes `toCents`'s preconditions honest at every call site, not just from-HTTP ones.
- The cost is zero — it's a guard the function already has.
- Removing it would mean "this only works when called from HTTP," which is a weaker contract than "this validates its own input."

The HTTP path doesn't need a test for this throw because the schema already prevents it. The unit-level coverage lives in `money.test.ts`.

#### 5. Per-route `try/catch` over `app.setErrorHandler`

`POST /accounts` wraps the `service.create` call in a `try/catch` that delegates to `mapError(reply, err)`. There is no global `setErrorHandler`. Three reasons:

- **The failure surface is visible at the route.** Looking at the handler tells you which exceptions it catches and how they map to HTTP. A global handler would hide that contract.
- **It doesn't compete with `@fastify/sensible`.** Validation failures use `reply.badRequest()` directly; only domain throws flow through `mapError`. A global handler would have to disambiguate sensible's HTTP-error class, Fastify's own schema-validation errors, our `DomainError` subclasses, and unknowns — a discriminator I'd rather not write yet.
- **It reserves `setErrorHandler` for true cross-cutting concerns** (request-id propagation, audit logging, top-level 5xx pretty-printing) that would otherwise have to share the handler with domain mapping.

The tradeoff is one `try/catch` per write route. There are two write routes in the entire system. Acceptable.

#### 6. Two error-response channels, by design

Validation 4xx responses use `@fastify/sensible`'s shape:

```json
{ "statusCode": 400, "error": "Bad Request", "message": "..." }
```

Domain-error responses use `mapError`'s shape:

```json
{ "code": "DUPLICATE_ID", "message": "..." }
```

These are intentionally different. Validation errors describe **the request** ("you sent something malformed"); domain errors describe **the system state** ("the system can't honor this otherwise-well-formed request"). Forcing both into the same envelope would either lose the validation message detail or invent fake `code` strings for sensible's family of HTTP errors. The two channels are separate because the things they describe are separate.

The 400 messages are surfaced through `parsed.error.issues[0]?.message ?? 'invalid body'`. The schema already curates these messages (`amount must be positive`, `must be a UUID v4`, …) — passing them through to the client makes the API self-documenting under `curl` without adding any schema-introspection endpoint.

#### 7. Same-reference returns on idempotent hit

On an idempotent match, `AccountService.create` returns the same `Account` reference the store currently holds — not a clone. This is consistent with the store's "no defensive clone" stance. The wire is *not* exposed to the stored object: `accountToWire(account)` allocates a fresh DTO on every response, so a client that mutates its response object can't reach back into the store. The identity is preserved across the boundary where it matters (tests assert `toBe` on consecutive idempotent hits) and broken at the boundary where it would be unsafe (the wire layer).

