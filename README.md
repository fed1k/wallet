Wallet
======

Backend for a wallet: NestJS + Prisma + PostgreSQL + GraphQL, two app
replicas behind nginx. Design rationale is in [`DECISIONS.md`](DECISIONS.md).


## Getting started

```bash
make up                 # docker compose up: db -> migrate (one-shot) -> 2 app replicas -> nginx
make up background=yes  # same, detached
make down               # stop and remove containers and volumes
```

GraphQL endpoint and sandbox: <http://localhost:3000/graphql>.
Health check: <http://localhost:3000/health>. Each response carries an
`X-Upstream` header with the replica that served it.

Local development without Docker:

```bash
cp .env.example .env    # point DATABASE_URL at a Postgres
npm ci
npx prisma migrate deploy
npm run start:dev
```


## API

Money is a `Decimal` scalar: a string with up to two decimals (`"12.50"`),
never a float. Every mutation needs a client-generated `idempotencyKey`;
repeating a request with the same key returns the original transaction
instead of moving money twice.

```graphql
mutation {
  deposit(input: { accountId: 101, amount: "100.00", idempotencyKey: "4f1c..." }) { id amount status }
}

mutation {
  withdraw(input: { accountId: 101, amount: "25.50", idempotencyKey: "9a7e..." }) { id amount }
}

mutation {
  transfer(input: { fromAccountId: 101, toAccountId: 102, amount: "10.00", idempotencyKey: "c03b..." }) {
    id accountFromId accountToId amount createdAt
  }
}
```

Errors carry `extensions.code`: `BAD_USER_INPUT`, `NOT_FOUND`,
`INSUFFICIENT_FUNDS`, `CURRENCY_MISMATCH`, `IDEMPOTENCY_CONFLICT`.


## Checks

```bash
npm run lint
npm run query:users -- http://localhost:3000/graphql            # the query below
npm run check:concurrency -- http://localhost:3000/graphql      # mutates data!
```

`check:concurrency` fires 50 parallel withdrawals at one account, 20 parallel
deposits with the same idempotency key, and 40 opposite-direction transfers
between two accounts, through whichever replicas nginx picks, then asserts
that nothing was overdrawn, duplicated or deadlocked.


## Query.user for Alice, Bob and Charlie

Executed against the seed data. Two fields are added to the query from the
task: `transactions.status`, because failed and held rows are part of an
account's history and their amounts would otherwise read as completed
movements; and `monthlyStats.currency`, because stats are per currency and
two rows of the same month would otherwise be indistinguishable.
Transaction amounts are signed from the account's point of view.

```graphql
query User($name: String!) {
  user(name: $name) {
    name
    accounts {
      currency
      balance
      available
      transactions { amount status createdAt }
    }
    monthlyStats { month currency income expense count }
  }
}
```

### Alice

```json
{
  "data": {
    "user": {
      "name": "Alice",
      "accounts": [
        {
          "currency": "USD",
          "balance": "5723.68",
          "available": "5423.68",
          "transactions": [
            {
              "amount": "-9.97",
              "status": "COMPLETED",
              "createdAt": "2026-12-01T08:00:00.000Z"
            },
            {
              "amount": "200.00",
              "status": "HELD",
              "createdAt": "2026-04-01T12:00:00.000Z"
            },
            {
              "amount": "500.00",
              "status": "COMPLETED",
              "createdAt": "2026-03-20T12:00:00.000Z"
            },
            {
              "amount": "2500.10",
              "status": "COMPLETED",
              "createdAt": "2026-03-12T09:00:00.000Z"
            },
            {
              "amount": "1000.00",
              "status": "HELD",
              "createdAt": "2026-03-10T10:00:00.000Z"
            },
            {
              "amount": "-25.00",
              "status": "FAILED",
              "createdAt": "2026-03-09T10:00:00.000Z"
            },
            {
              "amount": "-25.00",
              "status": "HELD",
              "createdAt": "2026-03-08T10:00:00.000Z"
            },
            {
              "amount": "-64.50",
              "status": "COMPLETED",
              "createdAt": "2026-03-07T10:00:00.000Z"
            },
            {
              "amount": "-80.00",
              "status": "HELD",
              "createdAt": "2026-03-06T10:00:00.000Z"
            },
            {
              "amount": "-300.00",
              "status": "HELD",
              "createdAt": "2026-03-05T10:00:00.000Z"
            },
            {
              "amount": "100.00",
              "status": "COMPLETED",
              "createdAt": "2026-02-28T22:00:00.000Z"
            },
            {
              "amount": "-1100.00",
              "status": "COMPLETED",
              "createdAt": "2026-02-20T12:00:00.000Z"
            },
            {
              "amount": "75.25",
              "status": "COMPLETED",
              "createdAt": "2026-02-15T10:00:00.000Z"
            },
            {
              "amount": "-150.00",
              "status": "FAILED",
              "createdAt": "2026-02-14T10:00:00.000Z"
            },
            {
              "amount": "-33.33",
              "status": "COMPLETED",
              "createdAt": "2026-02-12T10:00:00.000Z"
            },
            {
              "amount": "-33.33",
              "status": "COMPLETED",
              "createdAt": "2026-02-11T10:00:00.000Z"
            },
            {
              "amount": "-33.33",
              "status": "COMPLETED",
              "createdAt": "2026-02-10T10:00:00.000Z"
            },
            {
              "amount": "49.99",
              "status": "COMPLETED",
              "createdAt": "2026-02-03T11:00:00.000Z"
            },
            {
              "amount": "-12.34",
              "status": "COMPLETED",
              "createdAt": "2026-02-01T04:30:00.000Z"
            },
            {
              "amount": "0.30",
              "status": "COMPLETED",
              "createdAt": "2026-02-01T00:00:00.000Z"
            },
            {
              "amount": "-20.00",
              "status": "COMPLETED",
              "createdAt": "2026-01-31T23:59:59.999Z"
            },
            {
              "amount": "50.00",
              "status": "COMPLETED",
              "createdAt": "2026-01-25T11:00:00.000Z"
            },
            {
              "amount": "-199.99",
              "status": "COMPLETED",
              "createdAt": "2026-01-20T14:00:00.000Z"
            },
            {
              "amount": "2500.10",
              "status": "COMPLETED",
              "createdAt": "2026-01-15T09:00:00.000Z"
            },
            {
              "amount": "-1000.00",
              "status": "COMPLETED",
              "createdAt": "2026-01-10T12:00:00.000Z"
            },
            {
              "amount": "-45.67",
              "status": "COMPLETED",
              "createdAt": "2026-01-06T03:00:00.000Z"
            },
            {
              "amount": "-45.67",
              "status": "HELD",
              "createdAt": "2026-01-05T18:00:00.000Z"
            },
            {
              "amount": "0.20",
              "status": "COMPLETED",
              "createdAt": "2026-01-02T10:05:00.000Z"
            },
            {
              "amount": "0.10",
              "status": "COMPLETED",
              "createdAt": "2026-01-02T10:00:00.000Z"
            },
            {
              "amount": "2500.10",
              "status": "COMPLETED",
              "createdAt": "2025-12-15T09:00:00.000Z"
            }
          ]
        },
        {
          "currency": "USD",
          "balance": "501.23",
          "available": "301.23",
          "transactions": [
            {
              "amount": "-200.00",
              "status": "HELD",
              "createdAt": "2026-04-01T12:00:00.000Z"
            },
            {
              "amount": "-500.00",
              "status": "COMPLETED",
              "createdAt": "2026-03-20T12:00:00.000Z"
            },
            {
              "amount": "1.23",
              "status": "COMPLETED",
              "createdAt": "2026-02-01T00:00:01.000Z"
            },
            {
              "amount": "1000.00",
              "status": "COMPLETED",
              "createdAt": "2026-01-10T12:00:00.000Z"
            }
          ]
        },
        {
          "currency": "EUR",
          "balance": "972.62",
          "available": "972.62",
          "transactions": [
            {
              "amount": "-500.00",
              "status": "FAILED",
              "createdAt": "2026-04-02T10:00:00.000Z"
            },
            {
              "amount": "-0.10",
              "status": "COMPLETED",
              "createdAt": "2026-03-26T10:00:00.000Z"
            },
            {
              "amount": "0.70",
              "status": "COMPLETED",
              "createdAt": "2026-03-25T10:00:00.000Z"
            },
            {
              "amount": "19.99",
              "status": "COMPLETED",
              "createdAt": "2026-03-03T10:00:00.000Z"
            },
            {
              "amount": "-19.99",
              "status": "COMPLETED",
              "createdAt": "2026-02-24T10:00:00.000Z"
            },
            {
              "amount": "-19.99",
              "status": "COMPLETED",
              "createdAt": "2026-02-23T10:00:00.000Z"
            },
            {
              "amount": "-19.99",
              "status": "COMPLETED",
              "createdAt": "2026-02-22T10:00:00.000Z"
            },
            {
              "amount": "1012.00",
              "status": "COMPLETED",
              "createdAt": "2026-02-20T12:00:00.000Z"
            }
          ]
        },
        {
          "currency": "GBP",
          "balance": "0.00",
          "available": "0.00",
          "transactions": []
        }
      ],
      "monthlyStats": [
        {
          "month": "2025-12",
          "currency": "USD",
          "income": "2500.10",
          "expense": "0.00",
          "count": 1
        },
        {
          "month": "2026-01",
          "currency": "USD",
          "income": "2550.40",
          "expense": "265.66",
          "count": 7
        },
        {
          "month": "2026-02",
          "currency": "EUR",
          "income": "1012.00",
          "expense": "59.97",
          "count": 4
        },
        {
          "month": "2026-02",
          "currency": "USD",
          "income": "226.77",
          "expense": "1212.33",
          "count": 10
        },
        {
          "month": "2026-03",
          "currency": "EUR",
          "income": "20.69",
          "expense": "0.10",
          "count": 3
        },
        {
          "month": "2026-03",
          "currency": "USD",
          "income": "2500.10",
          "expense": "64.50",
          "count": 2
        },
        {
          "month": "2026-12",
          "currency": "USD",
          "income": "0.00",
          "expense": "9.97",
          "count": 1
        }
      ]
    }
  }
}
```

### Bob

```json
{
  "data": {
    "user": {
      "name": "Bob",
      "accounts": [
        {
          "currency": "USD",
          "balance": "620.57",
          "available": "560.57",
          "transactions": [
            {
              "amount": "-400.00",
              "status": "COMPLETED",
              "createdAt": "2026-04-20T10:00:00.000Z"
            },
            {
              "amount": "400.00",
              "status": "COMPLETED",
              "createdAt": "2026-04-05T10:00:00.000Z"
            },
            {
              "amount": "10.00",
              "status": "COMPLETED",
              "createdAt": "2026-03-19T10:00:00.000Z"
            },
            {
              "amount": "-60.00",
              "status": "HELD",
              "createdAt": "2026-03-18T10:00:00.000Z"
            },
            {
              "amount": "-0.10",
              "status": "COMPLETED",
              "createdAt": "2026-03-17T10:00:00.000Z"
            },
            {
              "amount": "-0.10",
              "status": "COMPLETED",
              "createdAt": "2026-03-16T10:00:00.000Z"
            },
            {
              "amount": "-0.10",
              "status": "COMPLETED",
              "createdAt": "2026-03-15T10:00:00.000Z"
            },
            {
              "amount": "-400.00",
              "status": "COMPLETED",
              "createdAt": "2026-03-10T10:00:00.000Z"
            },
            {
              "amount": "-88.88",
              "status": "COMPLETED",
              "createdAt": "2026-03-01T07:59:59.999Z"
            },
            {
              "amount": "-500.00",
              "status": "COMPLETED",
              "createdAt": "2026-02-18T12:00:00.000Z"
            },
            {
              "amount": "-75.25",
              "status": "COMPLETED",
              "createdAt": "2026-02-15T10:00:00.000Z"
            },
            {
              "amount": "150.00",
              "status": "FAILED",
              "createdAt": "2026-02-14T10:00:00.000Z"
            },
            {
              "amount": "125.00",
              "status": "COMPLETED",
              "createdAt": "2026-02-02T10:00:00.000Z"
            },
            {
              "amount": "-250.00",
              "status": "COMPLETED",
              "createdAt": "2026-01-20T10:00:00.000Z"
            },
            {
              "amount": "1800.00",
              "status": "COMPLETED",
              "createdAt": "2026-01-15T09:00:00.000Z"
            }
          ]
        },
        {
          "currency": "EUR",
          "balance": "309.40",
          "available": "309.40",
          "transactions": [
            {
              "amount": "0.10",
              "status": "COMPLETED",
              "createdAt": "2026-03-26T10:00:00.000Z"
            },
            {
              "amount": "-0.70",
              "status": "COMPLETED",
              "createdAt": "2026-03-25T10:00:00.000Z"
            },
            {
              "amount": "50.00",
              "status": "COMPLETED",
              "createdAt": "2026-03-01T10:00:00.000Z"
            },
            {
              "amount": "-200.00",
              "status": "COMPLETED",
              "createdAt": "2026-02-19T10:00:00.000Z"
            },
            {
              "amount": "460.00",
              "status": "COMPLETED",
              "createdAt": "2026-02-18T12:00:00.000Z"
            }
          ]
        },
        {
          "currency": "EUR",
          "balance": "150.00",
          "available": "116.67",
          "transactions": [
            {
              "amount": "100.00",
              "status": "FAILED",
              "createdAt": "2026-03-04T10:00:00.000Z"
            },
            {
              "amount": "-33.33",
              "status": "HELD",
              "createdAt": "2026-03-02T10:00:00.000Z"
            },
            {
              "amount": "-50.00",
              "status": "COMPLETED",
              "createdAt": "2026-03-01T10:00:00.000Z"
            },
            {
              "amount": "200.00",
              "status": "COMPLETED",
              "createdAt": "2026-02-19T10:00:00.000Z"
            }
          ]
        }
      ],
      "monthlyStats": [
        {
          "month": "2026-01",
          "currency": "USD",
          "income": "1800.00",
          "expense": "250.00",
          "count": 2
        },
        {
          "month": "2026-02",
          "currency": "EUR",
          "income": "460.00",
          "expense": "0.00",
          "count": 1
        },
        {
          "month": "2026-02",
          "currency": "USD",
          "income": "125.00",
          "expense": "575.25",
          "count": 3
        },
        {
          "month": "2026-03",
          "currency": "EUR",
          "income": "0.10",
          "expense": "0.70",
          "count": 2
        },
        {
          "month": "2026-03",
          "currency": "USD",
          "income": "10.00",
          "expense": "489.18",
          "count": 6
        },
        {
          "month": "2026-04",
          "currency": "USD",
          "income": "400.00",
          "expense": "400.00",
          "count": 2
        }
      ]
    }
  }
}
```

### Charlie

```json
{
  "data": {
    "user": {
      "name": "Charlie",
      "accounts": [
        {
          "currency": "USD",
          "balance": "1047.23",
          "available": "1047.23",
          "transactions": [
            {
              "amount": "-5000.00",
              "status": "FAILED",
              "createdAt": "2026-03-03T10:00:00.000Z"
            },
            {
              "amount": "120.00",
              "status": "COMPLETED",
              "createdAt": "2026-03-02T10:00:00.000Z"
            },
            {
              "amount": "-120.00",
              "status": "COMPLETED",
              "createdAt": "2026-02-06T10:00:00.000Z"
            },
            {
              "amount": "-120.00",
              "status": "HELD",
              "createdAt": "2026-02-05T10:00:00.000Z"
            },
            {
              "amount": "-125.00",
              "status": "COMPLETED",
              "createdAt": "2026-02-02T10:00:00.000Z"
            },
            {
              "amount": "-77.77",
              "status": "COMPLETED",
              "createdAt": "2026-01-22T10:00:00.000Z"
            },
            {
              "amount": "250.00",
              "status": "COMPLETED",
              "createdAt": "2026-01-20T10:00:00.000Z"
            },
            {
              "amount": "1000.00",
              "status": "COMPLETED",
              "createdAt": "2026-01-01T01:00:00.000Z"
            }
          ]
        },
        {
          "currency": "GBP",
          "balance": "0.00",
          "available": "0.00",
          "transactions": [
            {
              "amount": "300.00",
              "status": "FAILED",
              "createdAt": "2026-03-05T10:00:00.000Z"
            },
            {
              "amount": "300.00",
              "status": "HELD",
              "createdAt": "2026-03-04T10:00:00.000Z"
            }
          ]
        }
      ],
      "monthlyStats": [
        {
          "month": "2026-01",
          "currency": "USD",
          "income": "1250.00",
          "expense": "77.77",
          "count": 3
        },
        {
          "month": "2026-02",
          "currency": "USD",
          "income": "0.00",
          "expense": "245.00",
          "count": 2
        },
        {
          "month": "2026-03",
          "currency": "USD",
          "income": "120.00",
          "expense": "0.00",
          "count": 1
        }
      ]
    }
  }
}
```
