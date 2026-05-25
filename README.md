# Take Home Technical Thought Process

## Getting Started

A double-entry ledger API. In-memory storage, no database. After cloning:

### Prerequisites

- **Node.js 22+** — check with `node -v`.
- **pnpm 10+** — install with `npm i -g pnpm` or `corepack enable && corepack prepare pnpm@latest --activate`.

### Install and run

```bash
git clone <this-repo-url>
cd conduit-takehome
pnpm install
pnpm dev              # watch-mode server on http://localhost:3000
```

The server logs are pretty-printed in dev. To run the full validation suite locally:

```bash
pnpm lint             # eslint
pnpm test:unit        # vitest, one shot
pnpm test:coverage    # vitest + v8 coverage (80% thresholds)
pnpm build            # tsc → dist/
```

### Exercise the API with curl

Every response follows the same envelope: `{ success, statusCode, message, data }`. On error, `data` is `null` and `message` carries the human-readable reason. Copy the blocks below in order — each one feeds the next.

**1. Create a debit-direction account** (an asset, e.g. Cash):

```bash
curl -sS -X POST http://localhost:3000/accounts \
  -H 'content-type: application/json' \
  -d '{
    "id": "11111111-1111-4111-8111-111111111111",
    "name": "Cash",
    "direction": "debit"
  }'
```

Response (HTTP 201):

```json
{
  "success": true,
  "statusCode": 201,
  "message": "Created",
  "data": {
    "id": "11111111-1111-4111-8111-111111111111",
    "name": "Cash",
    "direction": "debit",
    "balance": 0
  }
}
```

**2. Create a credit-direction account** (e.g. Revenue):

```bash
curl -sS -X POST http://localhost:3000/accounts \
  -H 'content-type: application/json' \
  -d '{
    "id": "22222222-2222-4222-8222-222222222222",
    "name": "Revenue",
    "direction": "credit"
  }'
```

**3. Fetch an account by id**:

```bash
curl -sS http://localhost:3000/accounts/11111111-1111-4111-8111-111111111111
```

**4. Post a balanced transaction** (debit Cash $100, credit Revenue $100):

```bash
curl -sS -X POST http://localhost:3000/transactions \
  -H 'content-type: application/json' \
  -d '{
    "name": "first sale",
    "entries": [
      { "direction": "debit",  "account_id": "11111111-1111-4111-8111-111111111111", "amount": 100 },
      { "direction": "credit", "account_id": "22222222-2222-4222-8222-222222222222", "amount": 100 }
    ]
  }'
```

After this returns 201, both balances are `100` — refetch either account with step 3 to verify.

**5. Try an idempotent retry** (same `id` + same body → HTTP 200, balances NOT double-applied):

```bash
TXN_ID="55555555-5555-4555-8555-555555555555"

# First request — 201 Created
curl -sS -X POST http://localhost:3000/transactions \
  -H 'content-type: application/json' \
  -d "{
    \"id\": \"$TXN_ID\",
    \"entries\": [
      { \"direction\": \"debit\",  \"account_id\": \"11111111-1111-4111-8111-111111111111\", \"amount\": 5 },
      { \"direction\": \"credit\", \"account_id\": \"22222222-2222-4222-8222-222222222222\", \"amount\": 5 }
    ]
  }"

# Identical retry — 200 OK, no balance change
curl -sS -X POST http://localhost:3000/transactions \
  -H 'content-type: application/json' \
  -d "{
    \"id\": \"$TXN_ID\",
    \"entries\": [
      { \"direction\": \"debit\",  \"account_id\": \"11111111-1111-4111-8111-111111111111\", \"amount\": 5 },
      { \"direction\": \"credit\", \"account_id\": \"22222222-2222-4222-8222-222222222222\", \"amount\": 5 }
    ]
  }"
```

**6. Try a conflicting retry** (same id, different amount → HTTP 409):

```bash
curl -sS -X POST http://localhost:3000/transactions \
  -H 'content-type: application/json' \
  -d "{
    \"id\": \"$TXN_ID\",
    \"entries\": [
      { \"direction\": \"debit\",  \"account_id\": \"11111111-1111-4111-8111-111111111111\", \"amount\": 999 },
      { \"direction\": \"credit\", \"account_id\": \"22222222-2222-4222-8222-222222222222\", \"amount\": 999 }
    ]
  }"
```

Response (HTTP 409):

```json
{
  "success": false,
  "statusCode": 409,
  "message": "Duplicate transaction id: 55555555-5555-4555-8555-555555555555",
  "data": null
}
```

**7. Try an unbalanced transaction** (HTTP 422):

```bash
curl -sS -X POST http://localhost:3000/transactions \
  -H 'content-type: application/json' \
  -d '{
    "entries": [
      { "direction": "debit",  "account_id": "11111111-1111-4111-8111-111111111111", "amount": 50 },
      { "direction": "credit", "account_id": "22222222-2222-4222-8222-222222222222", "amount": 25 }
    ]
  }'
```

Response (HTTP 422):

```json
{
  "success": false,
  "statusCode": 422,
  "message": "Unbalanced transaction: debits=5000c credits=2500c",
  "data": null
}
```

The rest of this README is a chronological journal of the architecture decisions I made along the way.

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

### API Response Structure

This section describes the wire envelope used by every endpoint. The shape is uniform across 2xx, 4xx, and 5xx — clients destructure exactly the same keys whether the request succeeded or failed.

```json
{
  "success": boolean,
  "statusCode": number,
  "message": string,
  "data": <payload> | null
}
```

#### 1. One envelope, every response

The earlier draft of the system used two channels: `@fastify/sensible`'s `{statusCode, error, message}` for validation 4xx, and a custom `{code, message}` for domain throws. The argument for the split was honest — validation errors describe *the request*, domain errors describe *the system state* — but the cost showed up on the client side: a generic response decoder had to branch on which shape it was looking at, and the `success` boolean wasn't observable without inspecting the HTTP status code.

The unified envelope makes the success boolean explicit and gives every response the same `data` slot. Success carries the resource (`accountToWire(...)` / `transactionToWire(...)`); failure carries `null`. One decoder, one destructure, one place to add cross-cutting fields (request id, trace id) later if needed.

#### 2. No machine-readable `code` field on the wire

An interim draft of the unified envelope had `code: string | null` — `'DUPLICATE_ID'`, `'UNBALANCED_TRANSACTION'`, etc. on the error path, and `null` for validation 400s. I dropped it. The reasoning:

- Clients already need to handle the HTTP `statusCode` for protocol-level branching (retry on 5xx, refresh-and-retry on 409, give up on 422). That's the canonical discriminator.
- Most `DomainError` subclasses already have a unique `httpStatus` — `DuplicateIdError` is 409, validation is 400, missing resources are 404. Where multiple errors share a status (the three 422s — `ACCOUNT_NOT_FOUND`, `UNBALANCED_TRANSACTION`, `NEGATIVE_BALANCE`), the `message` carries enough specificity to distinguish them.
- Writing a code dictionary speculatively would be inventing a contract. If a client ever needs to branch within a `statusCode` class, we can add the field then.

The tradeoff: `message` is now load-bearing for any client that wants to branch within a `statusCode`. Don't refactor a `DomainError` message string without thinking about it.

#### 3. Single error channel: `mapError` handles domain AND unknown errors

Routes wrap their service call in a `try/catch` that delegates to `mapError(reply, err)` (in `src/routes/error-mapper.ts`). The mapper:

- Routes a `DomainError` to its declared `httpStatus` with the error's `.message` verbatim.
- Routes anything else to a 500 envelope with the generic `'Internal Server Error'` message — and `reply.log.error(err, …)` so the underlying stack survives in logs without leaking to the client.

The previous design rethrew non-`DomainError` instances to Fastify's default 500 handler, which produced a different response shape than the domain channel. With the unified envelope, that asymmetry would have been a hole in the contract, so `mapError` now owns the 500 case too. There is still intentionally no `app.setErrorHandler` — the failure surface stays visible at the route.

#### 4. `successReply` and `errorReply` enforce the shape

`src/routes/response.ts` exports two helpers. Routes never call `reply.send(...)` directly with a bare resource — every send path goes through one of these:

```ts
return successReply(reply, created ? 201 : 200, accountToWire(account));
return errorReply(reply, 400, parsed.error.issues[0]?.message ?? 'invalid body');
```

Centralizing the shape in two functions means the envelope can only diverge if someone deliberately bypasses them. If we ever need to add a new top-level field (e.g. `requestId`, `traceId`), it changes in one place. Default success messages are `'Created'` (201) and `'OK'` (200); callers can override with the optional 4th argument.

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

`POST /accounts` carrying an explicit `id` is idempotent. If the id already exists and the body matches byte-for-byte on `(name, direction, balance-in-cents)`, the route returns **200** with the existing account. If the id exists but the body diverges on any of those three fields, the route returns **409** with `data: null` and a message describing the duplicate id. Fresh ids (or no id) always return **201**. All three responses use the same unified envelope (see *API Response Structure*).

The 200/201 distinction is the signal I care about for clients. `200` says "you already did this, nothing changed server-side" — safe retry. `201` says "I just created a record" — first request landed. Conflating them under `201` would let a client lose the "I'm out of sync" signal that a 409 mismatch would otherwise prove.

The 409 path uses `DuplicateIdError`, the same class the store throws on a raw id collision. They produce the same caller remediation ("pick a different id or send the same body"), so introducing a finer-grained subclass for the canonical-mismatch path vs the raw-collision path would be speculative scope until someone asks for a signal that needs to disambiguate.

#### 2. Idempotency comparison is byte-for-byte (strict `===`), in cents

Field absence is observably distinct from any explicit value. Originally storing `name: undefined` and retrying with `name: 'Cash'` is a 409, and vice versa. This generalizes the schema's earlier stance that an explicit `null` for `balance` is rejected — finance values must be unambiguous, so retries can't silently "round" two observably different requests into the same one.

The implication for client code: the retry must be byte-equivalent on every field. The implication for our codebase: a client that thought it set a value but didn't will get a 409 instead of a successful no-op, which is the correct failure mode.

Balance is compared as integer **cents**, not USD. Two retries that send `10` and `10.00` both round through `toCents` to `1000`, so they match. This sidesteps the float-equality trap (`0.1 + 0.2 !== 0.3` etc.) without ever having to write an epsilon comparison.

#### 3. Balance default lives in the service, not the schema

`CreateAccountBodySchema` does not default `balance`. If the key is omitted, `parsed.data.balance === undefined`. The service applies the default at the exact line where the business rule lives:

```ts
const balanceCents = toCents(input.balance ?? 0);
```

I deliberately did not put `z.number().default(0)` in the schema. The reason is the same as why the schema rejects explicit `null` — the schema's job is to **validate raw wire shape, not to invent values**. Hiding the default inside the schema would mean "the wire DTO has a default" — true at runtime, but invisible at the call site that actually applies it. Putting the default in the service keeps the line of code that owns it visible in the request flow.

#### 4. `toCents`'s `RangeError` is defense-in-depth, not unreachable

`toCents(usd)` throws `RangeError` on `Infinity`, `NaN`, or values outside safe-integer range. The schema's `.finite()` guard makes this unreachable on the HTTP path *today*. I left the throw in anyway because:

- The transactions vertical will perform arithmetic — balance updates from `applyBatch` — and the intermediate values pass through `toCents` *without* going through the route schema. Keeping the throw makes `toCents`'s preconditions honest at every call site, not just from-HTTP ones.
- The cost is zero — it's a guard the function already has.
- Removing it would mean "this only works when called from HTTP," which is a weaker contract than "this validates its own input."

The HTTP path doesn't need a test for this throw because the schema already prevents it. The unit-level coverage lives in `money.test.ts`.

#### 5. Per-route `try/catch` over `app.setErrorHandler`

`POST /accounts` wraps the `service.create` call in a `try/catch` that delegates to `mapError(reply, err)`. There is no global `setErrorHandler`. Three reasons:

- **The failure surface is visible at the route.** Looking at the handler tells you which exceptions it catches and how they map to HTTP. A global handler would hide that contract.
- **`mapError` is intentionally minimal.** With one envelope and one helper, the per-route catch reads as: "if the service threw, ask `mapError` how to translate it." A global handler would centralize that, but the cost is one extra level of indirection for a 3-line function. Until `mapError` grows enough behavior to need its own seam, keeping it per-route is the simpler shape.
- **It reserves `setErrorHandler` for true cross-cutting concerns** (request-id propagation, audit logging, top-level 5xx pretty-printing) that would otherwise have to share the handler with domain mapping.

The tradeoff is one `try/catch` per write route. There are two write routes in the entire system. Acceptable.

The 400 messages are surfaced through `parsed.error.issues[0]?.message ?? 'invalid body'`, passed to `errorReply(reply, 400, ...)`. The schema already curates these messages (`amount must be positive`, `must be a UUID v4`, …) — passing them through to the client makes the API self-documenting under `curl` without adding any schema-introspection endpoint.

#### 6. Same-reference returns on idempotent hit

On an idempotent match, `AccountService.create` returns the same `Account` reference the store currently holds — not a clone. This is consistent with the store's "no defensive clone" stance. The wire is *not* exposed to the stored object: `accountToWire(account)` allocates a fresh DTO on every response, so a client that mutates its response object can't reach back into the store. The identity is preserved across the boundary where it matters (tests assert `toBe` on consecutive idempotent hits) and broken at the boundary where it would be unsafe (the wire layer).

### Architecture decisions — Transactions vertical (ledger math, service, route)

These notes cover the final layer: `src/domain/ledger.ts`, `TransactionService`, the `transactionRoutes` plugin, and the wire-up in `buildApp()`. With this in place the brief is satisfied — `POST /transactions` works end-to-end, double-entry invariants hold, and idempotent retries behave the way I'd want as a client.

The interesting decisions here were less about "what to build" and more about "what to push where". The ledger module is pure math, the service owns every invariant, the route is dumb glue. The discipline of keeping those layers from leaking into each other is the actual deliverable.

#### 1. `src/domain/ledger.ts` is pure functions — no I/O, no error throws

The three primitives — `applyEntryToAccount`, `sumByDirection`, `isTransactionBalanced` — are the only place the *math* of double-entry lives. They take values and return values. They don't reach into a store, they don't throw `DomainError`, they don't know what HTTP is.

The reason is straightforward: this is the part of the system that has the highest leverage for property-style testing later (think `fast-check`). Anything that throws or does I/O is harder to fuzz. Keeping the math pure also means the same primitives work for whatever comes next — a balance projection endpoint, a "what-if" simulator, a CSV importer — without dragging the service's invariants along for the ride.

`applyEntryToAccount` takes `(account, direction, amount)` rather than `(account, entry)`. The function reads only the direction and amount fields off an entry; making it take the whole `Entry` would force callers (tests, future use sites) to fabricate `id` and `accountId` fields the helper has no business knowing about. The looser signature is the more honest one.

#### 2. The truth table is encoded as a single `===` between two `Direction` values

`applyEntryToAccount` is essentially one line:

```ts
const next = account.direction === entryDirection
  ? addCents(account.balance, amount)
  : subCents(account.balance, amount);
```

This is the entire rule of double-entry: a debit-direction account (assets, expenses) grows on debit entries and shrinks on credits; a credit-direction account (liabilities, equity, revenue) does the opposite. Same direction → support the natural balance → add. Opposite direction → work against → subtract. The four-row truth table from the spec collapses into one boolean comparison, and the unit test pins all four rows via `it.each` so the encoding can't drift.

I find that compressing a domain rule into the minimum number of code lines that still expresses the rule's intent is usually the right move. The alternative — a `switch` over four `(account.direction, entry.direction)` pairs — would be more verbose and would obscure that the underlying invariant is "same vs different", not "four cases".

#### 3. Validation ordering: idempotency BEFORE invariant checks

`TransactionService.create` runs steps in this order:

1. Materialize the candidate aggregate (id-stamp, USD → cents).
2. Idempotency check: same id?
3. Balance check (debits === credits in cents).
4. Account resolution + fold.
5. Non-negative check on folded balances.
6. Commit (`applyBatch` then `transactions.create`).

The non-obvious choice is putting idempotency at step 2, before any invariant check. Two reasons:

A matching retry of an already-applied transaction never re-touches the balance/account-resolution path. That work was already done on the original request; re-running it would be wasted CPU, and — more subtly — it would re-validate against possibly-changed account state, so a previously successful idempotent retry could now fail. Short-circuiting on canonical match keeps the retry stable.

A conflicting retry (same id, divergent body) returns 409 even if the body is *also* unbalanced. 409 ("you already did something different with this id") is a more actionable signal for the client than 422 ("what you sent is malformed") — the 409 tells the client there's a state divergence to investigate, where a 422 would let them blindly resubmit a fixed body and still hit the same conflict.

#### 4. Canonical equality excludes entry ids — "intent vs identity"

Two transactions are canonically equal iff they have the same `name` (strict ===) and the same multiset of `(direction, accountId, amountCents)` triples. Entry ids are deliberately excluded.

I think about it this way: entry ids are *internal identity*. They identify a specific row in the ledger. The *intent* of the request — "move $X from account A in direction D" — is captured by direction + account + amount. A retry that expresses the same intent should be idempotent, regardless of whether the client preserved entry ids across attempts.

This is also the practical answer: clients commonly omit entry ids on retry (the spec lets them be `.optional()`), and the server generates fresh ones each call. If the canonical form included entry ids, every server-generated-id retry would falsely register as a 409 — the opposite of what idempotency is supposed to do.

The sort step (`entries.map(key).sort()`) makes the comparison order-independent, so a client that resends entries in a different order also still matches. The cost is `O(N log N)` per request, which is irrelevant for the entry counts a real transaction will ever have.

#### 5. The "working map" fold uses read-through (`working.get(id) ?? store.get(id)`)

Inside the fold, for each entry I look up the current account state with `working.get(accountId) ?? accounts.get(accountId)`. This is *read-through*: a second entry against the same account sees the running balance from the first entry, not the store's untouched value.

The reason matters. Without read-through, a transaction like `[debit 100 to A, credit 30 to A, credit 70 to B]` where A is debit-direction starting at 0 would project both A-entries against `balance = 0` and arrive at the wrong final value. With read-through, the second entry sees `working.get(A).balance = 100` from the first apply, subtracts 30, lands on 70. B is independent, ends at 70.

Two-entry transactions hide this — most spec examples are exactly two entries. The bug only shows up with three-or-more entries touching the same account, and it's exactly the bug that would slip through review if I'd written the obvious "single-pass map over entries" instead. The test for it (`multi-entry fold to the same account`) is short but earns its keep.

#### 6. The atomicity argument: JS event loop + zero `await` between steps

Between the non-negative check (step 5 above) and the commit (`applyBatch` + `transactions.create` in step 6), there is no `await`. Both stores are in-memory and synchronous. The Node.js event loop is single-threaded, so nothing else can interleave between the projection and the writes.

That is the *entire* atomicity story for this code. It only holds because the steps are synchronous. `applyBatch` itself is two-phase (validate every id, then write every entry), so it cannot fail half-way through either.

This is a deliberate constraint, not an accident. The moment we change any of the following, the invariant breaks and we need an explicit transactional wrapper:

- Move to a real DB. Wrap the two store calls in `BEGIN; …; COMMIT;` with `SERIALIZABLE` isolation (or `REPEATABLE READ` + a row-level lock on the touched accounts).
- Add `await` between steps 5 and 6 — e.g., an audit-log `await write(...)` or a webhook fire. Either move the side effect *after* the commit, or wrap the surrounding region in a critical section.
- Run multiple Node processes (cluster, workers, multi-instance behind a load balancer). The event loop is no longer a global serialization point; need a row lock or optimistic concurrency.

I left a code comment on the commit region in `transaction-service.ts` flagging this exactly, so the next developer doesn't quietly insert an `await` and silently break atomicity.

#### 7. The route is the same shape as `accountRoutes`

`transactionRoutes` does exactly: `safeParse → service.create → successReply(reply, created ? 201 : 200, transactionToWire(transaction))` with a `try/catch` around the service call delegating to `mapError`. It is structurally identical to `accountRoutes.POST /accounts`.

That's intentional. If a future developer learns one route, they've learned them all. There's no `transactionRoutes`-specific middleware, no special `setErrorHandler`, no per-route schema validation hook. The route layer in this codebase is "translate between wire and service, and nothing else." Anything more would be a place for behavior to drift between routes.

## Future Work / Production Migration Path

When this becomes real infrastructure, the in-memory model goes away. Here's what changes and what doesn't.

**The seam is the store interfaces, not the service.** `AccountStore` and `TransactionStore` are TypeScript interfaces (`src/stores/*.ts`); the service depends on the interfaces, never on the concrete in-memory classes. Swapping `InMemoryAccountStore` for `PostgresAccountStore` is a wiring change in `app.ts` and nothing else. The service is unchanged, the routes are unchanged, the domain code is unchanged. That was the goal of the layering, and this is the test of whether it holds up.

**`applyBatch` becomes a transactional UPDATE.** In the in-memory store, `applyBatch` is a two-phase loop. In a real DB it's a single `UPDATE accounts SET balance = CASE id WHEN … END WHERE id IN (…)` inside a transaction, or one `UPDATE` per touched account if the SQL gets gnarly. The two-phase property turns into row-level locking — `SELECT … FOR UPDATE` on every touched account at the top of the transaction, then `UPDATE`, then `COMMIT`. The service code doesn't change; the store's `applyBatch` body does.

**Atomicity loses the event-loop guarantee.** The current code relies on synchronous execution between the projection and the commit (see *Architecture decisions — Transactions vertical → §6*). Once `applyBatch` does I/O, that's an `await`, and another request can interleave. The fix is to wrap the whole `service.create` body in an explicit DB transaction with `SERIALIZABLE` isolation, or to take row-level locks before the projection. Either way, the transactional wrapper *replaces* the event-loop guarantee — it doesn't supplement it.

**Idempotency at scale.** `transactions.get(id)` becomes a DB read. For high write throughput, add a unique index on `transactions(id)` and let the DB enforce raw collisions; the service's canonical-equality check still discriminates same-payload retry (200) from divergent payload (409). The 409 conflict path stays the same; only the storage primitive underneath changes.

**Multi-process / cluster.** As soon as more than one Node process is touching the same DB, the event-loop guarantee is gone entirely. Choose between pessimistic (`SELECT … FOR UPDATE` on touched accounts) and optimistic (`version` column on `accounts`, retry on `WHERE version = ?` failures) — the right answer depends on contention. Both fit behind the existing `AccountStore.applyBatch` contract; the contention model is a store-implementation choice.

**Audit log.** Ledgers don't UPDATE or DELETE transactions; corrections are new offsetting transactions. So we don't need a soft-delete flag or an `updated_at` column on transactions. We *do* need an append-only `transaction_events` table or write-ahead log if regulatory audit is in scope. That's additive — new store, new write-through call, no change to the existing service shape.

**What I'd NOT do prematurely.** I would not build a generic `LedgerRepository` façade, an `IUnitOfWork` interface, or a CQRS split before there's a second write path that actually needs it. The current layering — store interface, service, route — is intentionally flat. The DB migration above doesn't require any new abstractions; it requires swapping concrete classes behind interfaces that already exist. The minute the second write path appears (refunds? cross-account transfers with a different invariant set?), the abstraction will draw itself.
