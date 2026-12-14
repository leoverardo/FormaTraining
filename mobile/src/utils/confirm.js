import { showAlert } from './alert';

/** Pede confirmação antes de uma ação destrutiva (Alert nativo; confirm() no web). */
export function confirmAction(title, message, onConfirm, confirmText = 'Remover') {
  showAlert(title, message, [
    { text: 'Cancelar', style: 'cancel' },
    { text: confirmText, style: 'destructive', onPress: onConfirm },
  ]);
}
