// Fires concurrent mutations at one or more app URLs and checks ledger invariants.
// Usage: node scripts/concurrency-check.mjs http://localhost:3000/graphql [more urls...]
// Mutates data: run it against a throwaway database.
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';

const urls = process.argv.slice(2);
if (urls.length === 0) urls.push('http://localhost:3000/graphql');
let rr = 0;

async function gql(query, variables) {
  const url = urls[rr++ % urls.length];
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
}

const MOVE = (name) => `mutation($input: ${name[0].toUpperCase() + name.slice(1)}Input!) {
  ${name}(input: $input) { id amount }
}`;
const ACCOUNTS = `query($name: String!) { user(name: $name) { accounts { balance available } } }`;

async function accountOf(name) {
  const r = await gql(ACCOUNTS, { name });
  return r.data.user.accounts[0];
}

// 1. Overdraft: Alice Jr has one USD account (1001). Drain it with 50 parallel withdrawals.
const before = await accountOf('Alice Jr');
const amount = '100.00';
const results = await Promise.all(
  Array.from({ length: 50 }, () =>
    gql(MOVE('withdraw'), { input: { accountId: 1001, amount, idempotencyKey: randomUUID() } }),
  ),
);
const ok = results.filter((r) => r.data?.withdraw).length;
const insufficient = results.filter((r) => r.errors?.[0]?.extensions?.code === 'INSUFFICIENT_FUNDS').length;
const after = await accountOf('Alice Jr');
const expectedOk = Math.floor(Number(before.available) / 100);
console.log(`withdraw x50: ${ok} succeeded, ${insufficient} rejected; available ${before.available} -> ${after.available}`);
assert.equal(ok, expectedOk);
assert.equal(ok + insufficient, 50);
assert.ok(Number(after.available) >= 0);

// 2. Idempotency: the same key sent 20 times in parallel creates exactly one row.
const key = randomUUID();
const dup = await Promise.all(
  Array.from({ length: 20 }, () =>
    gql(MOVE('deposit'), { input: { accountId: 1001, amount: '5.00', idempotencyKey: key } }),
  ),
);
const ids = new Set(dup.map((r) => r.data?.deposit?.id));
console.log(`deposit x20 same key: ids=${[...ids].join(',')}`);
assert.equal(ids.size, 1);
assert.ok(![...ids].includes(undefined));

// 3. Reusing a key for a different operation is rejected.
const conflict = await gql(MOVE('deposit'), { input: { accountId: 1001, amount: '6.00', idempotencyKey: key } });
assert.equal(conflict.errors?.[0]?.extensions?.code, 'IDEMPOTENCY_CONFLICT');

// 4. Deadlock: opposite transfers between Bob's two EUR accounts at the same time.
const bobBefore = (await gql(`{ user(name: "Bob") { accounts { balance } } }`)).data.user.accounts;
const transfers = await Promise.all(
  Array.from({ length: 40 }, (_, i) =>
    gql(MOVE('transfer'), {
      input: {
        fromAccountId: i % 2 ? 202 : 203,
        toAccountId: i % 2 ? 203 : 202,
        amount: '1.00',
        idempotencyKey: randomUUID(),
      },
    }),
  ),
);
const errors = transfers.filter((r) => r.errors).map((r) => r.errors[0].message);
const bobAfter = (await gql(`{ user(name: "Bob") { accounts { balance } } }`)).data.user.accounts;
console.log(`opposite transfers x40: ${40 - errors.length} ok, errors: ${JSON.stringify([...new Set(errors)])}`);
assert.equal(errors.length, 0);
const total = (accs) => accs.slice(1).reduce((s, a) => s + Math.round(Number(a.balance) * 100), 0);
assert.equal(total(bobAfter), total(bobBefore));

// 5. Validation.
const bad = await gql(MOVE('deposit'), { input: { accountId: 1001, amount: '0.001', idempotencyKey: randomUUID() } });
assert.ok(bad.errors);
const fx = await gql(MOVE('transfer'), { input: { fromAccountId: 101, toAccountId: 103, amount: '1.00', idempotencyKey: randomUUID() } });
assert.equal(fx.errors?.[0]?.extensions?.code, 'CURRENCY_MISMATCH');

console.log('all checks passed');
