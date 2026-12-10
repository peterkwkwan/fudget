import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CategoryIconTile } from '@/components/CategoryIconTile';
import { ChevronRightIcon } from '@/components/icons';
import { CaptionText, StrongText } from '@/components/StyledText';
import { fonts, typography, type ThemeColors } from '@/constants/theme';
import { useFormatMoney } from '@/hooks/useFormatMoney';
import { useAuth } from '@/lib/auth';
import { deviceTimezone } from '@/lib/profile';
import { useTheme } from '@/lib/ThemeProvider';
import type { Transaction } from '@/lib/transactions';
import {
  categoryMatchesQuery,
  formatSearchResultDate,
  highlightMatches,
} from '@/lib/transactionSearch';

type Props = {
  transaction: Transaction;
  query: string;
  onPress: () => void;
  hideSeparator?: boolean;
};

/**
 * Search hit row — Figma results card: icon, highlighted category/note,
 * amount + compact date, chevron.
 */
export function TransactionSearchResultRow({
  transaction,
  query,
  onPress,
  hideSeparator = false,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { format } = useFormatMoney();
  const { profile } = useAuth();
  const timeZone = profile?.timezone || deviceTimezone();

  const amountColor =
    transaction.type === 'income'
      ? colors.income
      : transaction.type === 'expense'
        ? colors.expense
        : colors.ink;
  const amountLabel =
    transaction.type === 'transfer'
      ? format(transaction.amount)
      : `${transaction.type === 'expense' ? '−' : '+'}${format(transaction.amount)}`;

  const catMatch = categoryMatchesQuery(transaction.category, query);
  const note = transaction.note?.trim() ?? '';
  const noteParts = note ? highlightMatches(note, query) : [];
  const showNote = Boolean(note) && !catMatch;
  const dateLabel = formatSearchResultDate(transaction.occurred_at, timeZone);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        hideSeparator && styles.rowNoSeparator,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${transaction.category}, ${amountLabel}, ${dateLabel}${
        note ? `, ${note}` : ''
      }`}
    >
      <CategoryIconTile
        category={transaction.category}
        type={transaction.type}
      />
      <View style={styles.middle}>
        <StrongText
          style={[styles.category, catMatch && styles.categoryMatch]}
          numberOfLines={1}
        >
          {transaction.category}
        </StrongText>
        {showNote ? (
          <Text style={styles.note} numberOfLines={2}>
            {noteParts.map((part, i) => (
              <Text
                key={i}
                style={part.match ? styles.noteMatch : styles.notePlain}
              >
                {part.text}
              </Text>
            ))}
          </Text>
        ) : null}
      </View>
      <View style={styles.right}>
        <StrongText style={[styles.amount, { color: amountColor }]}>
          {amountLabel}
        </StrongText>
        <CaptionText style={styles.date}>{dateLabel}</CaptionText>
      </View>
      <ChevronRightIcon color={colors.inkMuted} size={14} />
    </Pressable>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    row: {
      minHeight: 72,
      paddingVertical: 14,
      paddingHorizontal: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    rowNoSeparator: {
      borderBottomWidth: 0,
    },
    pressed: {
      backgroundColor: colors.surfaceMuted,
    },
    middle: {
      flex: 1,
      minWidth: 0,
      gap: 4,
    },
    category: {
      color: colors.ink,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.body,
    },
    categoryMatch: {
      color: colors.green[700],
      fontFamily: fonts.bodyStrong,
    },
    note: {
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 16,
    },
    notePlain: {
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.body,
    },
    noteMatch: {
      color: colors.green[700],
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.bodyStrong,
    },
    right: {
      alignItems: 'flex-end',
      gap: 4,
      flexShrink: 0,
    },
    amount: {
      ...typography.amount,
      fontSize: 12,
      lineHeight: 16,
      letterSpacing: -0.3,
      fontFamily: fonts.bodyStrong,
    },
    date: {
      color: colors.inkMuted,
      fontSize: 11,
      lineHeight: 15,
      fontFamily: fonts.body,
    },
  });
}
