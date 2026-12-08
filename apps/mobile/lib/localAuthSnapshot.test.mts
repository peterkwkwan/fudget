import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  parseLocalAuthSnapshot,
  shouldKeepLocalIdentity,
  snapshotFromSession,
} from './localAuthSnapshot.ts';

const user = {
  id: 'user-a',
  email: 'a@example.com',
  user_metadata: { name: 'Ada' },
  app_metadata: {},
  aud: 'authenticated',
};

const profile = {
  id: 'user-a',
  display_name: 'Ada',
  timezone: 'Asia/Hong_Kong',
  transactions_date_view: 'calendar' as const,
  currency: 'HKD' as const,
  currency_converted_at: null,
  last_fx_from: null,
  last_fx_to: null,
  last_fx_rate: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

describe('localAuthSnapshot', () => {
  it('round-trips a valid snapshot', () => {
    const snap = snapshotFromSession({
      user,
      profile,
      savedAt: '2026-12-08T12:00:00.000Z',
    });
    const parsed = parseLocalAuthSnapshot(JSON.stringify(snap));
    assert.deepEqual(parsed, snap);
  });

  it('rejects garbage and mismatched user ids', () => {
    assert.equal(parseLocalAuthSnapshot(null), null);
    assert.equal(parseLocalAuthSnapshot('{'), null);
    assert.equal(
      parseLocalAuthSnapshot(
        JSON.stringify({
          userId: 'other',
          user,
          profile: null,
          savedAt: '2026-12-08T12:00:00.000Z',
        })
      ),
      null
    );
  });

  it('keeps local identity offline unless explicit sign-out', () => {
    assert.equal(
      shouldKeepLocalIdentity({ hasSnapshot: true, explicitSignOut: false }),
      true
    );
    assert.equal(
      shouldKeepLocalIdentity({ hasSnapshot: true, explicitSignOut: true }),
      false
    );
    assert.equal(
      shouldKeepLocalIdentity({ hasSnapshot: false, explicitSignOut: false }),
      false
    );
  });
});
