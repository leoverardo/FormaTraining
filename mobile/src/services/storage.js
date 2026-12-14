import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// SecureStore guarda o token no Keychain (iOS) / Keystore (Android).
// No navegador (expo web, usado só para desenvolvimento) cai para localStorage.
const isWeb = Platform.OS === 'web';

export const storage = {
  async get(key) {
    if (isWeb) return globalThis.localStorage?.getItem(key) ?? null;
    return SecureStore.getItemAsync(key);
  },
  async set(key, value) {
    if (isWeb) return globalThis.localStorage?.setItem(key, value);
    return SecureStore.setItemAsync(key, value);
  },
  async remove(key) {
    if (isWeb) return globalThis.localStorage?.removeItem(key);
    return SecureStore.deleteItemAsync(key);
  },
};

export const TOKEN_KEY = 'upcoach.token';
export const USER_KEY = 'upcoach.user';
export const ONBOARDING_KEY = 'upcoach.onboarding';
