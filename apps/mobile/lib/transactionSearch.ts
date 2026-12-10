/**
 * Client-side transaction search (category + note, all dates).
 */

import type { Transaction } from '@/lib/transactionModel';

export type HighlightPart = { text: string; match: boolean };

/** Trim + lowercase; empty when the field is blank / whitespace. */
export function normalizeSearchQuery(query: string): string {
  return query.trim().toLowerCase();
}

export function categoryMatchesQuery(
  category: string,
  query: string
): boolean {
  const q = normalizeSearchQuery(query);
  return Boolean(q) && category.toLowerCase().includes(q);
}

export function noteMatchesQuery(
  note: string | null | undefined,
  query: string
): boolean {
  const q = normalizeSearchQuery(query);
  if (!q) return false;
  return (note ?? '').toLowerCase().includes(q);
}

export function transactionMatchesQuery(
  txn: Transaction,
  query: string
): boolean {
  return (
    categoryMatchesQuery(txn.category, query) ||
    noteMatchesQuery(txn.note, query)
  );
}

/**
 * Match category or note (case-insensitive substring), newest first.
 * Empty / whitespace query → no results (idle empty state).
 */
export function filterTransactionsBySearch(
  rows: Transaction[],
  query: string
): Transaction[] {
  const q = normalizeSearchQuery(query);
  if (!q) return [];
  return rows
    .filter((row) => !row.deleted_at && transactionMatchesQuery(row, q))
    .sort((a, b) => {
      if (a.occurred_at < b.occurred_at) return 1;
      if (a.occurred_at > b.occurred_at) return -1;
      return 0;
    });
}

/** Split `text` so matching substrings (case-insensitive) can be styled. */
export function highlightMatches(
  text: string,
  query: string
): HighlightPart[] {
  const q = normalizeSearchQuery(query);
  if (!q || !text) return [{ text, match: false }];

  const lower = text.toLowerCase();
  const parts: HighlightPart[] = [];
  let i = 0;
  while (i < text.length) {
    const idx = lower.indexOf(q, i);
    if (idx === -1) {
      parts.push({ text: text.slice(i), match: false });
      break;
    }
    if (idx > i) parts.push({ text: text.slice(i, idx), match: false });
    parts.push({ text: text.slice(idx, idx + q.length), match: true });
    i = idx + q.length;
  }
  return parts;
}

/** Compact result date — e.g. `Nov 6, 2026`. */
export function formatSearchResultDate(
  isoOrDate: string | Date,
  timeZone: string
): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) {
    return typeof isoOrDate === 'string' ? isoOrDate : '';
  }
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone,
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(d);
  } catch {
    try {
      return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(d);
    } catch {
      return typeof isoOrDate === 'string' ? isoOrDate : '';
    }
  }
}
