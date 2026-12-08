/**
 * Pair category drill-down: own + partner itemized rows by default.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Transaction } from './transactionModel.ts';
import {
  PARTNER_CATEGORY_ROW_ID,
  buildCategoryDrilldownEntries,
  parsePartnerCategoryTotal,
  partnerCategoryRowLabel,
} from './pairCategoryList.ts';

function txn(
  partial: Partial<Transaction> &
    Pick<Transaction, 'id' | 'amount' | 'category' | 'occurred_at'>
): Transaction {
  return {
    user_id: 'user-self',
    type: 'expense',
    note: partial.note ?? 'lunch',
    currency: 'HKD',
    recurring_series_id: null,
    occurrence_key: null,
    vehicle_id: null,
    transfer_to_vehicle_id: null,
    deleted_at: null,
    created_at: partial.occurred_at,
    updated_at: partial.occurred_at,
    ...partial,
  };
}

describe('partnerCategoryRowLabel', () => {
  it('labels the row as partner name, category, and total', () => {
    assert.equal(
      partnerCategoryRowLabel('Alex', 'Groceries'),
      'Alex · Groceries total'
    );
  });

  it('falls back when the partner has no display name', () => {
    assert.equal(
      partnerCategoryRowLabel('  ', 'Rent'),
      'Partner · Rent total'
    );
    assert.equal(
      partnerCategoryRowLabel(null, 'Salary'),
      'Partner · Salary total'
    );
  });
});

describe('parsePartnerCategoryTotal', () => {
  it('coerces numeric strings and blanks', () => {
    assert.deepEqual(
      parsePartnerCategoryTotal({ sum: '40.5', count: '2' }),
      { sum: 40.5, count: 2 }
    );
    assert.deepEqual(parsePartnerCategoryTotal(undefined), {
      sum: 0,
      count: 0,
    });
  });
});

describe('buildCategoryDrilldownEntries', () => {
  const older = txn({
    id: 'own-old',
    amount: 12,
    category: 'Groceries',
    occurred_at: '2026-11-01T00:00:00.000Z',
  });
  const newer = txn({
    id: 'own-new',
    amount: 8,
    category: 'Groceries',
    occurred_at: '2026-11-03T00:00:00.000Z',
    note: 'market',
  });
  const partnerOlder = txn({
    id: 'partner-old',
    user_id: 'user-partner',
    amount: 20,
    category: 'Groceries',
    occurred_at: '2026-11-02T00:00:00.000Z',
    note: 'partner shop',
  });
  const partnerNewer = txn({
    id: 'partner-new',
    user_id: 'user-partner',
    amount: 5,
    category: 'Groceries',
    occurred_at: '2026-11-04T00:00:00.000Z',
  });

  it('merges own and partner rows newest first by default', () => {
    const entries = buildCategoryDrilldownEntries({
      transactions: [newer, older],
      type: 'expense',
      category: 'Groceries',
      partnerName: '  Alex  ',
      partnerTransactions: [partnerNewer, partnerOlder],
    });
    assert.deepEqual(
      entries.map((entry) => {
        if (entry.kind !== 'transaction') return entry.kind;
        return {
          id: entry.transaction.id,
          owner: entry.ownerLabel ?? null,
          readOnly: Boolean(entry.readOnly),
        };
      }),
      [
        { id: 'partner-new', owner: 'Alex', readOnly: true },
        { id: 'own-new', owner: null, readOnly: false },
        { id: 'partner-old', owner: 'Alex', readOnly: true },
        { id: 'own-old', owner: null, readOnly: false },
      ]
    );
  });

  it('keeps own-only when partnerTransactions is null', () => {
    const entries = buildCategoryDrilldownEntries({
      transactions: [newer, older],
      type: 'expense',
      category: 'Groceries',
      partnerName: 'Alex',
      partnerTransactions: null,
    });
    assert.deepEqual(
      entries.map((entry) =>
        entry.kind === 'transaction' ? entry.transaction.id : entry.kind
      ),
      ['own-new', 'own-old']
    );
  });

  it('can be only partner rows when you have nothing in the category', () => {
    const entries = buildCategoryDrilldownEntries({
      transactions: [],
      type: 'expense',
      category: 'Groceries',
      partnerName: null,
      partnerTransactions: [partnerNewer],
    });
    assert.equal(entries.length, 1);
    assert.equal(entries[0]?.kind, 'transaction');
    if (entries[0]?.kind === 'transaction') {
      assert.equal(entries[0].transaction.id, 'partner-new');
      assert.equal(entries[0].ownerLabel, 'Partner');
      assert.equal(entries[0].readOnly, true);
    }
  });

  it('still supports the legacy aggregate partner total row', () => {
    const entries = buildCategoryDrilldownEntries({
      transactions: [newer, older],
      type: 'expense',
      category: 'Groceries',
      partnerName: 'Alex',
      partnerTotal: { sum: 40, count: 3 },
    });
    assert.equal(entries[0]?.kind, 'partner');
    if (entries[0]?.kind !== 'partner') return;
    assert.equal(entries[0].id, PARTNER_CATEGORY_ROW_ID);
    assert.equal(entries[0].label, 'Alex · Groceries total');
    assert.deepEqual(
      entries.slice(1).map((entry) =>
        entry.kind === 'transaction' ? entry.transaction.id : entry.id
      ),
      ['own-new', 'own-old']
    );
  });
});
