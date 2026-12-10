import { Stack, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ArrowLeftIcon,
  CloseIcon,
  SearchIcon,
} from '@/components/icons';
import {
  ScrollEdgeHost,
  useScrollEdges,
} from '@/components/ScrollEdgeShadows';
import { CaptionText, StrongText, TitleText } from '@/components/StyledText';
import { TransactionSearchResultRow } from '@/components/TransactionSearchResultRow';
import {
  fonts,
  radius,
  space,
  type ThemeColors,
  type ThemeShadow,
} from '@/constants/theme';
import { useTransactionList } from '@/hooks/useTransactions';
import { useTheme } from '@/lib/ThemeProvider';
import {
  filterTransactionsBySearch,
  normalizeSearchQuery,
} from '@/lib/transactionSearch';

/**
 * Transactions → Search (Figma 41:188 / 41:209 / 41:230).
 * Filters all local/cloud list rows by category or note.
 */
export default function TransactionSearchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, shadow } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, shadow),
    [colors, shadow]
  );
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [query, setQuery] = useState('');
  const { allRows, isLoading } = useTransactionList();
  const { edges, scrollProps } = useScrollEdges();

  const trimmed = query.trim();
  const hasQuery = Boolean(normalizeSearchQuery(query));
  const results = useMemo(
    () => filterTransactionsBySearch(allRows ?? [], query),
    [allRows, query]
  );

  useEffect(() => {
    const handle = setTimeout(() => inputRef.current?.focus(), 250);
    return () => clearTimeout(handle);
  }, []);

  function openTxn(id: string) {
    router.push(`/transaction/${id}`);
  }

  const emptyIdle = !hasQuery;
  const waitingForData = hasQuery && allRows == null && isLoading;
  const emptyNoMatch = hasQuery && !waitingForData && results.length === 0;

  return (
    <>
      <Stack.Screen options={{ headerShown: false, title: 'Search' }} />
      <View
        style={[
          styles.host,
          { paddingTop: Math.max(insets.top, space.sm) + 4 },
        ]}
      >
        <View style={styles.header}>
          <Pressable
            style={({ pressed }) => [
              styles.backBtn,
              pressed && styles.backBtnPressed,
            ]}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Back to transactions"
          >
            <ArrowLeftIcon color={colors.green[700]} size={20} />
          </Pressable>
          <View style={styles.heading}>
            <CaptionText style={styles.eyebrow}>TRANSACTIONS</CaptionText>
            <TitleText style={styles.title} accessibilityRole="header">
              Search transactions
            </TitleText>
          </View>
        </View>

        <View style={styles.controls}>
          <View style={styles.field}>
            <SearchIcon color={colors.green[700]} size={20} />
            <TextInput
              ref={inputRef}
              value={query}
              onChangeText={setQuery}
              placeholder="Category or note"
              placeholderTextColor={colors.inkMuted}
              style={styles.input}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              clearButtonMode="never"
              accessibilityLabel="Search category or note"
            />
            {trimmed.length > 0 ? (
              <Pressable
                style={styles.clearBtn}
                onPress={() => setQuery('')}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
              >
                <CloseIcon color={colors.inkMuted} size={18} />
              </Pressable>
            ) : null}
          </View>
          <CaptionText style={styles.hint}>Searches all dates</CaptionText>
        </View>

        {emptyIdle ? (
          <View style={styles.stateBlock}>
            <View style={styles.stateIcon}>
              <SearchIcon color={colors.green[700]} size={23} />
            </View>
            <StrongText style={styles.stateTitle}>
              Find a past transaction
            </StrongText>
            <CaptionText style={styles.stateBody}>
              Try a category like “Groceries” or a note keyword like “airport”.
            </CaptionText>
          </View>
        ) : waitingForData ? (
          <View style={styles.stateBlock}>
            <ActivityIndicator color={colors.green[700]} />
          </View>
        ) : emptyNoMatch ? (
          <View style={styles.stateBlock}>
            <View style={styles.stateIcon}>
              <SearchIcon color={colors.green[700]} size={23} />
            </View>
            <StrongText style={styles.stateTitle}>
              No matching transactions
            </StrongText>
            <CaptionText style={styles.stateBody}>
              Nothing matched “{trimmed}”. Check your spelling or try a
              different category or note keyword.
            </CaptionText>
          </View>
        ) : (
          <ScrollEdgeHost edges={edges} style={styles.listHost}>
            <FlatList
              data={results}
              keyExtractor={(item) => item.id}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.listContent}
              {...scrollProps}
              ListHeaderComponent={
                <View style={styles.summary}>
                  <StrongText style={styles.summaryCount}>
                    {results.length}{' '}
                    {results.length === 1 ? 'result' : 'results'}
                  </StrongText>
                  <CaptionText style={styles.summarySort}>
                    Newest first
                  </CaptionText>
                </View>
              }
              renderItem={({ item, index }) => (
                <View
                  style={[
                    styles.rowWrap,
                    index === 0 && styles.rowWrapFirst,
                    index === results.length - 1 && styles.rowWrapLast,
                  ]}
                >
                  <TransactionSearchResultRow
                    transaction={item}
                    query={query}
                    hideSeparator={index === results.length - 1}
                    onPress={() => openTxn(item.id)}
                  />
                </View>
              )}
            />
          </ScrollEdgeHost>
        )}
      </View>
    </>
  );
}

function createStyles(colors: ThemeColors, themeShadow: ThemeShadow) {
  return StyleSheet.create({
    host: {
      flex: 1,
      backgroundColor: colors.canvas,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: space.screen,
      paddingTop: 10,
      paddingBottom: 22,
    },
    backBtn: {
      width: 40,
      height: 40,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      ...themeShadow.sm,
    },
    backBtnPressed: {
      backgroundColor: colors.surfaceMuted,
    },
    heading: {
      flex: 1,
      minWidth: 0,
      gap: 3,
    },
    eyebrow: {
      color: colors.inkMuted,
      fontSize: 11,
      lineHeight: 14,
      letterSpacing: 0.6,
      fontFamily: fonts.body,
      textTransform: 'uppercase',
    },
    title: {
      color: colors.ink,
      fontSize: 24,
      lineHeight: 30,
      letterSpacing: -0.7,
      fontFamily: fonts.pageTitle,
    },
    controls: {
      paddingHorizontal: space.screen,
      gap: 10,
      marginBottom: 4,
    },
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: 48,
      paddingLeft: 14,
      paddingRight: 2,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    input: {
      flex: 1,
      minWidth: 0,
      paddingVertical: 12,
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 15,
      lineHeight: 20,
    },
    clearBtn: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    hint: {
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.body,
    },
    stateBlock: {
      paddingTop: 86,
      paddingHorizontal: space.screen + 18,
      alignItems: 'center',
      gap: 10,
    },
    stateIcon: {
      width: 48,
      height: 48,
      borderRadius: 14,
      backgroundColor: colors.green[50],
      alignItems: 'center',
      justifyContent: 'center',
    },
    stateTitle: {
      color: colors.ink,
      fontSize: 17,
      lineHeight: 23,
      textAlign: 'center',
      fontFamily: fonts.bodyStrong,
    },
    stateBody: {
      color: colors.inkMuted,
      fontSize: 14,
      lineHeight: 19,
      textAlign: 'center',
      fontFamily: fonts.body,
    },
    listHost: {
      flex: 1,
      marginTop: 22,
    },
    listContent: {
      paddingHorizontal: space.screen,
      paddingBottom: space.xl,
      gap: 0,
    },
    summary: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    summaryCount: {
      color: colors.ink,
      fontSize: 14,
      lineHeight: 19,
      fontFamily: fonts.bodyStrong,
    },
    summarySort: {
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.body,
    },
    rowWrap: {
      backgroundColor: colors.surface,
      overflow: 'hidden',
    },
    rowWrapFirst: {
      borderTopLeftRadius: radius.lg,
      borderTopRightRadius: radius.lg,
    },
    rowWrapLast: {
      borderBottomLeftRadius: radius.lg,
      borderBottomRightRadius: radius.lg,
    },
  });
}
