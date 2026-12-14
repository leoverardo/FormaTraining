import { Alert, Platform } from 'react-native';

/**
 * Mesmo contrato do Alert.alert, mas funciona também no navegador
 * (no react-native-web o Alert.alert não exibe nada).
 * No web: com um botão de cancelar e uma ação usa confirm(); caso contrário usa alert()
 * e dispara a primeira ação que não é de cancelar.
 */
export function showAlert(title, message, buttons) {
  if (Platform.OS !== 'web') {
    Alert.alert(title, message, buttons);
    return;
  }
  const text = message ? `${title}\n\n${message}` : String(title ?? '');
  const actions = (buttons || []).filter((b) => b.style !== 'cancel');
  const cancel = (buttons || []).find((b) => b.style === 'cancel');
  if (cancel && actions.length) {
    if (globalThis.confirm?.(text)) actions[0].onPress?.();
    else cancel.onPress?.();
    return;
  }
  globalThis.alert?.(text);
  actions[0]?.onPress?.();
}
