import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import { CaptionText, StrongText, TitleText } from '@/components/StyledText';
import { Text } from '@/components/Themed';
import { fonts, radius, space, typography, type ThemeColors } from '@/constants/theme';
import {
  calcApplyValue,
  createCalcState,
  formatCalcNumber,
  inputBackspace,
  inputClear,
  inputDecimal,
  inputDigit,
  inputEquals,
  inputOperator,
  type CalcOp,
  type CalcState,
} from '@/lib/amountCalculator';
import { useTheme } from '@/lib/ThemeProvider';

type Props = {
  visible: boolean;
  /** Current amount field value (may include thousands commas). */
  initialAmount: string;
  currency: string;
  /** Sheet header title (defaults to "Amount"). */
  title?: string;
  /** Allow applying 0 (e.g. balances, current saved, or clearing optional plans). */
  allowZero?: boolean;
  onCancel: () => void;
  /** Formatted amount string for the Amount field. */
  onApply: (formattedAmount: string) => void;
};

type KeyDef =
  | { id: string; label: string; kind: 'digit'; digit: string }
  | { id: string; label: string; kind: 'op'; op: CalcOp }
  | { id: string; label: string; kind: 'decimal' }
  | { id: string; label: string; kind: 'clear' }
  | { id: string; label: string; kind: 'backspace' }
  | { id: string; label: string; kind: 'equals' };

const KEYS: KeyDef[][] = [
  [
    { id: 'c', label: 'C', kind: 'clear' },
    { id: 'bs', label: '⌫', kind: 'backspace' },
    { id: 'div', label: '÷', kind: 'op', op: '÷' },
    { id: 'mul', label: '×', kind: 'op', op: '×' },
  ],
  [
    { id: '7', label: '7', kind: 'digit', digit: '7' },
    { id: '8', label: '8', kind: 'digit', digit: '8' },
    { id: '9', label: '9', kind: 'digit', digit: '9' },
    { id: 'sub', label: '−', kind: 'op', op: '−' },
  ],
  [
    { id: '4', label: '4', kind: 'digit', digit: '4' },
    { id: '5', label: '5', kind: 'digit', digit: '5' },
    { id: '6', label: '6', kind: 'digit', digit: '6' },
    { id: 'add', label: '+', kind: 'op', op: '+' },
  ],
  [
    { id: '1', label: '1', kind: 'digit', digit: '1' },
    { id: '2', label: '2', kind: 'digit', digit: '2' },
    { id: '3', label: '3', kind: 'digit', digit: '3' },
    { id: 'eq', label: '=', kind: 'equals' },
  ],
  [
    { id: '0', label: '0', kind: 'digit', digit: '0' },
    { id: 'dot', label: '.', kind: 'decimal' },
  ],
];

function reduceKey(state: CalcState, key: KeyDef): CalcState {
  switch (key.kind) {
    case 'digit':
      return inputDigit(state, key.digit);
    case 'op':
      return inputOperator(state, key.op);
    case 'decimal':
      return inputDecimal(state);
    case 'clear':
      return inputClear();
    case 'backspace':
      return inputBackspace(state);
    case 'equals':
      return inputEquals(state);
  }
}

export function AmountCalculatorSheet({
  visible,
  initialAmount,
  currency,
  title = 'Amount',
  allowZero = false,
  onCancel,
  onApply,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [state, setState] = useState(() => createCalcState(initialAmount));
  const [applyError, setApplyError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setState(createCalcState(initialAmount));
    setApplyError(null);
  }, [visible, initialAmount]);

  function handleKey(key: KeyDef) {
    setApplyError(null);
    setState((prev) => reduceKey(prev, key));
  }

  function handleApply() {
    const result = calcApplyValue(state, { allowZero });
    if (!result) {
      const resolved =
        state.pendingOp != null && !state.freshEntry
          ? inputEquals(state)
          : state;
      if (resolved.error) {
        setState(resolved);
        setApplyError(resolved.error);
        return;
      }
      setApplyError(
        state.error ??
          (allowZero
            ? 'Enter zero or greater.'
            : 'Enter an amount greater than zero.')
      );
      return;
    }
    onApply(result.formatted);
  }

  const pendingHint =
    state.pendingOp != null && state.accumulator != null && !state.error
      ? `${formatCalcNumber(state.accumulator)} ${state.pendingOp}`
      : null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <Pressable
        style={styles.sheetScrim}
        onPress={onCancel}
        accessibilityLabel="Dismiss calculator"
      >
        <Pressable
          style={styles.sheet}
          onPress={(e) => e.stopPropagation()}
          accessibilityViewIsModal
        >
          <View style={styles.header}>
            <TitleText style={styles.sheetTitle}>{title}</TitleText>
            <StrongText style={styles.currency}>{currency}</StrongText>
          </View>
          <CaptionText style={styles.sheetSubtitle}>
            Work out the total, then tap Apply.
          </CaptionText>

          <View style={styles.displayCard}>
            {pendingHint ? (
              <CaptionText style={styles.pendingHint}>{pendingHint}</CaptionText>
            ) : (
              <CaptionText style={styles.pendingHint}> </CaptionText>
            )}
            <StrongText
              style={[styles.display, state.error ? styles.displayError : null]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {state.error ?? state.display}
            </StrongText>
          </View>

          <View style={styles.pad}>
            {KEYS.map((row, rowIndex) => (
              <View key={`row-${rowIndex}`} style={styles.padRow}>
                {row.map((key) => {
                  const wide = key.id === '0';
                  const isOp = key.kind === 'op' || key.kind === 'equals';
                  const isFn = key.kind === 'clear' || key.kind === 'backspace';
                  const selectedOp =
                    key.kind === 'op' &&
                    state.pendingOp === key.op &&
                    state.freshEntry;
                  return (
                    <Pressable
                      key={key.id}
                      style={({ pressed }) => [
                        styles.key,
                        wide && styles.keyWide,
                        isOp && styles.keyOp,
                        isFn && styles.keyFn,
                        selectedOp && styles.keyOpSelected,
                        pressed && styles.keyPressed,
                      ]}
                      onPress={() => handleKey(key)}
                      accessibilityRole="button"
                      accessibilityLabel={
                        key.kind === 'backspace'
                          ? 'Backspace'
                          : key.kind === 'clear'
                            ? 'Clear'
                            : key.kind === 'equals'
                              ? 'Equals'
                              : key.label
                      }
                    >
                      <Text
                        style={[
                          styles.keyLabel,
                          isOp && styles.keyLabelOp,
                          isFn && styles.keyLabelFn,
                          selectedOp && styles.keyLabelOpSelected,
                        ]}
                      >
                        {key.label}
                      </Text>
                    </Pressable>
                  );
                })}
                {rowIndex === KEYS.length - 1 ? (
                  <View style={styles.keySpacer} />
                ) : null}
              </View>
            ))}
          </View>

          {applyError ? <Text style={styles.error}>{applyError}</Text> : null}

          <View style={styles.actions}>
            <Pressable
              style={styles.cancel}
              onPress={onCancel}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
            >
              <StrongText style={styles.cancelText}>Cancel</StrongText>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.apply,
                pressed && styles.applyPressed,
              ]}
              onPress={handleApply}
              accessibilityRole="button"
              accessibilityLabel="Apply amount"
            >
              <Text style={styles.applyText}>Apply</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    sheetScrim: {
      flex: 1,
      backgroundColor: colors.overlay,
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.lg,
      borderTopRightRadius: radius.lg,
      paddingHorizontal: space.md,
      paddingTop: space.lg,
      paddingBottom: space.xl,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
    },
    sheetTitle: {
      color: colors.ink,
    },
    currency: {
      color: colors.inkMuted,
      fontSize: 14,
    },
    sheetSubtitle: {
      color: colors.inkMuted,
      marginTop: space.xs,
      marginBottom: space.md,
    },
    displayCard: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.md,
      paddingHorizontal: 16,
      paddingVertical: 14,
      marginBottom: space.md,
      gap: 4,
    },
    pendingHint: {
      color: colors.inkMuted,
      fontSize: 13,
      minHeight: 18,
    },
    display: {
      ...typography.amount,
      fontSize: 36,
      lineHeight: 42,
      letterSpacing: -1.2,
      color: colors.ink,
      textAlign: 'right',
    },
    displayError: {
      color: colors.danger,
      fontSize: 18,
      lineHeight: 24,
    },
    pad: {
      gap: 8,
    },
    padRow: {
      flexDirection: 'row',
      gap: 8,
    },
    key: {
      flex: 1,
      height: 52,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    keyWide: {
      flex: 2,
    },
    keySpacer: {
      flex: 1,
    },
    keyOp: {
      backgroundColor: colors.green[50],
    },
    keyOpSelected: {
      backgroundColor: colors.green[700],
    },
    keyFn: {
      backgroundColor: colors.surfaceMuted,
    },
    keyPressed: {
      opacity: 0.72,
      transform: [{ scale: 0.98 }],
    },
    keyLabel: {
      fontFamily: fonts.bodyStrong,
      fontSize: 22,
      color: colors.ink,
    },
    keyLabelOp: {
      color: colors.green[700],
      fontSize: 24,
    },
    keyLabelOpSelected: {
      color: colors.inkInverse,
    },
    keyLabelFn: {
      color: colors.inkMuted,
      fontSize: 20,
    },
    error: {
      ...typography.caption,
      color: colors.danger,
      marginTop: space.sm,
    },
    actions: {
      flexDirection: 'row',
      gap: 10,
      marginTop: space.md,
    },
    cancel: {
      flex: 1,
      height: 52,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    cancelText: {
      color: colors.green[700],
    },
    apply: {
      flex: 1,
      height: 52,
      borderRadius: radius.md,
      backgroundColor: colors.green[700],
      alignItems: 'center',
      justifyContent: 'center',
    },
    applyPressed: {
      backgroundColor: colors.primaryPressed,
      transform: [{ scale: 0.98 }],
    },
    applyText: {
      fontFamily: fonts.bodyStrong,
      fontSize: 16,
      lineHeight: 24,
      color: colors.inkInverse,
    },
  });
}
