# Decisions

Why this project is built the way it is, in the owner's own words.


## Money type

Chosen: `amount` is `DECIMAL(18, 2)` (migration `20261214000000_ledger_hardening`,
`prisma/schema.prisma`), returned through the `Decimal` GraphQL scalar as a
string with two decimals (`src/common/decimal.scalar.ts`); all sums are done
in SQL.

Money has to be exact, and a double cannot store most cents: `0.1 + 0.2` is
`0.30000000000000004`. The seed even contains 0.10, 0.20 and 0.30 deposits on
the same account. `DECIMAL(18, 2)` stores exactly what was written, and
Postgres sums it exactly, so I do all arithmetic in SQL and never convert an
amount to a JS `number`.

On the API side the amount is a string. A GraphQL `Float` is a JSON number,
so the README output would show `2500.1` instead of `2500.10` and `0` instead
of `0.00`, and every client would parse it back into a float. Sums computed
in floats could also print as `...99999999` tails. Input is a string too,
validated to at most 16 integer digits and 2 decimals (the same limits as
the column), so `"0.001"` or `1e20` is rejected before it reaches the
database.

I would revisit this if the system needed currencies with more than two
decimals (e.g. crypto); then the scale would go per currency.


## Primary keys and seed data

Chosen: `SERIAL` ids kept; the hardening migration moves every sequence past
the seeded `MAX(id)` with `setval`.

The data migration inserts explicit ids (transactions 1–70, accounts up to
1001), and explicit ids do not advance a `SERIAL` sequence. The first insert
after the seed would get `id = 1` and fail with a duplicate key on
`transactions_pkey`, so the very first deposit would error out.

I fixed it in a new migration with `setval(pg_get_serial_sequence(...),
MAX(id) + 1, false)` for all three tables instead of editing the seed
migration, because an applied migration must not change (Prisma checks its
checksum). I kept `SERIAL` because changing primary key types on a
seeded table is a bigger migration than the task needs. For a public API I
would rather expose UUIDs, so ids cannot be enumerated.


## Balance and available

Chosen: balance = completed incoming − completed outgoing; available =
balance − outgoing `HELD` rows that have no child row (`parent_id`) yet;
incoming holds and `FAILED` rows count towards neither
(`src/wallet/ledger.sql.ts`, `balancesSql`).

I read the data as a ledger where `parent_id` links a row to the row it
resolves:

- A `HELD` row is reserved money. When it gets a child (`COMPLETED` or
  `FAILED` with `parent_id` = the hold) the hold is settled, and only the
  child matters from then on.
- A `COMPLETED` row whose parent is also `COMPLETED` is a refund or a
  reversal: it is a real money movement and counts like any other.
- `FAILED` rows never moved money.

Examples on Alice's account 101:

- tx 4 holds 45.67, tx 5 completes it: only tx 5 is in the balance.
- tx 23 holds 80.00, tx 24 settles it for 64.50: 64.50 is charged and the
  hold is released.
- tx 25 holds 25.00, tx 26 fails it: nothing is charged.
- tx 22 holds 300.00 with no child: it is still open, so balance is 5723.68
  but available is 5423.68.
- tx 27 is an incoming hold of 1000.00: not counted at all. Money that may
  arrive is not spendable yet.


## Monthly stats

Chosen: months cut in UTC; income/expense = completed transactions crossing
the user's boundary (own-account transfers excluded, refunds counted as
income in the month they happen); one row per month and currency, never
summed across currencies (`src/wallet/ledger.sql.ts`, `monthlyStatsSql`).

- **Time zone:** UTC, because users have no time zone in the schema and the
  server's own zone must not change the result. The seed tests the edge:
  tx 10 (`2026-01-31 23:59:59.999+00`) is January, tx 11
  (`2026-01-31 23:30-05`, which is 04:30 UTC on Feb 1) is February. With a
  user time zone column I would cut months in that zone.
- **Own-account transfers** (tx 6, 101 → 102) are neither income nor expense:
  the user's money did not change, only its pocket.
- **Refunds and chargebacks** are counted as they happened: a refund is
  income in the month it arrived (tx 9, 13, 21 refund tx 8), a reversal is an
  expense (Bob in April: 400.00 refunded by tx 52, then taken back by tx 53,
  so income 400.00 and expense 400.00). The alternative is netting refunds
  against the original expense, but that rewrites past months and can make
  an expense negative.
- **Currencies:** amounts in USD and EUR cannot be added without exchange
  rates, so stats are grouped by month *and* currency, and `MonthlyStat`
  has a `currency` field. That is why the README query asks for it.
- Only `COMPLETED` rows count; `count` is the number of rows that made up
  the income and expense.


## Mutations and concurrency

Chosen: each mutation is one database transaction that takes
`SELECT ... FOR UPDATE` row locks on the involved accounts in ascending id
order, re-checks `available` under the lock, then inserts a `COMPLETED` row
(`src/wallet/wallet.service.ts`). No in-process locks or caches.

The race is "check balance, then insert": two withdrawals on different
replicas can both see enough money and both insert. The lock has to live
where both replicas meet, which is Postgres. `FOR UPDATE` on the account row
makes the second request wait until the first commits; then its balance
query (a new snapshot under READ COMMITTED) sees the first withdrawal.

- Locks are taken in ascending account id order, so A → B and B → A
  transfers at the same time cannot deadlock.
- The template's in-process promise chain only serializes inside one Node
  process; nginx balances round-robin, so it gives no protection with two
  replicas. Its in-memory balance cache would serve stale balances for the
  same reason.
- I did not use `SERIALIZABLE`: it is also correct, but it resolves
  conflicts by aborting transactions, so every client would need retry
  logic. A row lock just queues them.

`scripts/concurrency-check.mjs` checks this through both replicas: 50
parallel withdrawals of 100.00 from 999.99 produce exactly 9 successes, and
40 opposite transfers between two accounts finish with no deadlock and the
same total.


## Nested data in GraphQL

Chosen: `@ResolveField` resolvers backed by per-request DataLoaders
(`src/wallet/wallet.loaders.ts`): user, accounts, balances (one SQL for all
accounts) and monthly stats are one query each; transactions are one more
query only when requested.

Each field is resolved only if the client asks for it, and DataLoader
batches all loads of one request into a single `WHERE ... = ANY(...)` query,
so there is no N+1. Loaders are created per request so their cache never
mixes data between requests.

For the README query without transactions, the database sees 4 queries:

1. `users` by name;
2. `accounts` of that user;
3. balance and available of all those accounts in one statement;
4. monthly stats of that user.

Adding `transactions` adds one query for all accounts. I did not load the
whole aggregate with one Prisma `include` as the template suggested: that
pulls every transaction row on every request, even for a balance check, and
moves money arithmetic into JS.


## Database initialization

Chosen: a one-shot `migrate` service in `docker-compose.yml` (Dockerfile
target `migrate`) runs `prisma migrate deploy`; app replicas start only after
it completes successfully and never run migrations themselves.

If every replica ran `migrate deploy` on start, two replicas would start
migrating at the same moment. Prisma takes an advisory lock, so they would
take turns rather than corrupt the schema, but app start-up would still be
tied to migrations: a failing migration would crash-loop every replica, and
scaling to 10 replicas means 10 migration runs.

With a separate job, migrations run exactly once per deploy and the app
starts only on success (`service_completed_successfully`). In Kubernetes the
same job becomes a Helm `pre-install,pre-upgrade` hook Job.


## Dockerfile

Chosen: multi-stage `node:24-alpine` build (`Dockerfile`): `runtime` holds
only `dist/` and production `node_modules`, runs as `node`, with a
`/health` healthcheck; the Prisma CLI lives only in the `migrate` target.

- `deps` installs from the lockfile with `npm ci`, which also generates the
  Prisma client inside the image, so the client always matches the schema
  that is built.
- `build` compiles and prunes dev dependencies.
- `runtime` copies only what the app needs to run: no sources, no
  TypeScript, no Prisma CLI. It runs as the unprivileged `node` user, and
  its healthcheck calls `/health`, which also checks the database.
- `migrate` keeps the full toolchain, but it is a short-lived job, not a
  long-running service.
- `.dockerignore` keeps the host's `node_modules`, `.env` and `.git` out of
  the build context.

Image size: [fill in after `make up`: `docker image ls`]. Start time:
[fill in: time from container start to the "Listening on" log line].


## Template conventions

Chosen: kept strict TypeScript, English, lint, commit format and this file's
owner blocks. Replaced: float amounts, in-process account locks and balance
cache (`wallet` skill), migrations on every replica start and single-stage
image (`docker` skill), committed generated client (`prisma` skill),
whole-aggregate loading and `numberScalarMode: 'integer'` (`nestjs-graphql`
skill), port 3917 (`nestjs` skill, nginx targets 3000). Not adopted:
microservices + CQRS layout (`architecture` skill). Also fixed: lockfile out
of sync with `package.json`, `--abort-on-container-exit` in the Makefile.

Kept: strict TypeScript, English everywhere, lint before commit, the commit
message format, migrations for schema and data changes.

Changed or removed, each because it breaks correctness:

- **Float money** (`wallet`): inexact, see "Money type".
- **In-process locks and a 30 s balance cache** (`wallet`): they rely on
  sticky sessions that `nginx.conf` does not have, so with two replicas they
  allow overdrafts and stale balances.
- **Migrations in every replica's start command** (`docker`): see
  "Database initialization". Installing `make` in the image is not needed by
  anything, so I left it out.
- **Committing the generated client** (`prisma`): generated code in git
  drifts from the schema; it is generated in the image instead.
- **One `include` for the whole aggregate and `numberScalarMode: 'integer'`**
  (`nestjs-graphql`): over-fetching, and money as `Int`.
- **Port 3917** (`nestjs`): nginx and compose use 3000; one port everywhere.
- **Microservices + CQRS** (`architecture`): a gateway and two services with
  TCP transport for three mutations and one query is a lot of moving parts
  with no benefit at this size, and a transfer across services would lose
  the single database transaction that makes it safe.

Other template bugs fixed: `package-lock.json` out of sync (`npm ci` failed),
`--abort-on-container-exit` in the Makefile (it would stop the whole stack
when the migrate job exits), SERIAL sequences behind the seed, `SET NULL`
foreign keys on ledger rows, no indexes on foreign keys.


## Idempotency

Chosen: every mutation requires `idempotencyKey`, stored in a unique column
`transactions.idempotency_key`; a repeat with the same parameters returns the
original row, with different parameters fails with `IDEMPOTENCY_CONFLICT`
(`src/wallet/wallet.service.ts`).

A client that times out cannot know whether its transfer happened. If it
retries without a key, money can move twice. With a key, the retry returns
the original transaction. The key is checked under the account lock, and the
unique index is the final guard when the same key races in on two replicas.
20 parallel deposits with one key create exactly one row in the concurrency
check. The key is required rather than optional, because an optional key is
the one that gets forgotten.


## Time zone of database sessions

Chosen: every connection sets `TimeZone=UTC` (`src/prisma/prisma.service.ts`).

I found this while testing against a local Postgres running in my own time
zone: the Prisma pg adapter returned `timestamptz` values shifted by the
offset (08:00Z came back as 13:00Z). Docker's Postgres runs in UTC, so it
would have hidden the bug there. Fixing the session time zone makes results
independent of the server's configuration.


## What I delegated

Chosen: results checked against the
seed data and with the concurrency script.

I read the template, found its bugs, and wrote the code,
the migration, the Docker setup, the README and a first draft of this file.

What was checked, and how:

- balances of Alice's and Bob's main accounts recomputed by hand from the
  seed rows and compared with the API output;
- monthly stats checked on the UTC boundary rows (tx 10, 11, 58);
- `prisma migrate diff` shows no drift between the schema and the migrations;
- `scripts/concurrency-check.mjs` run against two app instances sharing one
  database;
