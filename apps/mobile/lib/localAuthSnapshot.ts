/**
 * Device-local signed-in identity for offline cold start.
 * Supabase may clear the live JWT when refresh fails offline; this snapshot
 * keeps the app gated open against SQLite until an explicit sign-out.
 *
 * Pure module (no AsyncStorage) so Node unit tests can import it.
 */
import {
  parseAccountCurrency,
  type AccountCurrency,
} from '@/constants/currencies';
import type { Profile, TransactionsDateView } from '@/lib/profile';

function parseStoredDateView(value: unknown): TransactionsDateView {
  if (value === 'list') return 'list';
  if (value === 'calendar' || value === 'week' || value === 'month') {
    return 'calendar';
  }
  return 'calendar';
}

export const LOCAL_AUTH_SNAPSHOT_KEY = 'fudget.localAuth';

/** Minimal user shape we restore into AuthProvider when JWT refresh fails. */
export type LocalAuthUser = {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown>;
  app_metadata?: Record<string, unknown>;
  aud?: string;
  created_at?: string;
};

export type LocalAuthSnapshot = {
  userId: string;
  user: LocalAuthUser;
  profile: Profile | null;
  savedAt: string;
};

export function parseLocalAuthSnapshot(
  raw: string | null | undefined
): LocalAuthSnapshot | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as unknown;
    if (!data || typeof data !== 'object') return null;
    const row = data as Record<string, unknown>;
    const userId = typeof row.userId === 'string' ? row.userId : null;
    const user = parseLocalAuthUser(row.user);
    if (!userId || !user || user.id !== userId) return null;
    const profile = parseStoredProfile(row.profile);
    const savedAt =
      typeof row.savedAt === 'string' && row.savedAt
        ? row.savedAt
        : new Date(0).toISOString();
    return { userId, user, profile, savedAt };
  } catch {
    return null;
  }
}

export function parseLocalAuthUser(value: unknown): LocalAuthUser | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || !row.id) return null;
  const user: LocalAuthUser = {
    id: row.id,
    email: typeof row.email === 'string' ? row.email : null,
    user_metadata:
      row.user_metadata && typeof row.user_metadata === 'object'
        ? (row.user_metadata as Record<string, unknown>)
        : {},
    app_metadata:
      row.app_metadata && typeof row.app_metadata === 'object'
        ? (row.app_metadata as Record<string, unknown>)
        : {},
    aud: typeof row.aud === 'string' ? row.aud : 'authenticated',
  };
  if (typeof row.created_at === 'string') user.created_at = row.created_at;
  return user;
}

export function parseStoredProfile(value: unknown): Profile | null {
  if (value == null) return null;
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || !row.id) return null;
  const currency: AccountCurrency = parseAccountCurrency(
    row.currency ?? 'HKD'
  );
  const transactions_date_view: TransactionsDateView = parseStoredDateView(
    row.transactions_date_view
  );
  return {
    id: row.id,
    display_name:
      typeof row.display_name === 'string' || row.display_name === null
        ? (row.display_name as string | null)
        : null,
    timezone: typeof row.timezone === 'string' ? row.timezone : 'UTC',
    transactions_date_view,
    currency,
    currency_converted_at:
      typeof row.currency_converted_at === 'string' ||
      row.currency_converted_at === null
        ? (row.currency_converted_at as string | null)
        : null,
    last_fx_from:
      typeof row.last_fx_from === 'string' || row.last_fx_from === null
        ? (row.last_fx_from as string | null)
        : null,
    last_fx_to:
      typeof row.last_fx_to === 'string' || row.last_fx_to === null
        ? (row.last_fx_to as string | null)
        : null,
    last_fx_rate:
      row.last_fx_rate == null || row.last_fx_rate === ''
        ? null
        : Number(row.last_fx_rate),
    created_at:
      typeof row.created_at === 'string'
        ? row.created_at
        : new Date(0).toISOString(),
    updated_at:
      typeof row.updated_at === 'string'
        ? row.updated_at
        : new Date(0).toISOString(),
  };
}

/**
 * Keep local identity when the live JWT is gone unless the user signed out.
 * Snapshot alone is enough to open the app against SQLite offline.
 */
export function shouldKeepLocalIdentity(input: {
  hasSnapshot: boolean;
  explicitSignOut: boolean;
}): boolean {
  if (input.explicitSignOut) return false;
  return input.hasSnapshot;
}

export function snapshotFromSession(input: {
  user: LocalAuthUser;
  profile: Profile | null;
  savedAt?: string;
}): LocalAuthSnapshot {
  return {
    userId: input.user.id,
    user: input.user,
    profile: input.profile,
    savedAt: input.savedAt ?? new Date().toISOString(),
  };
}
