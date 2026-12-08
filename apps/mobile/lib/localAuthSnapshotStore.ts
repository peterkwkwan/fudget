import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  LOCAL_AUTH_SNAPSHOT_KEY,
  parseLocalAuthSnapshot,
  type LocalAuthSnapshot,
} from '@/lib/localAuthSnapshot';

export async function loadLocalAuthSnapshot(): Promise<LocalAuthSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_AUTH_SNAPSHOT_KEY);
    return parseLocalAuthSnapshot(raw);
  } catch {
    return null;
  }
}

export async function saveLocalAuthSnapshot(
  snapshot: LocalAuthSnapshot
): Promise<void> {
  try {
    await AsyncStorage.setItem(
      LOCAL_AUTH_SNAPSHOT_KEY,
      JSON.stringify(snapshot)
    );
  } catch (err) {
    console.warn(
      '[auth] failed to persist local identity',
      err instanceof Error ? err.message : err
    );
  }
}

export async function clearLocalAuthSnapshot(): Promise<void> {
  try {
    await AsyncStorage.removeItem(LOCAL_AUTH_SNAPSHOT_KEY);
  } catch (err) {
    console.warn(
      '[auth] failed to clear local identity',
      err instanceof Error ? err.message : err
    );
  }
}
