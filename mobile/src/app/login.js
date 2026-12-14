import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { Button, Card, Input, Screen, Txt } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { apiErrorMessage } from '../services/api';
import { useTheme } from '../theme/theme';
import { canPurchasePlatformPlan } from '../utils/billing';

const brandIcon = require('../../assets/brand-icon.png');

// Contas do seed do backend (mesmas do login web). Só aparecem em desenvolvimento.
const devAccounts = [['Trainer', 'trainer@test.com'], ['Aluno', 'aluno@test.com']];

export default function LoginScreen() {
  const { login } = useAuth();
  const t = useTheme();
  const [form, setForm] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    if (!form.email || !form.password) {
      setError('Informe e-mail e senha.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await login(form.email.trim(), form.password);
      router.replace('/');
    } catch (err) {
      setError(apiErrorMessage(err, 'E-mail ou senha incorretos.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} contentStyle={{ flexGrow: 1, justifyContent: 'center' }}>
        <View style={{ alignItems: 'center', marginBottom: 8 }}>
          <Image source={brandIcon} style={styles.logo} />
          <Text style={[styles.brand, { color: t.text }]}>UpCoach</Text>
        </View>
        <Card style={{ gap: 14 }}>
          <View>
            <Text style={{ fontSize: 22, fontWeight: '700', color: t.text }}>Bem-vindo de volta</Text>
            <Txt variant="muted">Entre com suas credenciais para continuar.</Txt>
          </View>
          <Input
            label="E-mail"
            placeholder="seu@email.com"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            value={form.email}
            onChangeText={(email) => setForm((p) => ({ ...p, email }))}
          />
          <Input
            label="Senha"
            placeholder="••••••••"
            secureTextEntry
            autoComplete="password"
            value={form.password}
            onChangeText={(password) => setForm((p) => ({ ...p, password }))}
            onSubmitEditing={handleSubmit}
          />
          {error ? <Txt color={t.dangerText}>{error}</Txt> : null}
          <Button title="Entrar" icon={ChevronRight} loading={loading} onPress={handleSubmit} />
        </Card>

        <Card style={{ gap: 10 }}>
          <Txt variant="strong">Ainda não tem conta?</Txt>
          <Button variant="outline" title="Sou aluno — criar conta" onPress={() => router.push('/cadastro-aluno')} />
          {canPurchasePlatformPlan
            ? <Button variant="outline" title="Sou personal — começar agora" onPress={() => router.push('/cadastro')} />
            : <Txt variant="small" style={{ textAlign: 'center' }}>Personal: o cadastro e a assinatura são feitos pelo site do Forma Training. Depois é só entrar aqui com seu e-mail e senha.</Txt>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14 }}>
            <Txt variant="link" onPress={() => router.push('/definir-senha')}>Definir senha</Txt>
            {canPurchasePlatformPlan ? <Txt variant="link" onPress={() => router.push('/pagamento')}>Status do pagamento</Txt> : null}
            <Txt variant="link" onPress={() => router.push('/legal/termos')}>Termos</Txt>
            <Txt variant="link" onPress={() => router.push('/legal/privacidade')}>Privacidade</Txt>
          </View>
        </Card>

        {__DEV__ ? (
          <Card style={{ backgroundColor: t.surfaceSubtle }}>
            <Txt variant="small" style={{ fontWeight: '600', marginBottom: 6 }}>CREDENCIAIS DE TESTE</Txt>
            {devAccounts.map(([role, email]) => (
              <Pressable key={email} onPress={() => setForm({ email, password: '123456' })} style={styles.devRow}>
                <Txt variant="muted">{role}</Txt>
                <Txt variant="small">{email}</Txt>
              </Pressable>
            ))}
          </Card>
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  logo: { width: 72, height: 72, borderRadius: 18 },
  brand: { fontSize: 24, fontWeight: '800', marginTop: 8 },
  devRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
});
