import { Alert, Platform } from 'react-native';

/** Pede confirmação antes de uma ação destrutiva (Alert nativo; confirm() no web). */
export function confirmAction(title, message, onConfirm, confirmText = 'Remover') {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancelar', style: 'cancel' },
    { text: confirmText, style: 'destructive', onPress: onConfirm },
  ]);
}
