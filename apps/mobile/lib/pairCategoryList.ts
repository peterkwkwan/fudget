/**
 * Pair Stats category list: itemize both partners' transactions by default.
 * Partner rows stay online-only (never written to SQLite).
 */
import type { TransactionType } from '@/constants/categories';

import type { Transaction } from './transactionModel';

export const PARTNER_CATEGORY_ROW_ID = 'partner-category-total';

export type PartnerCategoryTotal = {
  sum: number;
  count: number;
};

export type CategoryListEntry =
  | {
      kind: 'transaction';
      transaction: Transaction;
      /** Shown in the meta line (partner display name). */
      ownerLabel?: string | null;
      /** Partner rows are view-only — no edit navigation. */
      readOnly?: boolean;
    }
  | {
      kind: 'partner';
      id: typeof PARTNER_CATEGORY_ROW_ID;
      /** Single line: "{Name} · {category} total". */
      label: string;
      sum: number;
      type: TransactionType;
    };

export function partnerDisplayLabel(
  name: string | null | undefined
): string {
  const trimmed = name?.trim();
  return trimmed ? trimmed : 'Partner';
}

/** Visible partner-row label. Amount is rendered separately, same list. */
export function partnerCategoryRowLabel(
  partnerName: string | null | undefined,
  category: string
): string {
  return `${partnerDisplayLabel(partnerName)} · ${category} total`;
}

export function parsePartnerCategoryTotal(
  row: { sum?: unknown; count?: unknown } | null | undefined
): PartnerCategoryTotal {
  const sum = Number(row?.sum ?? 0);
  const count = Number(row?.count ?? 0);
  return {
    sum: Number.isFinite(sum) ? sum : 0,
    count: Number.isFinite(count) ? count : 0,
  };
}

/** True when the partner contributed at least one included transaction. */
export function partnerCategoryHasActivity(
  total: PartnerCategoryTotal | null | undefined
): boolean {
  if (!total) return false;
  return total.count > 0 || total.sum !== 0;
}

function occurredMs(txn: Transaction): number {
  const ms = new Date(txn.occurred_at).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

function createdMs(txn: Transaction): number {
  const ms = new Date(txn.created_at).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * Merge own + partner itemized rows, newest first.
 * When `partnerTransactions` is set (including empty), that is the Pair
 * default — no aggregate partner total row.
 * Legacy: omit `partnerTransactions` and pass `partnerTotal` for one total row.
 */
export function buildCategoryDrilldownEntries(params: {
  transactions: Transaction[];
  type: TransactionType;
  category: string;
  partnerName?: string | null;
  partnerTransactions?: Transaction[] | null;
  partnerTotal?: PartnerCategoryTotal | null;
}): CategoryListEntry[] {
  if (params.partnerTransactions != null) {
    const partnerName = partnerDisplayLabel(params.partnerName);
    const own: CategoryListEntry[] = params.transactions.map((transaction) => ({
      kind: 'transaction',
      transaction,
    }));
    const partner: CategoryListEntry[] = params.partnerTransactions.map(
      (transaction) => ({
        kind: 'transaction',
        transaction,
        ownerLabel: partnerName,
        readOnly: true,
      })
    );
    return [...own, ...partner].sort((a, b) => {
      if (a.kind !== 'transaction' || b.kind !== 'transaction') return 0;
      const byOccurred =
        occurredMs(b.transaction) - occurredMs(a.transaction);
      if (byOccurred !== 0) return byOccurred;
      return createdMs(b.transaction) - createdMs(a.transaction);
    });
  }

  const own: CategoryListEntry[] = params.transactions.map((transaction) => ({
    kind: 'transaction',
    transaction,
  }));

  const partnerTotal = params.partnerTotal;
  if (!partnerTotal || !partnerCategoryHasActivity(partnerTotal)) {
    return own;
  }

  const partner: CategoryListEntry = {
    kind: 'partner',
    id: PARTNER_CATEGORY_ROW_ID,
    label: partnerCategoryRowLabel(params.partnerName, params.category),
    sum: partnerTotal.sum,
    type: params.type,
  };

  return [partner, ...own];
}
