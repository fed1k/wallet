-- Exact money: DOUBLE PRECISION cannot represent most cents (0.1 + 0.2 != 0.3).
ALTER TABLE "transactions"
  ALTER COLUMN "amount" TYPE DECIMAL(18, 2) USING round("amount"::numeric, 2);

ALTER TABLE "transactions"
  ADD CONSTRAINT "transactions_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "transactions"
  ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "transactions" ADD COLUMN "idempotency_key" TEXT;
CREATE UNIQUE INDEX "transactions_idempotency_key_key" ON "transactions"("idempotency_key");

CREATE UNIQUE INDEX "users_name_key" ON "users"("name");
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");
CREATE INDEX "transactions_account_from_idx" ON "transactions"("account_from");
CREATE INDEX "transactions_account_to_idx" ON "transactions"("account_to");
CREATE INDEX "transactions_parent_id_idx" ON "transactions"("parent_id");

-- A ledger row must never silently lose its account or parent.
ALTER TABLE "accounts" DROP CONSTRAINT "accounts_user_id_fkey";
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "transactions" DROP CONSTRAINT "transactions_account_from_fkey";
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_from_fkey"
  FOREIGN KEY ("account_from") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "transactions" DROP CONSTRAINT "transactions_account_to_fkey";
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_to_fkey"
  FOREIGN KEY ("account_to") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "transactions" DROP CONSTRAINT "transactions_parent_id_fkey";
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_parent_id_fkey"
  FOREIGN KEY ("parent_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The seed inserted explicit ids, so the SERIAL sequences still start at 1.
SELECT setval(pg_get_serial_sequence('"users"', 'id'), COALESCE((SELECT MAX("id") FROM "users"), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('"accounts"', 'id'), COALESCE((SELECT MAX("id") FROM "accounts"), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('"transactions"', 'id'), COALESCE((SELECT MAX("id") FROM "transactions"), 0) + 1, false);
