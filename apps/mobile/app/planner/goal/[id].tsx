import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AmountCalculatorSheet } from '@/components/AmountCalculatorSheet';
import { ConnectionRequired } from '@/components/ConnectionRequired';
import { GoalForm } from '@/components/planner/GoalForm';
import { LinkedAccountLinks } from '@/components/planner/LinkedAccountLinks';
import { CaptionText, StrongText, TitleText } from '@/components/StyledText';
import {
  DISCLAIMER,
  GOAL_TYPE_LABELS,
  PLAN_CADENCE_LABELS,
} from '@/constants/planner';
import { fonts, radius, space, typography, type ThemeColors } from '@/constants/theme';
import { useTheme } from '@/lib/ThemeProvider';
import { useOfflineGates } from '@/hooks/useOfflineGates';
import { usePartnerLink } from '@/hooks/usePartner';
import {
  useContributionEvents,
  useLogContribution,
  usePartnerPlannerVehicles,
  usePlannerGoal,
  usePlannerVehicles,
  useSoftDeletePlannerGoal,
  useUpdatePlannerGoal,
} from '@/hooks/usePlanner';
import { useFormatMoney } from '@/hooks/useFormatMoney';
import { PLANNER_WRITE_OFFLINE_COPY } from '@/lib/offline/ux';
import { useAuth } from '@/lib/auth';
import { parseAmountInput } from '@/lib/money';
import { guardedPush } from '@/lib/navGuard';
import { isGrowthVehicle } from '@/lib/plannerChartFocus';
import {
  formatDateOnly,
  goalEffectiveSaved,
  goalPace,
  requiredContribution,
  type ProjectVehicleInput,
} from '@/lib/plannerMath';
import type { PlannerGoalInput } from '@/lib/plannerGoals';
import type { PlannerVehicle } from '@/lib/plannerVehicles';

function toProjectInput(v: PlannerVehicle): ProjectVehicleInput {
  return {
    balance: v.balance,
    annualRatePercent: v.annual_rate,
    growthMode: v.growth_mode,
    compoundPeriod: v.compound_period,
    planAmount: v.plan_amount,
    planCadence: v.plan_cadence,
  };
}

function editParamOn(edit: string | string[] | undefined): boolean {
  if (edit == null) return false;
  const v = Array.isArray(edit) ? edit[0] : edit;
  return v === '1' || v === 'true';
}

export default function GoalDetailScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { currency, format } = useFormatMoney();
  const { id, edit } = useLocalSearchParams<{
    id: string;
    edit?: string | string[];
  }>();
  const router = useRouter();
  const { user } = useAuth();
  const goalQuery = usePlannerGoal(id);
  const vehicles = usePlannerVehicles();
  const partnerLink = usePartnerLink();
  const isPaired = partnerLink.data?.status === 'active';
  const partnerId = isPaired ? partnerLink.data?.partnerId : null;
  const partnerVehicles = usePartnerPlannerVehicles(partnerId);
  const { plannerWriteBlocked } = useOfflineGates();
  const events = useContributionEvents(id);
  const update = useUpdatePlannerGoal(id!);
  const remove = useSoftDeletePlannerGoal();
  const log = useLogContribution(id!);
  const [error, setError] = useState<string | null>(null);
  const allVehicles = [
    ...(vehicles.data ?? []),
    ...(isPaired ? (partnerVehicles.data ?? []) : []),
  ];
  const [mode, setMode] = useState<'view' | 'edit'>(() =>
    editParamOn(edit) ? 'edit' : 'view'
  );
  const [contribAmount, setContribAmount] = useState('');
  const [contribNote, setContribNote] = useState('');
  const [contribError, setContribError] = useState<string | null>(null);
  const [showContribCalc, setShowContribCalc] = useState(false);

  async function onSubmit(input: PlannerGoalInput) {
    setError(null);
    try {
      await update.mutateAsync(input);
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(tabs)/planner');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update goal.');
    }
  }

  function onDelete() {
    Alert.alert('Delete goal?', 'This hides the goal from Planner.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await remove.mutateAsync(id!);
              router.back();
            } catch (err) {
              setError(
                err instanceof Error ? err.message : 'Could not delete goal.'
              );
            }
          })();
        },
      },
    ]);
  }

  async function onLogContribution() {
    setContribError(null);
    const amount = parseAmountInput(contribAmount);
    if (!(amount > 0) || Number.isNaN(amount)) {
      setContribError('Enter an amount greater than zero.');
      return;
    }
    try {
      await log.mutateAsync({
        amount,
        contributed_at: formatDateOnly(new Date()),
        note: contribNote.trim() || null,
      });
      setContribAmount('');
      setContribNote('');
      void goalQuery.refetch();
      void events.refetch();
    } catch (err) {
      setContribError(
        err instanceof Error ? err.message : 'Could not log contribution.'
      );
    }
  }

  const headerEdit = useMemo(
    () => (
      <Pressable
        onPress={() => setMode('edit')}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Edit goal"
        style={styles.headerEdit}
      >
        <CaptionText style={styles.secondaryText}>Edit</CaptionText>
      </Pressable>
    ),
    []
  );

  if (goalQuery.isLoading) {
    return (
      <View style={styles.centered}>
        <Stack.Screen options={{ title: 'Goal' }} />
        <ActivityIndicator size="large" color={colors.green[700]} />
      </View>
    );
  }

  const goal = goalQuery.data;
  if (!goal) {
    return (
      <View style={styles.centered}>
        <Stack.Screen options={{ title: 'Goal' }} />
        <TitleText>Goal not found</TitleText>
        <Pressable style={styles.secondary} onPress={() => router.back()}>
          <CaptionText style={styles.secondaryText}>Back</CaptionText>
        </Pressable>
      </View>
    );
  }

  const linked = goal.vehicle_ids.length > 0;
  const effectiveSaved = goalEffectiveSaved({
    currentSaved: goal.current_saved,
    vehicleIds: goal.vehicle_ids,
    vehicles: allVehicles,
  });
  const linkedAccounts = allVehicles
    .filter((v) => goal.vehicle_ids.includes(v.id))
    .map((v) => ({
      id: v.id,
      name: v.name,
      tappable: v.user_id === user?.id,
    }));

  if (mode === 'edit') {
    if (plannerWriteBlocked) {
      return (
        <View style={styles.container}>
          <Stack.Screen options={{ title: 'Edit goal' }} />
          <ConnectionRequired message={PLANNER_WRITE_OFFLINE_COPY} />
        </View>
      );
    }
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ title: 'Edit goal' }} />
        <GoalForm
          vehicles={vehicles.data ?? []}
          partnerVehicles={isPaired ? (partnerVehicles.data ?? []) : []}
          partnerLabel={partnerLink.data?.partnerDisplayName ?? null}
          initial={{
            name: goal.name,
            goal_type: goal.goal_type,
            target_amount: String(goal.target_amount),
            target_date: goal.target_date,
            current_saved: String(goal.current_saved),
            plan_amount:
              goal.plan_amount != null ? String(goal.plan_amount) : '',
            plan_cadence: goal.plan_cadence,
            notes: goal.notes ?? '',
            vehicle_ids: goal.vehicle_ids,
          }}
          submitLabel="Save"
          busy={update.isPending}
          error={error}
          allowCurrentSaved
          onSubmit={(input) => void onSubmit(input)}
          onDelete={onDelete}
          deleteBusy={remove.isPending}
        />
      </View>
    );
  }

  const linkedGrowth = allVehicles.filter(
    (v) => goal.vehicle_ids.includes(v.id) && isGrowthVehicle(v)
  );
  const pace = goalPace({
    targetAmount: goal.target_amount,
    currentSaved: effectiveSaved,
    targetDate: goal.target_date,
    createdAt: goal.created_at,
    linkedVehicles: linkedGrowth.map(toProjectInput),
    planAmount: goal.plan_amount,
    planCadence: goal.plan_cadence,
  });
  const need = requiredContribution({
    targetAmount: goal.target_amount,
    currentSaved: effectiveSaved,
    targetDate: goal.target_date,
    cadence: goal.plan_cadence ?? 'monthly',
  });

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen
        options={{
          title: goal.name,
          headerRight: () => headerEdit,
        }}
      />
      <CaptionText style={styles.disclaimer}>{DISCLAIMER}</CaptionText>

      <TitleText style={styles.title}>{goal.name}</TitleText>
      <CaptionText style={styles.muted}>
        {GOAL_TYPE_LABELS[goal.goal_type]}
      </CaptionText>

      <View style={styles.progressBlock}>
        <StrongText style={styles.amount}>
          {format(effectiveSaved)}
          <CaptionText style={styles.muted}>
            {' '}
            of {format(goal.target_amount)}
          </CaptionText>
        </StrongText>
        <View style={styles.barTrack}>
          <View
            style={[
              styles.barFill,
              { width: `${Math.min(100, pace.progressPct)}%` },
            ]}
          />
        </View>
        <CaptionText style={styles.muted}>
          {pace.progressPct}% ·{' '}
          {pace.status === 'ahead'
            ? 'Ahead'
            : pace.status === 'behind'
              ? 'Behind'
              : pace.status === 'on_track'
                ? 'On track'
                : 'No target date'}
          {need != null
            ? ` · ~${format(need)}/${goal.plan_cadence ? PLAN_CADENCE_LABELS[goal.plan_cadence].toLowerCase() : 'month'} needed`
            : ''}
        </CaptionText>
        {linked ? (
          <LinkedAccountLinks
            accounts={linkedAccounts}
            label="Progress from linked accounts:"
            trailingPeriod
            onPressAccount={(accountId) =>
              guardedPush(router, `/planner/vehicle/${accountId}`)
            }
          />
        ) : null}
        {goal.plan_amount != null && goal.plan_cadence ? (
          <CaptionText style={styles.muted}>
            Plan: {format(goal.plan_amount)}{' '}
            {PLAN_CADENCE_LABELS[goal.plan_cadence].toLowerCase()}
          </CaptionText>
        ) : null}
      </View>

      {linked ? (
        <>
          <TitleText style={styles.section}>Contributions</TitleText>
          <CaptionText style={styles.hint}>
            Progress comes from linked accounts. Unlink accounts in Edit to log
            manual contributions.
          </CaptionText>
        </>
      ) : (
        <>
          <TitleText style={styles.section}>Log contribution</TitleText>
          <CaptionText style={styles.hint}>
            Updates progress only — does not create a Transaction.
          </CaptionText>
          <Pressable
            style={[styles.input, styles.amountField]}
            onPress={() => {
              Keyboard.dismiss();
              setShowContribCalc(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Contribution amount (${currency})`}
            accessibilityHint="Opens calculator"
          >
            <Text
              style={[
                styles.amountFieldText,
                !contribAmount && styles.amountPlaceholder,
              ]}
            >
              {contribAmount || `Amount (${currency})`}
            </Text>
          </Pressable>
          <TextInput
            style={styles.input}
            value={contribNote}
            onChangeText={setContribNote}
            placeholder="Note (optional)"
            placeholderTextColor={colors.inkMuted}
          />
          {contribError ? (
            <CaptionText style={styles.error}>{contribError}</CaptionText>
          ) : null}
          <Pressable
            style={({ pressed }) => [
              styles.primary,
              pressed && styles.primaryPressed,
            ]}
            onPress={() => void onLogContribution()}
            disabled={log.isPending}
          >
            {log.isPending ? (
              <ActivityIndicator color={colors.inkInverse} />
            ) : (
              <StrongText style={styles.primaryText}>
                Log contribution
              </StrongText>
            )}
          </Pressable>

          <TitleText style={styles.section}>History</TitleText>
          {events.isLoading ? (
            <ActivityIndicator color={colors.green[700]} />
          ) : (events.data?.length ?? 0) === 0 ? (
            <CaptionText style={styles.muted}>No contributions yet.</CaptionText>
          ) : (
            (events.data ?? []).map((e) => (
              <View key={e.id} style={styles.eventRow}>
                <StrongText>{format(e.amount)}</StrongText>
                <CaptionText style={styles.muted}>
                  {e.contributed_at}
                  {e.note ? ` · ${e.note}` : ''}
                </CaptionText>
              </View>
            ))
          )}
        </>
      )}

      <AmountCalculatorSheet
        visible={showContribCalc}
        initialAmount={contribAmount}
        currency={currency}
        title="Contribution"
        onCancel={() => setShowContribCalc(false)}
        onApply={(formatted) => {
          setContribAmount(formatted);
          setContribError(null);
          setShowContribCalc(false);
        }}
      />
    </ScrollView>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: space.md, paddingBottom: space.xxl, gap: space.sm },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    backgroundColor: colors.canvas,
  },
  disclaimer: { color: colors.inkMuted, ...typography.caption },
  title: { color: colors.green[950] },
  muted: { color: colors.inkMuted },
  hint: { color: colors.inkMuted, marginBottom: space.xs },
  progressBlock: { gap: space.sm, marginVertical: space.sm },
  amount: { ...typography.amount, color: colors.ink },
  barTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  barFill: {
    height: 8,
    backgroundColor: colors.green[700],
  },
  section: {
    color: colors.green[950],
    marginTop: space.lg,
    fontSize: 20,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  amountField: {
    minHeight: 48,
    justifyContent: 'center',
  },
  amountFieldText: {
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
  amountPlaceholder: {
    color: colors.inkMuted,
  },
  primary: {
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.green[700],
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryPressed: { backgroundColor: colors.primaryPressed },
  primaryText: { color: colors.inkInverse },
  secondary: {
    alignSelf: 'flex-start',
    paddingHorizontal: space.md,
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    color: colors.green[700],
    fontFamily: fonts.bodyStrong,
  },
  headerEdit: {
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
    marginRight: space.xs,
  },
  eventRow: {
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 2,
  },
  error: { color: colors.danger },
});
}

