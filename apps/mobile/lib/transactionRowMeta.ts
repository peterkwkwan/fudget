/**
 * Transactions list rows omit the date because the day heading already shows
 * it. A present note goes on the type line: "Expense - lunch". Stats
 * drilldown still shows the note on its own line.
 */

export function transactionTypeLabel(
  type: 'expense' | 'income' | 'transfer'
): string {
  if (type === 'income') return 'Income';
  if (type === 'expense') return 'Expense';
  return 'Transfer';
}

export function trimmedTransactionNote(
  note: string | null | undefined
): string | null {
  const trimmed = note?.trim() ?? '';
  return trimmed ? trimmed : null;
}

export type TransactionRowMetaInput = {
  type: 'expense' | 'income' | 'transfer';
  dateLabel?: string | null;
  hideDate?: boolean;
  note?: string | null;
  ownerLabel?: string | null;
  recurring?: boolean;
};

/**
 * Meta line under the category.
 * Transactions (`hideDate`): `Expense` or `Expense - {note}`, then Recurring.
 * Stats drilldown: `{date} · Expense`, with the note rendered separately.
 */
export function transactionRowMetaLabel(
  input: TransactionRowMetaInput
): string {
  const typeLabel = transactionTypeLabel(input.type);
  const note = trimmedTransactionNote(input.note);
  const typePart =
    input.hideDate && note ? `${typeLabel} - ${note}` : typeLabel;
  const owner = input.ownerLabel?.trim() ? input.ownerLabel.trim() : null;
  const parts = [
    ...(input.hideDate || !input.dateLabel ? [] : [input.dateLabel]),
    typePart,
    ...(owner ? [owner] : []),
    ...(input.recurring ? ['Recurring'] : []),
  ];
  return parts.join(' · ');
}
