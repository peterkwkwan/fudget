import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  transactionRowMetaLabel,
  transactionTypeLabel,
  trimmedTransactionNote,
} from './transactionRowMeta.ts';

describe('transactionTypeLabel', () => {
  it('labels expense, income, and transfer', () => {
    assert.equal(transactionTypeLabel('expense'), 'Expense');
    assert.equal(transactionTypeLabel('income'), 'Income');
    assert.equal(transactionTypeLabel('transfer'), 'Transfer');
  });
});

describe('trimmedTransactionNote', () => {
  it('returns null for missing or blank notes', () => {
    assert.equal(trimmedTransactionNote(null), null);
    assert.equal(trimmedTransactionNote(undefined), null);
    assert.equal(trimmedTransactionNote('   '), null);
  });

  it('trims a present note', () => {
    assert.equal(trimmedTransactionNote('  lunch  '), 'lunch');
  });
});

describe('transactionRowMetaLabel', () => {
  it('shows only the type on Transactions rows without a note', () => {
    assert.equal(
      transactionRowMetaLabel({
        type: 'expense',
        hideDate: true,
        dateLabel: 'Dec 28',
      }),
      'Expense'
    );
  });

  it('appends the note after the type on Transactions rows', () => {
    assert.equal(
      transactionRowMetaLabel({
        type: 'expense',
        hideDate: true,
        dateLabel: 'Dec 28',
        note: 'airport coffee',
      }),
      'Expense - airport coffee'
    );
  });

  it('keeps Recurring after the type and note', () => {
    assert.equal(
      transactionRowMetaLabel({
        type: 'income',
        hideDate: true,
        note: 'salary',
        recurring: true,
      }),
      'Income - salary · Recurring'
    );
  });

  it('does not fold the note into Stats drilldown meta', () => {
    assert.equal(
      transactionRowMetaLabel({
        type: 'expense',
        hideDate: false,
        dateLabel: 'Dec 28',
        note: 'airport coffee',
        ownerLabel: 'Alex',
      }),
      'Dec 28 · Expense · Alex'
    );
  });
});
