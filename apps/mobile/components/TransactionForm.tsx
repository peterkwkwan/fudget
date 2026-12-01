import DateTimePicker, {
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useMemo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';

import { AmountCalculatorSheet } from '@/components/AmountCalculatorSheet';
import { CategoryGlyph } from '@/components/CategoryGlyph';
import { MicButton } from '@/components/MicButton';
import { PendingSyncDot } from '@/components/PendingSyncDot';
import { CaptionText, StrongText, TitleText } from '@/components/StyledText';
import { Text } from '@/components/Themed';
import {
  defaultCategory,
  TRANSFER_CATEGORY,
  type TransactionType,
} from '@/constants/categories';
import {
  buildRepeatPresetOptions,
  shortRepeatLabel,
  type RepeatRule,
} from '@/constants/repeatPresets';
import { fonts, radius, space, typography, type ThemeColors } from '@/constants/theme';
import { useTheme } from '@/lib/ThemeProvider';
import { RepeatCustomSheet } from '@/components/RepeatCustomSheet';
import { useFormatMoney } from '@/hooks/useFormatMoney';
import { useOfflineGates } from '@/hooks/useOfflineGates';
import { useUserCategories } from '@/hooks/useUserCategories';
import { REPEAT_BLOCKED_COPY } from '@/lib/offline/ux';
import { useVoiceRecognition } from '@/hooks/useVoiceRecognition';
import { useAuth } from '@/lib/auth';
import { formatDisplayDate } from '@/lib/dates';
import {
  formatAmountInput,
  parseAmountInput,
} from '@/lib/money';
import { guardedPush } from '@/lib/navGuard';
import { deviceTimezone } from '@/lib/profile';
import type { TransactionInput } from '@/lib/transactions';
import { pickerCategories } from '@/lib/userCategories';
import type { VoiceDraft } from '@/lib/voiceParse';

const ADD_ACCOUNT = '/planner/vehicle/new';

export type TransactionFormValues = {
  amount: string;
  type: TransactionType;
  category: string;
  note: string;
  occurredAt: Date;
  /** Optional Planner account id (expense/income) or From (transfer). */
  vehicleId: string | null;
  /** To account for transfer; null otherwise. */
  transferToVehicleId: string | null;
};

export type TransactionAccountOption = {
  id: string;
  name: string;
};

/** One-off txn fields plus optional repeat rule for Add Transaction. */
export type TransactionFormSubmit = TransactionInput & {
  repeat: RepeatRule | null;
};

type Props = {
  initial?: Partial<TransactionFormValues>;
  submitLabel: string;
  busy?: boolean;
  error?: string | null;
  /** When true, show Repeat beside Date (Add Transaction only). */
  allowRepeat?: boolean;
  /** When true, footer is [mic][Save] and mic autofills from voice. */
  allowVoice?: boolean;
  /** Optional banner above fields (e.g. voice confirm copy from parent). */
  banner?: ReactNode;
  /** Amber dot beside Category when a local edit is waiting to sync. */
  pendingSync?: boolean;
  /**
   * Planner accounts for the optional Account picker.
   * Hidden when empty — never invent accounts here.
   */
  accounts?: TransactionAccountOption[];
  /**
   * Preselect on create when the form has no initial vehicleId.
   * Ignored when `initial.vehicleId` is set (including explicit null on edit).
   */
  defaultAccountId?: string | null;
  onSubmit: (input: TransactionFormSubmit) => void;
  onDelete?: () => void;
  deleteBusy?: boolean;
};

export function TransactionForm({
  initial,
  submitLabel,
  busy = false,
  error = null,
  allowRepeat = false,
  allowVoice = false,
  banner,
  pendingSync = false,
  accounts = [],
  defaultAccountId = null,
  onSubmit,
  onDelete,
  deleteBusy = false,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const headerHeight = useHeaderHeight();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const noteFocusedRef = useRef(false);
  const revealNoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const revealNote = useCallback(() => {
    if (revealNoteTimer.current) clearTimeout(revealNoteTimer.current);
    // Keyboard padding lands on the same show event. Wait so scrollToEnd
    // uses the shortened viewport and the note clears the keyboard.
    revealNoteTimer.current = setTimeout(() => {
      revealNoteTimer.current = null;
      if (!noteFocusedRef.current) return;
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 100);
  }, []);

  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      if (noteFocusedRef.current) revealNote();
    });
    return () => {
      sub.remove();
      if (revealNoteTimer.current) clearTimeout(revealNoteTimer.current);
    };
  }, [revealNote]);

  const [amount, setAmount] = useState(() =>
    formatAmountInput(initial?.amount ?? '')
  );
  const [type, setType] = useState<TransactionType>(initial?.type ?? 'expense');
  const [category, setCategory] = useState(
    initial?.category ?? defaultCategory(initial?.type ?? 'expense')
  );
  const [note, setNote] = useState(initial?.note ?? '');
  const [occurredAt, setOccurredAt] = useState(initial?.occurredAt ?? new Date());
  const [vehicleId, setVehicleId] = useState<string | null>(() => {
    if (initial && 'vehicleId' in initial) {
      return initial.vehicleId ?? null;
    }
    if (defaultAccountId && accounts.some((a) => a.id === defaultAccountId)) {
      return defaultAccountId;
    }
    return null;
  });
  const [transferToVehicleId, setTransferToVehicleId] = useState<string | null>(
    () => initial?.transferToVehicleId ?? null
  );
  const [showPicker, setShowPicker] = useState(false);
  const [showAmountCalc, setShowAmountCalc] = useState(false);
  const [showAccountSheet, setShowAccountSheet] = useState(false);
  const [accountSheetKind, setAccountSheetKind] = useState<
    'optional' | 'from' | 'to'
  >('optional');
  const canTransfer = accounts.length >= 2;
  const [repeatRule, setRepeatRule] = useState<RepeatRule | null>(null);
  const [showRepeatSheet, setShowRepeatSheet] = useState(false);
  const [showCustomSheet, setShowCustomSheet] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [voiceFilled, setVoiceFilled] = useState(!!initial?.amount);
  const [voicePartial, setVoicePartial] = useState(false);
  const [lastHeard, setLastHeard] = useState<string | null>(null);
  const { profile } = useAuth();
  const { currency } = useFormatMoney();
  const amountLabel = `Amount (${currency})`;
  const { repeatBlocked: repeatOffline } = useOfflineGates();
  const repeatBlocked = allowRepeat && repeatOffline;
  const customsQuery = useUserCategories();
  const customs = customsQuery.data ?? [];
  const timeZone = profile?.timezone || deviceTimezone();
  const presetOptions = buildRepeatPresetOptions(occurredAt, timeZone);

  useEffect(() => {
    if (!repeatBlocked) return;
    setRepeatRule(null);
    setShowRepeatSheet(false);
    setShowCustomSheet(false);
  }, [repeatBlocked]);

  const initialHadVehicle = initial != null && 'vehicleId' in initial;
  const [defaultApplied, setDefaultApplied] = useState(initialHadVehicle);

  // Preselect default once accounts arrive on create (not edit).
  useEffect(() => {
    if (defaultApplied || initialHadVehicle) return;
    if (!defaultAccountId) {
      if (accounts.length > 0) setDefaultApplied(true);
      return;
    }
    if (accounts.some((a) => a.id === defaultAccountId)) {
      setVehicleId(defaultAccountId);
      setDefaultApplied(true);
    }
  }, [
    accounts,
    defaultAccountId,
    defaultApplied,
    initialHadVehicle,
  ]);

  // Drop a stale selection if the account list shrinks (e.g. deleted offline).
  useEffect(() => {
    if (vehicleId != null && !accounts.some((a) => a.id === vehicleId)) {
      setVehicleId(null);
    }
    if (
      transferToVehicleId != null &&
      !accounts.some((a) => a.id === transferToVehicleId)
    ) {
      setTransferToVehicleId(null);
    }
  }, [accounts, vehicleId, transferToVehicleId]);

  // One-off only: recurring series do not carry an account link in MVP.
  useEffect(() => {
    if (repeatRule != null) {
      setVehicleId(null);
      setTransferToVehicleId(null);
    }
  }, [repeatRule]);

  // Transfer needs ≥2 accounts; fall back if the list shrinks.
  useEffect(() => {
    if (type !== 'transfer' || canTransfer) return;
    setType('expense');
    setCategory(defaultCategory('expense'));
    setTransferToVehicleId(null);
  }, [type, canTransfer]);

  const applyVoiceDraft = useCallback((draft: VoiceDraft) => {
    setAmount(formatAmountInput(draft.amount));
    setType(draft.type);
    setCategory(draft.category);
    setNote(draft.note);
    setVoiceFilled(true);
    setVoicePartial(draft.confidence === 'partial');
    setLastHeard(draft.transcript);
    setLocalError(null);
  }, []);

  const voiceExtras = {
    expense: customs
      .filter((c) => c.type === 'expense' && !c.archived_at)
      .map((c) => c.name),
    income: customs
      .filter((c) => c.type === 'income' && !c.archived_at)
      .map((c) => c.name),
  };

  const voice = useVoiceRecognition({
    active: allowVoice,
    categoryExtras: voiceExtras,
    onDraft: applyVoiceDraft,
  });

  function setTypeAndCategory(next: TransactionType) {
    if (next === 'transfer' && !canTransfer) return;
    setType(next);
    if (next === 'transfer') {
      setCategory(TRANSFER_CATEGORY);
      setRepeatRule(null);
      // From: keep selection or default. To: blank until the user picks (still required to save).
      setVehicleId((prev) => {
        if (prev && accounts.some((a) => a.id === prev)) return prev;
        if (defaultAccountId && accounts.some((a) => a.id === defaultAccountId)) {
          return defaultAccountId;
        }
        return accounts[0]?.id ?? null;
      });
      setTransferToVehicleId(null);
      return;
    }
    setTransferToVehicleId(null);
    const allowed = pickerCategories(next, customs);
    if (!allowed.includes(category) || category === TRANSFER_CATEGORY) {
      setCategory(defaultCategory(next));
    }
  }

  function onDateChange(_event: DateTimePickerEvent, date?: Date) {
    if (Platform.OS === 'android') {
      setShowPicker(false);
    }
    if (date) {
      setOccurredAt(date);
    }
  }

  function handleSubmit() {
    setLocalError(null);
    const parsed = parseAmountInput(amount);
    if (!(parsed > 0) || Number.isNaN(parsed)) {
      setLocalError('Enter an amount greater than zero.');
      return;
    }
    if (note.trim().length > 500) {
      setLocalError('Note must be 500 characters or fewer.');
      return;
    }
    if (type === 'transfer') {
      if (!canTransfer) {
        setLocalError('Add at least two Planner accounts to transfer.');
        return;
      }
      if (!vehicleId || !transferToVehicleId) {
        setLocalError('Pick From and To accounts.');
        return;
      }
      if (vehicleId === transferToVehicleId) {
        setLocalError('From and To must be different accounts.');
        return;
      }
    }

    const repeat =
      allowRepeat && !repeatBlocked && type !== 'transfer' ? repeatRule : null;
    onSubmit({
      amount: Math.round(parsed * 100) / 100,
      type,
      category: type === 'transfer' ? TRANSFER_CATEGORY : category,
      note: note.trim() || null,
      occurred_at: occurredAt.toISOString(),
      vehicle_id: repeat != null ? null : vehicleId,
      transfer_to_vehicle_id:
        type === 'transfer' && repeat == null ? transferToVehicleId : null,
      repeat,
    });
  }

  const categories = type === 'transfer' ? [] : pickerCategories(type, customs);
  const displayError = localError ?? error ?? (allowVoice ? voice.error : null);
  const highlightVoice = voiceFilled && allowVoice;
  const isTransfer = type === 'transfer';
  const showOptionalAccount =
    !isTransfer && accounts.length > 0 && repeatRule == null;
  const showTransferAccounts = isTransfer && canTransfer && repeatRule == null;
  const selectedAccountName =
    vehicleId == null
      ? 'None'
      : (accounts.find((a) => a.id === vehicleId)?.name ?? 'None');
  const fromAccountName =
    vehicleId == null
      ? 'Choose account'
      : (accounts.find((a) => a.id === vehicleId)?.name ?? 'Choose account');
  const toAccountName =
    transferToVehicleId == null
      ? 'Choose account'
      : (accounts.find((a) => a.id === transferToVehicleId)?.name ??
        'Choose account');

  function openAccountSheet(kind: 'optional' | 'from' | 'to') {
    setAccountSheetKind(kind);
    setShowAccountSheet(true);
  }

  const accountSheetTitle =
    accountSheetKind === 'from'
      ? 'From'
      : accountSheetKind === 'to'
        ? 'To'
        : 'Account';
  const accountSheetSubtitle =
    accountSheetKind === 'from'
      ? 'Move money out of this Planner account.'
      : accountSheetKind === 'to'
        ? 'Move money into this Planner account.'
        : 'Link this transaction to a Planner account, or leave None.';

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
    >
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {banner}

        {allowVoice && voice.listening ? (
          <View style={styles.voiceLive} accessibilityRole="summary">
            <StrongText style={styles.voiceLiveTitle}>
              {voice.transcript
                ? `“${voice.transcript}”`
                : 'Listening…'}
            </StrongText>
            <CaptionText style={styles.voiceLiveBody}>
              Speak amount, category, type — tap mic again to stop
              {voice.onDevice ? ' (on-device)' : ''}.
            </CaptionText>
          </View>
        ) : null}

        {allowVoice && voiceFilled && !voice.listening ? (
          <View style={styles.voiceBanner} accessibilityRole="summary">
            <StrongText style={styles.voiceTitle}>
              {voicePartial
                ? 'Check this draft — add an amount'
                : 'Check this draft, then save'}
            </StrongText>
            <CaptionText style={styles.voiceBody}>
              Nothing is saved until you tap Save.
              {lastHeard ? ` Heard: “${lastHeard}”` : ''}
            </CaptionText>
          </View>
        ) : null}

        <View style={styles.segment}>
          {(
            [
              { id: 'expense' as const, label: 'Expense', disabled: false },
              { id: 'income' as const, label: 'Income', disabled: false },
              {
                id: 'transfer' as const,
                label: 'Transfer',
                disabled: !canTransfer,
              },
            ] as const
          ).map((option) => {
            const selected = type === option.id;
            return (
              <Pressable
                key={option.id}
                style={[
                  styles.segmentBtn,
                  selected && styles.segmentBtnSelected,
                  option.disabled && styles.segmentBtnDisabled,
                ]}
                onPress={() => setTypeAndCategory(option.id)}
                disabled={option.disabled}
                accessibilityRole="button"
                accessibilityState={{
                  selected,
                  disabled: option.disabled,
                }}
                accessibilityHint={
                  option.id === 'transfer' && option.disabled
                    ? 'Needs at least two Planner accounts'
                    : undefined
                }
              >
                <StrongText
                  style={[
                    styles.segmentText,
                    selected && styles.segmentTextSelected,
                    option.disabled && styles.segmentTextDisabled,
                  ]}
                >
                  {option.label}
                </StrongText>
              </Pressable>
            );
          })}
        </View>
        {!canTransfer ? (
          <CaptionText style={styles.hint}>
            Transfer needs at least two Planner accounts.
          </CaptionText>
        ) : null}

        <Pressable
          style={[
            styles.amountCard,
            highlightVoice && amount ? styles.inputHighlight : null,
          ]}
          onPress={() => {
            Keyboard.dismiss();
            setShowAmountCalc(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={amountLabel}
          accessibilityHint="Opens calculator"
        >
          <View style={styles.amountMeta}>
            <CaptionText style={styles.amountMetaLabel}>Amount</CaptionText>
            <StrongText style={styles.amountMetaCurrency}>{currency}</StrongText>
          </View>
          <Text
            style={[
              styles.amountInput,
              !amount ? styles.amountPlaceholder : null,
            ]}
          >
            {amount || '0.00'}
          </Text>
        </Pressable>

        {!isTransfer ? (
          <View style={styles.formCard}>
            <View style={styles.categoryLabelRow}>
              <CaptionText style={styles.categoryLabel}>Category</CaptionText>
              {pendingSync ? <PendingSyncDot /> : null}
            </View>
            <View style={styles.chips}>
              {categories.map((cat) => {
                const selected = category === cat;
                return (
                  <Pressable
                    key={cat}
                    style={[styles.chip, selected && styles.chipSelected]}
                    onPress={() => setCategory(cat)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={cat}
                  >
                    <CategoryGlyph
                      category={cat}
                      type={type}
                      color={selected ? colors.green[700] : colors.ink}
                      iconSize={14}
                      letterFontSize={13}
                    />
                    <Text
                      style={[
                        styles.chipText,
                        selected && styles.chipTextSelected,
                      ]}
                    >
                      {cat}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : pendingSync ? (
          <View style={styles.categoryLabelRow}>
            <CaptionText style={styles.categoryLabel}>Transfer</CaptionText>
            <PendingSyncDot />
          </View>
        ) : null}

        <View style={styles.formCard}>
          <CaptionText style={styles.detailsHeading}>Details</CaptionText>
          <View style={styles.dateRepeatRow}>
            <View
              style={
                allowRepeat && !isTransfer ? styles.dateCol : styles.dateColFull
              }
            >
              <CaptionText style={styles.labelTight}>Date</CaptionText>
              <Pressable
                style={styles.input}
                onPress={() => setShowPicker(true)}
                accessibilityRole="button"
                accessibilityLabel="Choose date"
              >
                <Text style={styles.dateText}>
                  {formatDisplayDate(occurredAt, timeZone)}
                </Text>
              </Pressable>
            </View>
            {allowRepeat && !isTransfer ? (
              <View style={styles.repeatCol}>
                <CaptionText style={styles.labelTight}>Repeat</CaptionText>
                <Pressable
                  style={[
                    styles.input,
                    repeatRule != null && !repeatBlocked && styles.repeatActive,
                    repeatBlocked && styles.disabled,
                  ]}
                  onPress={() => {
                    if (repeatBlocked) return;
                    setShowRepeatSheet(true);
                  }}
                  disabled={repeatBlocked}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: repeatBlocked }}
                  accessibilityLabel="Choose how often this repeats"
                >
                  <Text
                    style={[
                      styles.dateText,
                      repeatRule != null && styles.repeatActiveText,
                    ]}
                    numberOfLines={1}
                  >
                    {shortRepeatLabel(repeatRule)}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        {showPicker ? (
          <DateTimePicker
            value={occurredAt}
            mode="date"
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            onChange={onDateChange}
          />
        ) : null}
        {Platform.OS === 'ios' && showPicker ? (
          <Pressable onPress={() => setShowPicker(false)} style={styles.doneDate}>
            <StrongText style={{ color: colors.green[700] }}>Done</StrongText>
          </Pressable>
        ) : null}
        {repeatBlocked ? (
          <CaptionText style={styles.hint}>{REPEAT_BLOCKED_COPY}</CaptionText>
        ) : allowRepeat && repeatRule ? (
          <CaptionText style={styles.hint}>
            Saves as a recurring rule. Matching transactions are written about
            90 days ahead (or sooner if the series ends).
          </CaptionText>
        ) : null}

        {showOptionalAccount ? (
          <>
            <CaptionText style={styles.label}>Account (optional)</CaptionText>
            <Pressable
              style={styles.input}
              onPress={() => openAccountSheet('optional')}
              accessibilityRole="button"
              accessibilityLabel="Choose Planner account"
            >
              <Text style={styles.dateText}>{selectedAccountName}</Text>
            </Pressable>
            <View style={styles.hintRow}>
              <CaptionText style={styles.hint}>
                Income adds to the account; expense subtracts.{' '}
              </CaptionText>
              <Pressable
                onPress={() => {
                  Alert.alert(
                    'Add an account?',
                    'Do you want to add a Planner account?',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Confirm',
                        onPress: () => guardedPush(router, ADD_ACCOUNT),
                      },
                    ]
                  );
                }}
                hitSlop={6}
                accessibilityRole="link"
                accessibilityLabel="Click here to add an account"
              >
                <CaptionText style={styles.hintLink}>Click here</CaptionText>
              </Pressable>
              <CaptionText style={styles.hint}> to add an account.</CaptionText>
            </View>
          </>
        ) : null}

        {showTransferAccounts ? (
          <>
            <CaptionText style={styles.label}>From</CaptionText>
            <Pressable
              style={styles.input}
              onPress={() => openAccountSheet('from')}
              accessibilityRole="button"
              accessibilityLabel="Choose From account"
            >
              <Text style={styles.dateText}>{fromAccountName}</Text>
            </Pressable>
            <CaptionText style={styles.label}>To</CaptionText>
            <Pressable
              style={styles.input}
              onPress={() => openAccountSheet('to')}
              accessibilityRole="button"
              accessibilityLabel="Choose To account"
            >
              <Text style={styles.dateText}>{toAccountName}</Text>
            </Pressable>
            <CaptionText style={styles.hint}>
              Moves this amount from one Planner account to another. Uses your
              account currency.
            </CaptionText>
          </>
        ) : null}

        <CaptionText style={styles.label}>Note (optional)</CaptionText>
        <TextInput
          style={[styles.input, styles.noteInput]}
          value={note}
          onChangeText={setNote}
          onFocus={() => {
            noteFocusedRef.current = true;
            if (Keyboard.isVisible()) revealNote();
          }}
          onBlur={() => {
            noteFocusedRef.current = false;
          }}
          onContentSizeChange={() => {
            if (noteFocusedRef.current && Keyboard.isVisible()) revealNote();
          }}
          placeholder="Add a short note"
          placeholderTextColor={colors.inkSoft}
          multiline
          maxLength={500}
          textAlignVertical="top"
          accessibilityLabel="Optional note"
        />
        <CaptionText style={styles.counter}>{note.length}/500</CaptionText>
        </View>

        {displayError ? <Text style={styles.error}>{displayError}</Text> : null}

        {onDelete ? (
          <Pressable
            style={({ pressed }) => [
              styles.danger,
              (busy || deleteBusy) && styles.disabled,
              pressed && !deleteBusy && styles.dangerPressed,
            ]}
            onPress={onDelete}
            disabled={busy || deleteBusy}
            accessibilityRole="button"
            accessibilityLabel="Delete transaction"
          >
            {deleteBusy ? (
              <ActivityIndicator color={colors.danger} />
            ) : (
              <Text style={styles.dangerText}>Delete</Text>
            )}
          </Pressable>
        ) : null}

        <AmountCalculatorSheet
          visible={showAmountCalc}
          initialAmount={amount}
          currency={currency}
          onCancel={() => setShowAmountCalc(false)}
          onApply={(formatted) => {
            setAmount(formatted);
            setVoiceFilled(true);
            setLocalError(null);
            setShowAmountCalc(false);
          }}
        />

        <Modal
          visible={showRepeatSheet}
          transparent
          animationType="fade"
          onRequestClose={() => setShowRepeatSheet(false)}
        >
          <Pressable
            style={styles.sheetScrim}
            onPress={() => setShowRepeatSheet(false)}
            accessibilityLabel="Dismiss repeat options"
          >
            <Pressable
              style={styles.sheet}
              onPress={(e) => e.stopPropagation()}
              accessibilityViewIsModal
            >
              <TitleText style={styles.sheetTitle}>Repeat</TitleText>
              <CaptionText style={styles.sheetSubtitle}>
                How often should this show up in Transactions?
              </CaptionText>
              <ScrollView style={styles.sheetList}>
                {presetOptions.map((preset) => {
                  const selected =
                    preset.id === 'none'
                      ? repeatRule == null
                      : preset.id === 'custom'
                        ? false
                        : preset.rule !== null &&
                          preset.rule !== 'custom' &&
                          repeatRule?.cadence === preset.rule.cadence &&
                          JSON.stringify(repeatRule.byweekday ?? null) ===
                            JSON.stringify(preset.rule.byweekday ?? null) &&
                          repeatRule.endsMode === 'never';
                  return (
                    <Pressable
                      key={preset.id}
                      style={[
                        styles.sheetRow,
                        selected && styles.sheetRowSelected,
                      ]}
                      onPress={() => {
                        if (preset.rule === 'custom') {
                          setShowRepeatSheet(false);
                          setShowCustomSheet(true);
                          return;
                        }
                        setRepeatRule(preset.rule);
                        setShowRepeatSheet(false);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                    >
                      <StrongText
                        style={[
                          styles.sheetRowText,
                          selected && styles.sheetRowTextSelected,
                        ]}
                      >
                        {preset.label}
                      </StrongText>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <Pressable
                style={styles.sheetCancel}
                onPress={() => setShowRepeatSheet(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
              >
                <StrongText style={{ color: colors.green[700] }}>Cancel</StrongText>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>

        <RepeatCustomSheet
          visible={showCustomSheet}
          startDate={occurredAt}
          timeZone={timeZone}
          initial={repeatRule}
          onCancel={() => setShowCustomSheet(false)}
          onSave={(rule) => {
            setRepeatRule(rule);
            setShowCustomSheet(false);
          }}
        />

        <Modal
          visible={showAccountSheet}
          transparent
          animationType="fade"
          onRequestClose={() => setShowAccountSheet(false)}
        >
          <Pressable
            style={styles.sheetScrim}
            onPress={() => setShowAccountSheet(false)}
            accessibilityLabel="Dismiss account options"
          >
            <Pressable
              style={styles.sheet}
              onPress={(e) => e.stopPropagation()}
              accessibilityViewIsModal
            >
              <TitleText style={styles.sheetTitle}>{accountSheetTitle}</TitleText>
              <CaptionText style={styles.sheetSubtitle}>
                {accountSheetSubtitle}
              </CaptionText>
              <ScrollView style={styles.sheetList}>
                {accountSheetKind === 'optional' ? (
                  <Pressable
                    style={[
                      styles.sheetRow,
                      vehicleId == null && styles.sheetRowSelected,
                    ]}
                    onPress={() => {
                      setVehicleId(null);
                      setShowAccountSheet(false);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: vehicleId == null }}
                  >
                    <StrongText
                      style={[
                        styles.sheetRowText,
                        vehicleId == null && styles.sheetRowTextSelected,
                      ]}
                    >
                      None
                    </StrongText>
                  </Pressable>
                ) : null}
                {accounts.map((account) => {
                  const selected =
                    accountSheetKind === 'to'
                      ? transferToVehicleId === account.id
                      : vehicleId === account.id;
                  const blocked =
                    (accountSheetKind === 'from' &&
                      transferToVehicleId === account.id) ||
                    (accountSheetKind === 'to' && vehicleId === account.id);
                  return (
                    <Pressable
                      key={account.id}
                      style={[
                        styles.sheetRow,
                        selected && styles.sheetRowSelected,
                        blocked && styles.disabled,
                      ]}
                      onPress={() => {
                        if (blocked) return;
                        if (accountSheetKind === 'to') {
                          setTransferToVehicleId(account.id);
                        } else {
                          setVehicleId(account.id);
                        }
                        setShowAccountSheet(false);
                      }}
                      disabled={blocked}
                      accessibilityRole="button"
                      accessibilityState={{ selected, disabled: blocked }}
                    >
                      <StrongText
                        style={[
                          styles.sheetRowText,
                          selected && styles.sheetRowTextSelected,
                        ]}
                      >
                        {account.name}
                      </StrongText>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <Pressable
                style={styles.sheetCancel}
                onPress={() => setShowAccountSheet(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
              >
                <StrongText style={{ color: colors.green[700] }}>
                  Cancel
                </StrongText>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>
      </ScrollView>

      <View style={styles.footer}>
        {allowVoice ? (
          <MicButton
            listening={voice.listening}
            onPress={() => voice.toggle()}
            disabled={busy || deleteBusy}
          />
        ) : null}
        <Pressable
          style={({ pressed }) => [
            styles.primary,
            (busy || deleteBusy) && styles.disabled,
            pressed && !busy && styles.primaryPressed,
          ]}
          onPress={handleSubmit}
          disabled={busy || deleteBusy}
          accessibilityRole="button"
          accessibilityLabel={submitLabel}
        >
          {busy ? (
            <ActivityIndicator color={colors.inkInverse} />
          ) : (
            <Text style={styles.primaryText}>{submitLabel}</Text>
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  scroll: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  content: {
    paddingHorizontal: space.screen,
    paddingVertical: space.md,
    gap: 16,
    paddingBottom: space.lg,
  },
  amountCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: 18,
    paddingVertical: 20,
    gap: 10,
  },
  amountMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  amountMetaLabel: {
    color: colors.inkMuted,
    fontSize: 13,
    letterSpacing: 0,
  },
  amountMetaCurrency: {
    color: colors.inkMuted,
    fontSize: 12,
  },
  amountInput: {
    ...typography.amount,
    fontSize: 36,
    lineHeight: 42,
    letterSpacing: -1.2,
    color: colors.ink,
    padding: 0,
    margin: 0,
  },
  amountPlaceholder: {
    color: colors.inkSoft,
  },
  formCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 14,
  },
  detailsHeading: {
    color: colors.ink,
    fontSize: 15,
    letterSpacing: 0,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: space.screen,
    paddingTop: space.md,
    paddingBottom: space.md + 4,
    backgroundColor: colors.canvas,
  },
  label: {
    marginTop: space.sm,
    color: colors.inkMuted,
    fontSize: 13,
    letterSpacing: 0,
  },
  categoryLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  categoryLabel: {
    color: colors.ink,
    fontSize: 15,
    letterSpacing: 0,
  },
  labelTight: {
    color: colors.inkMuted,
    fontSize: 13,
    marginBottom: space.sm,
    letterSpacing: 0,
  },
  hint: {
    color: colors.inkMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  hintRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  hintLink: {
    color: colors.green[700],
    fontFamily: fonts.bodyStrong,
    textDecorationLine: 'underline',
    fontSize: 12,
  },
  dateRepeatRow: {
    flexDirection: 'column',
    gap: space.md,
    alignItems: 'stretch',
  },
  dateCol: {
    width: '100%',
  },
  dateColFull: {
    width: '100%',
  },
  repeatCol: {
    width: '100%',
  },
  segment: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 4,
  },
  segmentBtn: {
    flex: 1,
    height: 42,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  segmentBtnSelected: {
    backgroundColor: colors.green[700],
  },
  /** Disabled Transfer chip: soft muted fill. */
  segmentBtnDisabled: {
    backgroundColor: colors.surfaceMuted,
  },
  segmentText: {
    color: colors.green[700],
    fontSize: 14,
  },
  segmentTextSelected: {
    color: colors.inkInverse,
  },
  segmentTextDisabled: {
    color: colors.inkSoft,
  },
  input: {
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 0,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 14,
    paddingVertical: 14,
    justifyContent: 'center',
    ...typography.body,
    fontSize: 15,
    color: colors.ink,
  },
  inputHighlight: {
    borderWidth: 1,
    borderColor: colors.green[700],
  },
  repeatActive: {
    borderWidth: 1,
    borderColor: colors.green[700],
    backgroundColor: colors.green[50],
  },
  repeatActiveText: {
    color: colors.green[700],
    fontFamily: fonts.bodyStrong,
  },
  dateText: {
    ...typography.body,
    fontSize: 15,
    color: colors.ink,
  },
  doneDate: {
    alignSelf: 'flex-end',
    paddingVertical: space.xs,
  },
  noteInput: {
    minHeight: 80,
    paddingVertical: 14,
  },
  counter: {
    alignSelf: 'flex-end',
    color: colors.inkMuted,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  chip: {
    paddingHorizontal: 10,
    height: 34,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipSelected: {
    borderColor: colors.green[700],
    backgroundColor: colors.green[50],
  },
  chipText: {
    ...typography.caption,
    fontSize: 12,
    letterSpacing: 0,
    color: colors.ink,
  },
  chipTextSelected: {
    color: colors.green[700],
    fontFamily: fonts.bodyStrong,
  },
  primary: {
    flex: 1,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.green[700],
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  primaryPressed: {
    backgroundColor: colors.primaryPressed,
    transform: [{ scale: 0.98 }],
  },
  primaryText: {
    fontFamily: fonts.bodyStrong,
    fontSize: 16,
    lineHeight: 24,
    color: colors.inkInverse,
  },
  danger: {
    marginTop: space.md,
    height: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  dangerPressed: {
    backgroundColor: colors.surfaceMuted,
    transform: [{ scale: 0.98 }],
  },
  dangerText: {
    fontFamily: fonts.bodyStrong,
    fontSize: 16,
    lineHeight: 24,
    color: colors.danger,
  },
  disabled: {
    opacity: 0.6,
  },
  error: {
    ...typography.caption,
    color: colors.danger,
  },
  voiceBanner: {
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    gap: space.xs,
    marginBottom: space.xs,
  },
  voiceLive: {
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    gap: space.xs,
    marginBottom: space.xs,
  },
  voiceLiveTitle: {
    color: colors.ink,
  },
  voiceLiveBody: {
    color: colors.inkMuted,
    ...typography.body,
    fontSize: 14,
    lineHeight: 20,
  },
  voiceTitle: {
    color: colors.ink,
  },
  voiceBody: {
    color: colors.inkMuted,
    ...typography.body,
    fontSize: 14,
    lineHeight: 20,
  },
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
    maxHeight: '70%',
  },
  sheetTitle: {
    color: colors.ink,
  },
  sheetSubtitle: {
    color: colors.inkMuted,
    marginTop: space.xs,
    marginBottom: space.md,
  },
  sheetList: {
    maxHeight: 360,
  },
  sheetRow: {
    minHeight: 48,
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.sm,
    borderRadius: radius.md,
    justifyContent: 'center',
  },
  sheetRowSelected: {
    backgroundColor: colors.green[50],
  },
  sheetRowText: {
    color: colors.ink,
  },
  sheetRowTextSelected: {
    color: colors.green[700],
  },
  sheetCancel: {
    marginTop: space.md,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
}

