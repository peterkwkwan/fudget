import 'react-native-gesture-handler';

import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
} from '@expo-google-fonts/dm-sans';
import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces';
import { useFonts } from 'expo-font';
import {
  DarkTheme as NavDarkTheme,
  DefaultTheme,
  ThemeProvider as NavThemeProvider,
  Stack,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useMemo, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';

import { useCatchUpRecurring } from '@/hooks/useCatchUpRecurring';
import { useOfflineTransactionSync } from '@/hooks/useOfflineSync';
import { AuthProvider, useAuth } from '@/lib/auth';
import { AppQueryProvider } from '@/lib/query';
import {
  ThemeProvider as FudgetThemeProvider,
  useTheme,
} from '@/lib/ThemeProvider';

export { ErrorBoundary } from 'expo-router';

SplashScreen.preventAutoHideAsync();

/**
 * Keep native splash up until fonts + auth session are ready.
 * Profile sync is not part of this gate (see AuthProvider).
 */
function SplashController({ fontsReady }: { fontsReady: boolean }) {
  const { loading } = useAuth();

  useEffect(() => {
    if (fontsReady && !loading) {
      void SplashScreen.hideAsync();
    }
  }, [fontsReady, loading]);

  return null;
}

/**
 * Always mount the root Stack on first render. AuthGate used to swap the
 * Stack for a spinner, which left screens (e.g. Transactions) calling useRouter()
 * outside NavigationContainer.
 */
function RootNavigator() {
  // Prefer local identity over live JWT so offline cold start (expired token
  // + failed refresh) still opens tabs against SQLite instead of OAuth.
  const { user } = useAuth();
  const signedIn = Boolean(user);
  // Fill missing recurring transaction rows when signed in / returning to app.
  useCatchUpRecurring();
  // Push then pull when the offline flag is on. No-op while the flag is false.
  useOfflineTransactionSync();

  return (
    <Stack>
      {/* Cold launch resolves `/`. `(tabs)/index` owns `/` when signed in;
          `(auth)/index` must own `/` when signed out (no local user on
          first paint), or Expo Router shows +not-found. */}
      {/* Always mounted: Google OAuth returns to fudget://auth/callback →
          `/auth/callback`. Must not live under Stack.Protected or the handoff
          404s before session flips. */}
      <Stack.Screen name="auth" options={{ headerShown: false }} />
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="transaction" options={{ headerShown: false }} />
        <Stack.Screen name="stats" options={{ headerShown: false }} />
        <Stack.Screen name="planner" options={{ headerShown: false }} />
        <Stack.Screen name="recurring" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

function ThemedNavigation({ children }: { children: ReactNode }) {
  const { colors, isDark } = useTheme();
  const navTheme = useMemo(
    () => ({
      ...(isDark ? NavDarkTheme : DefaultTheme),
      colors: {
        ...(isDark ? NavDarkTheme.colors : DefaultTheme.colors),
        primary: colors.green[700],
        background: colors.canvas,
        card: colors.surface,
        text: colors.ink,
        border: colors.chromeBorder,
        notification: colors.green[700],
      },
    }),
    [colors, isDark]
  );

  return <NavThemeProvider value={navTheme}>{children}</NavThemeProvider>;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Fraunces_600SemiBold,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
  });

  const fontsReady = fontsLoaded || fontError != null;

  return (
    <GestureHandlerRootView style={styles.root}>
      <FudgetThemeProvider>
        <AppQueryProvider>
          <AuthProvider>
            <ThemedNavigation>
              <SplashController fontsReady={fontsReady} />
              <RootNavigator />
            </ThemedNavigation>
          </AuthProvider>
        </AppQueryProvider>
      </FudgetThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
