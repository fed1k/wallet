import { Prisma } from '../generated/prisma/client.js';

export interface BalanceRow {
  id: number;
  balance: string;
  available: string;
}

/**
 * balance   = completed incoming - completed outgoing.
 * available = balance - outgoing holds that have no settling child yet
 *             (a COMPLETED or FAILED row whose parent_id points at the hold).
 */
export function balancesSql(accountIds: number[]): Prisma.Sql {
  return Prisma.sql`
    SELECT a.id,
           (cr.total - dr.total)::numeric(18, 2)::text           AS balance,
           (cr.total - dr.total - h.total)::numeric(18, 2)::text AS available
    FROM accounts a
    CROSS JOIN LATERAL (
      SELECT COALESCE(SUM(t.amount), 0) AS total FROM transactions t
      WHERE t.account_to = a.id AND t.status = 'COMPLETED'
    ) cr
    CROSS JOIN LATERAL (
      SELECT COALESCE(SUM(t.amount), 0) AS total FROM transactions t
      WHERE t.account_from = a.id AND t.status = 'COMPLETED'
    ) dr
    CROSS JOIN LATERAL (
      SELECT COALESCE(SUM(t.amount), 0) AS total FROM transactions t
      WHERE t.account_from = a.id AND t.status = 'HELD'
        AND NOT EXISTS (SELECT 1 FROM transactions c WHERE c.parent_id = t.id)
    ) h
    WHERE a.id = ANY(${accountIds}::int[])`;
}

export interface MonthlyStatRow {
  user_id: number;
  month: string;
  currency: string;
  income: string;
  expense: string;
  count: number;
}

/**
 * Completed money that crossed the user's boundary, per UTC month and currency.
 * Transfers between the user's own accounts are neither income nor expense.
 */
export function monthlyStatsSql(userIds: number[]): Prisma.Sql {
  return Prisma.sql`
    WITH flows AS (
      SELECT a.user_id, t.created_at, a.currency, t.amount AS income, 0::numeric AS expense
      FROM transactions t
      JOIN accounts a ON a.id = t.account_to
      LEFT JOIN accounts src ON src.id = t.account_from
      WHERE t.status = 'COMPLETED' AND a.user_id = ANY(${userIds}::int[])
        AND src.user_id IS DISTINCT FROM a.user_id
      UNION ALL
      SELECT a.user_id, t.created_at, a.currency, 0::numeric, t.amount
      FROM transactions t
      JOIN accounts a ON a.id = t.account_from
      LEFT JOIN accounts dst ON dst.id = t.account_to
      WHERE t.status = 'COMPLETED' AND a.user_id = ANY(${userIds}::int[])
        AND dst.user_id IS DISTINCT FROM a.user_id
    )
    SELECT user_id,
           to_char(date_trunc('month', created_at AT TIME ZONE 'UTC'), 'YYYY-MM') AS month,
           currency,
           SUM(income)::numeric(18, 2)::text  AS income,
           SUM(expense)::numeric(18, 2)::text AS expense,
           COUNT(*)::int                      AS count
    FROM flows
    GROUP BY user_id, month, currency
    ORDER BY month, currency`;
}
