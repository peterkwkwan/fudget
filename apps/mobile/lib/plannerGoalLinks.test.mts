import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  diffGoalVehicleLinks,
  normalizeVehicleIds,
  retainActiveVehicleIds,
} from './plannerGoalLinks.ts';

describe('planner goal vehicle link reconciliation', () => {
  it('deduplicates and drops empty ids while preserving order', () => {
    assert.deepEqual(
      normalizeVehicleIds(['v1', '', 'v2', 'v1', 'v3']),
      ['v1', 'v2', 'v3']
    );
  });

  it('drops soft-deleted or unlinked partner vehicles not in active set', () => {
    const active = new Set(['v-own', 'v-partner-active']);
    assert.deepEqual(
      retainActiveVehicleIds(
        ['v-own', 'v-deleted', 'v-ex-partner', 'v-partner-active'],
        active
      ),
      ['v-own', 'v-partner-active']
    );
  });

  it('produces no writes when editing a goal without changing links', () => {
    assert.deepEqual(diffGoalVehicleLinks(['v1', 'v2'], ['v1', 'v2']), {
      toRemove: [],
      toAdd: [],
    });
  });

  it('removes stale deleted link without deleting or re-inserting valid links', () => {
    const existingInDb = ['v-own', 'v-deleted'];
    const active = new Set(['v-own']);
    const desired = retainActiveVehicleIds(existingInDb, active);

    assert.deepEqual(diffGoalVehicleLinks(existingInDb, desired), {
      toRemove: ['v-deleted'],
      toAdd: [],
    });
  });

  it('computes minimal add/remove delta when swapping linked accounts', () => {
    assert.deepEqual(
      diffGoalVehicleLinks(['v1', 'v2'], ['v2', 'v3', 'v4']),
      {
        toRemove: ['v1'],
        toAdd: ['v3', 'v4'],
      }
    );
  });

  it('removes all links when clearing linked accounts', () => {
    assert.deepEqual(diffGoalVehicleLinks(['v1', 'v2'], []), {
      toRemove: ['v1', 'v2'],
      toAdd: [],
    });
  });
});
