/**
 * Pure amount calculator for money amount inputs across the app.
 * Digits stay as entry text; Apply rounds to cents for the amount field.
 */

import { formatAmountInput, parseAmountInput } from './money';

export type CalcOp = '+' | '−' | '×' | '÷';

export type CalcState = {
  /** Current entry / result shown in the sheet (formatted like amount inputs). */
  display: string;
  accumulator: number | null;
  pendingOp: CalcOp | null;
  /** After = or an operator commit, the next digit replaces display. */
  freshEntry: boolean;
  error: string | null;
};

export function createCalcState(seedAmount = ''): CalcState {
  const trimmed = seedAmount.trim();
  if (trimmed === '') {
    return {
      display: '0',
      accumulator: null,
      pendingOp: null,
      freshEntry: true,
      error: null,
    };
  }
  const parsed = parseAmountInput(trimmed);
  if (!Number.isFinite(parsed)) {
    return {
      display: '0',
      accumulator: null,
      pendingOp: null,
      freshEntry: true,
      error: null,
    };
  }
  return {
    display: formatCalcNumber(parsed),
    accumulator: null,
    pendingOp: null,
    freshEntry: true,
    error: null,
  };
}

export function formatCalcNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  // Keep up to 2 decimals without forcing trailing zeros; match amount inputs.
  const rounded = Math.round(n * 100) / 100;
  // ASCII hyphen so parseAmountInput / Number() keep working.
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  if (Number.isInteger(abs)) return `${sign}${formatAmountInput(String(abs))}`;
  const fixed = abs.toFixed(2).replace(/\.?0+$/, '');
  return `${sign}${formatAmountInput(fixed)}`;
}

function entryValue(state: CalcState): number {
  if (state.error) return Number.NaN;
  const parsed = parseAmountInput(state.display);
  if (!Number.isFinite(parsed)) return 0;
  return parsed;
}

function applyOp(left: number, op: CalcOp, right: number): number | 'div0' {
  switch (op) {
    case '+':
      return left + right;
    case '−':
      return left - right;
    case '×':
      return left * right;
    case '÷':
      if (right === 0) return 'div0';
      return left / right;
  }
}

function withError(message: string): CalcState {
  return {
    display: '0',
    accumulator: null,
    pendingOp: null,
    freshEntry: true,
    error: message,
  };
}

function commitPending(state: CalcState): CalcState | 'div0' {
  if (state.pendingOp == null || state.accumulator == null) {
    return {
      ...state,
      accumulator: entryValue(state),
      pendingOp: null,
      freshEntry: true,
      error: null,
    };
  }
  const result = applyOp(state.accumulator, state.pendingOp, entryValue(state));
  if (result === 'div0') return 'div0';
  return {
    display: formatCalcNumber(result),
    accumulator: result,
    pendingOp: null,
    freshEntry: true,
    error: null,
  };
}

export function inputDigit(state: CalcState, digit: string): CalcState {
  if (!/^\d$/.test(digit)) return state;
  if (state.error) {
    return {
      display: digit,
      accumulator: null,
      pendingOp: null,
      freshEntry: false,
      error: null,
    };
  }
  if (state.freshEntry) {
    return {
      ...state,
      display: digit,
      freshEntry: false,
      error: null,
    };
  }
  const raw = state.display.replace(/,/g, '');
  const [intPart = '', fracPart] = raw.split('.');
  if (fracPart != null) {
    if (fracPart.length >= 2) return state;
    return {
      ...state,
      display: formatAmountInput(`${intPart}.${fracPart}${digit}`),
      error: null,
    };
  }
  // Cap whole-number typing so display stays usable on phone.
  if (intPart.replace(/^-/, '').length >= 12) return state;
  return {
    ...state,
    display: formatAmountInput(`${raw}${digit}`),
    error: null,
  };
}

export function inputDecimal(state: CalcState): CalcState {
  if (state.error) {
    return {
      display: '0.',
      accumulator: null,
      pendingOp: null,
      freshEntry: false,
      error: null,
    };
  }
  if (state.freshEntry) {
    return {
      ...state,
      display: '0.',
      freshEntry: false,
      error: null,
    };
  }
  if (state.display.includes('.')) return state;
  return {
    ...state,
    display: `${state.display}.`,
    error: null,
  };
}

export function inputOperator(state: CalcState, op: CalcOp): CalcState {
  if (state.error) {
    return {
      display: '0',
      accumulator: 0,
      pendingOp: op,
      freshEntry: true,
      error: null,
    };
  }
  // Chaining: 8 + 2 × → first resolve 8+2, then set ×
  if (!state.freshEntry && state.pendingOp != null && state.accumulator != null) {
    const committed = commitPending(state);
    if (committed === 'div0') return withError('Cannot divide by zero');
    return {
      ...committed,
      pendingOp: op,
      freshEntry: true,
    };
  }
  if (state.freshEntry && state.pendingOp != null && state.accumulator != null) {
    // Replace pending op (e.g. tapped + then ×)
    return { ...state, pendingOp: op, error: null };
  }
  return {
    ...state,
    accumulator: entryValue(state),
    pendingOp: op,
    freshEntry: true,
    error: null,
  };
}

export function inputEquals(state: CalcState): CalcState {
  if (state.error) return state;
  if (state.pendingOp == null) {
    return {
      ...state,
      display: formatCalcNumber(entryValue(state)),
      freshEntry: true,
      error: null,
    };
  }
  const committed = commitPending(state);
  if (committed === 'div0') return withError('Cannot divide by zero');
  return {
    display: committed.display,
    accumulator: null,
    pendingOp: null,
    freshEntry: true,
    error: null,
  };
}

export function inputClear(): CalcState {
  return createCalcState('');
}

export function inputBackspace(state: CalcState): CalcState {
  if (state.error) return inputClear();
  if (state.freshEntry) {
    return {
      ...state,
      display: '0',
      freshEntry: true,
      error: null,
    };
  }
  const raw = state.display.replace(/,/g, '');
  if (raw.length <= 1 || (raw.length === 2 && raw.startsWith('-'))) {
    return {
      ...state,
      display: '0',
      freshEntry: true,
      error: null,
    };
  }
  const next = raw.slice(0, -1);
  if (next === '-' || next === '' || next === '-.') {
    return {
      ...state,
      display: '0',
      freshEntry: true,
      error: null,
    };
  }
  return {
    ...state,
    display: formatAmountInput(next),
    error: null,
  };
}

export type CalcApplyOptions = {
  /** Allow 0 (e.g. account balance, current saved, or clearing an optional field). */
  allowZero?: boolean;
};

/** Result for Apply — null when invalid / negative (or zero unless allowZero). */
export function calcApplyValue(
  state: CalcState,
  options?: CalcApplyOptions
): {
  formatted: string;
  value: number;
} | null {
  if (state.error) return null;
  // Resolve any pending op before applying (8 + 2 Apply → 10).
  let resolved = state;
  if (state.pendingOp != null && !state.freshEntry) {
    const committed = commitPending(state);
    if (committed === 'div0') return null;
    resolved = committed;
  } else if (state.pendingOp != null && state.freshEntry && state.accumulator != null) {
    // User tapped op then Apply without a second operand — use left side.
    resolved = {
      ...state,
      display: formatCalcNumber(state.accumulator),
      pendingOp: null,
      freshEntry: true,
    };
  }
  const value = Math.round(entryValue(resolved) * 100) / 100;
  if (Number.isNaN(value)) return null;
  if (options?.allowZero ? value < 0 : !(value > 0)) return null;
  const normalized = value === 0 ? 0 : value;
  return { formatted: formatCalcNumber(normalized), value: normalized };
}
