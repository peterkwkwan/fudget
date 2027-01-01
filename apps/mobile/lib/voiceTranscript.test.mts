import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mergeVoiceTranscript } from './voiceTranscript.ts';
import { parseVoiceTranscript } from './voiceParse.ts';

test('grows a normal interim phrase without duplicating words', () => {
  let kept = '';
  kept = mergeVoiceTranscript(kept, 'coffee');
  kept = mergeVoiceTranscript(kept, 'coffee 40');
  kept = mergeVoiceTranscript(kept, 'coffee 40 dollars');
  assert.equal(kept, 'coffee 40 dollars');
});

test('appends a new segment that does not include earlier words', () => {
  const kept = mergeVoiceTranscript('coffee 40', 'dollars');
  assert.equal(kept, 'coffee 40 dollars');
});

test('keeps earlier words when a pause starts a new segment', () => {
  let kept = mergeVoiceTranscript('', 'spent 45');
  kept = mergeVoiceTranscript(kept, 'on groceries');
  assert.equal(kept, 'spent 45 on groceries');
});

test('continues interim growth on the new segment after a pause', () => {
  let kept = mergeVoiceTranscript('', 'spent 45');
  kept = mergeVoiceTranscript(kept, 'on');
  kept = mergeVoiceTranscript(kept, 'on groceries');
  assert.equal(kept, 'spent 45 on groceries');
});

test('ignores empty results and does not clear kept text', () => {
  assert.equal(mergeVoiceTranscript('coffee 40', ''), 'coffee 40');
  assert.equal(mergeVoiceTranscript('coffee 40', '   '), 'coffee 40');
  assert.equal(mergeVoiceTranscript('', 'coffee'), 'coffee');
});

test('uses the new text when it already contains the kept words', () => {
  assert.equal(
    mergeVoiceTranscript('40 dollars', 'coffee 40 dollars'),
    'coffee 40 dollars'
  );
});

test('does not duplicate when the same final result arrives twice', () => {
  const once = mergeVoiceTranscript('coffee 40 dollars', 'coffee 40 dollars');
  const twice = mergeVoiceTranscript(once, 'coffee 40 dollars');
  assert.equal(twice, 'coffee 40 dollars');
});

test('does not append a last-segment final that is already in the kept text', () => {
  assert.equal(
    mergeVoiceTranscript('spent 45 on groceries', 'on groceries'),
    'spent 45 on groceries'
  );
});

test('keeps the longer text when a partial result shortens slightly', () => {
  assert.equal(
    mergeVoiceTranscript('coffee 40 dollars', 'coffee 40'),
    'coffee 40 dollars'
  );
  assert.equal(
    mergeVoiceTranscript('coffee 40 dollars', 'coffee 40 dollar'),
    'coffee 40 dollars'
  );
});

test('rewrites a last-word refinement without duplicating the stem', () => {
  assert.equal(mergeVoiceTranscript('coffee forty', 'coffee 40'), 'coffee 40');
  assert.equal(
    mergeVoiceTranscript('coffee forty', 'coffee 40 dollars'),
    'coffee 40 dollars'
  );
});

test('parser receives the full kept transcript after a pause', () => {
  let kept = mergeVoiceTranscript('', 'spent 45 dollars');
  kept = mergeVoiceTranscript(kept, 'on groceries');
  const draft = parseVoiceTranscript(kept);
  assert.ok(draft);
  assert.equal(draft.amount, '45.00');
  assert.equal(draft.category, 'Groceries');
  assert.equal(draft.transcript, 'spent 45 dollars on groceries');
});
