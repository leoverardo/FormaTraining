import { useState } from 'react';
import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { CheckCircle } from 'lucide-react-native';
import { Button, Card, Input, Screen, Txt } from '../components/ui';
import api, { apiErrorMessage } from '../services/api';
import { useTheme } from '../theme/theme';

/** Abre por link (upcoach://definir-senha?token=...) ou colando o código do e-mail. */
export default function SetPasswordScreen() {
  const params = useLocalSearchParams();
  const t = useTheme();
  const [token, setToken] = useState(String(params.token || ''));
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!token.trim()) { Alert.alert('Definir senha', 'Cole o código (token) recebido por e-mail.'); return; }
    if (password !== confirm) { Alert.alert('Definir senha', 'As senhas não coincidem.'); return; }
    if (password.length < 6) { Alert.alert('Definir senha', 'A senha deve ter pelo menos 6 caracteres.'); return; }
    setLoading(true);
    try {
      await api.post('/auth/set-password', { token: token.trim(), newPassword: password });
      setDone(true);
    } catch (err) {
      Alert.alert('Definir senha', apiErrorMessage(err, 'Link inválido ou expirado.'));
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <Screen edges={[]}>
        <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 28 }}>
          <CheckCircle size={44} color={t.successText} />
          <Txt style={{ fontSize: 18, fontWeight: '700' }}>Senha definida!</Txt>
          <Txt variant="muted">Agora você pode entrar no app.</Txt>
          <Button title="Ir para o login" onPress={() => router.replace('/login')} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={[]}>
      <Txt variant="muted">Escolha uma senha para acessar a plataforma.</Txt>
      {!params.token ? <Input label="Código do e-mail (token)" autoCapitalize="none" value={token} onChangeText={setToken} /> : null}
      <Input label="Nova senha" secureTextEntry placeholder="Mínimo 6 caracteres" value={password} onChangeText={setPassword} />
      <Input label="Confirmar senha" secureTextEntry value={confirm} onChangeText={setConfirm} />
      <Button title="Salvar senha" loading={loading} onPress={submit} />
    </Screen>
  );
}
