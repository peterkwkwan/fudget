import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  calcApplyValue,
  createCalcState,
  inputBackspace,
  inputClear,
  inputDecimal,
  inputDigit,
  inputEquals,
  inputOperator,
} from './amountCalculator.ts';

function typeDigits(state: ReturnType<typeof createCalcState>, digits: string) {
  let next = state;
  for (const d of digits) {
    next = inputDigit(next, d);
  }
  return next;
}

test('seeds from formatted amount', () => {
  const state = createCalcState('1,234.5');
  assert.equal(state.display, '1,234.5');
  assert.equal(state.freshEntry, true);
});

test('empty seed shows 0', () => {
  assert.equal(createCalcState('').display, '0');
});

test('digit entry replaces fresh seed', () => {
  let state = createCalcState('12');
  state = inputDigit(state, '3');
  assert.equal(state.display, '3');
});

test('basic addition and equals', () => {
  let state = createCalcState('');
  state = typeDigits(state, '8');
  state = inputOperator(state, '+');
  state = typeDigits(state, '2');
  state = inputEquals(state);
  assert.equal(state.display, '10');
});

test('multiplication and division', () => {
  let state = createCalcState('');
  state = typeDigits(state, '6');
  state = inputOperator(state, '×');
  state = typeDigits(state, '7');
  state = inputEquals(state);
  assert.equal(state.display, '42');

  state = inputOperator(state, '÷');
  state = typeDigits(state, '4');
  state = inputEquals(state);
  assert.equal(state.display, '10.5');
});

test('chained operators resolve left to right', () => {
  let state = createCalcState('');
  state = typeDigits(state, '10');
  state = inputOperator(state, '+');
  state = typeDigits(state, '5');
  state = inputOperator(state, '−');
  assert.equal(state.display, '15');
  state = typeDigits(state, '3');
  state = inputEquals(state);
  assert.equal(state.display, '12');
});

test('decimal entry and two-digit fraction cap', () => {
  let state = createCalcState('');
  state = typeDigits(state, '1');
  state = inputDecimal(state);
  state = typeDigits(state, '25');
  assert.equal(state.display, '1.25');
  state = inputDigit(state, '9');
  assert.equal(state.display, '1.25');
});

test('clear and backspace', () => {
  let state = createCalcState('');
  state = typeDigits(state, '45');
  state = inputBackspace(state);
  assert.equal(state.display, '4');
  state = inputClear();
  assert.equal(state.display, '0');
});

test('divide by zero sets error', () => {
  let state = createCalcState('');
  state = typeDigits(state, '9');
  state = inputOperator(state, '÷');
  state = typeDigits(state, '0');
  state = inputEquals(state);
  assert.equal(state.error, 'Cannot divide by zero');
  assert.equal(calcApplyValue(state), null);
});

test('Apply resolves pending op and formats', () => {
  let state = createCalcState('');
  state = typeDigits(state, '100');
  state = inputOperator(state, '+');
  state = typeDigits(state, '25');
  const applied = calcApplyValue(state);
  assert.ok(applied);
  assert.equal(applied.value, 125);
  assert.equal(applied.formatted, '125');
});

test('Apply rejects zero and negative', () => {
  let state = createCalcState('');
  state = typeDigits(state, '5');
  state = inputOperator(state, '−');
  state = typeDigits(state, '5');
  state = inputEquals(state);
  assert.equal(calcApplyValue(state), null);

  state = inputOperator(state, '−');
  state = typeDigits(state, '1');
  state = inputEquals(state);
  assert.equal(calcApplyValue(state), null);
});

test('Apply uses left side when operator has no second operand', () => {
  let state = createCalcState('40');
  state = inputOperator(state, '+');
  const applied = calcApplyValue(state);
  assert.ok(applied);
  assert.equal(applied.value, 40);
});

test('Apply with allowZero accepts zero and still rejects negatives and div0', () => {
  const zeroEmpty = calcApplyValue(createCalcState(''), { allowZero: true });
  assert.deepEqual(zeroEmpty, { formatted: '0', value: 0 });

  let zeroResult = createCalcState('');
  zeroResult = typeDigits(zeroResult, '5');
  zeroResult = inputOperator(zeroResult, '−');
  zeroResult = typeDigits(zeroResult, '5');
  zeroResult = inputEquals(zeroResult);
  assert.deepEqual(calcApplyValue(zeroResult, { allowZero: true }), {
    formatted: '0',
    value: 0,
  });

  let neg = inputOperator(zeroResult, '−');
  neg = typeDigits(neg, '1');
  neg = inputEquals(neg);
  assert.equal(calcApplyValue(neg, { allowZero: true }), null);

  let div0 = createCalcState('');
  div0 = typeDigits(div0, '9');
  div0 = inputOperator(div0, '÷');
  div0 = typeDigits(div0, '0');
  assert.equal(calcApplyValue(div0, { allowZero: true }), null);
});
