import { useEffect, useRef } from 'react';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../contexts/AuthContext';
import { setPlanFeatureRequiredHandler, setSubscriptionBlockedHandler } from '../services/api';
import { showAlert } from '../utils/alert';
import { Loading } from '../components/ui';
import { useTheme } from '../theme/theme';

function RootNavigator() {
  const { user, loading, isTrainer, isOwner, isStudent, isLinkedStudent } = useAuth();
  const t = useTheme();
  const segments = useSegments();

  // Ao sair (ou quando o token expira) volta para o login,
  // em vez de ficar parado numa rota que deixou de existir.
  // Telas que funcionam sem login (cadastro, links de e-mail, páginas públicas e legais).
  const publicRoutes = ['login', 'cadastro', 'cadastro-aluno', 'definir-senha', 'pagamento', 'legal', 'p'];
  // Telas só para quem não entrou: com sessão ativa, levam para a área do perfil.
  const guestOnlyRoutes = ['login', 'cadastro', 'cadastro-aluno', 'definir-senha', 'pagamento'];
  useEffect(() => {
    if (loading) return;
    if (!user) {
      if (!publicRoutes.includes(segments[0])) router.replace('/login');
      return;
    }
    // "/" ou tela de visitante: manda para a área do perfil (equivale ao HomeRedirect do web).
    // Feito aqui, e não com <Redirect> no index, porque o Redirect se perdia quando o
    // Stack.Protected já estava redirecionando (ex.: abrir /login com a sessão salva).
    if (segments.length === 0 || guestOnlyRoutes.includes(segments[0])) {
      const home = isOwner ? '/owner' : isTrainer ? '/trainer' : isLinkedStudent ? '/student' : '/explore';
      router.replace(home);
    }
  }, [loading, user, segments]); // eslint-disable-line react-hooks/exhaustive-deps

  // API respondeu "assinatura necessária": leva o personal para a tela de assinatura (uma vez por vez).
  const blockedShown = useRef(false);
  useEffect(() => {
    setSubscriptionBlockedHandler((message) => {
      if (!isTrainer || blockedShown.current) return;
      blockedShown.current = true;
      router.push({ pathname: '/personal/assinatura', params: { blocked: message } });
      setTimeout(() => { blockedShown.current = false; }, 3000);
    });
    return () => setSubscriptionBlockedHandler(null);
  }, [isTrainer]);

  // API respondeu "recurso do plano Pro": só o personal pode fazer upgrade; o aluno apenas recebe o erro.
  const upgradeShown = useRef(false);
  useEffect(() => {
    setPlanFeatureRequiredHandler(({ message } = {}) => {
      if (!isTrainer || upgradeShown.current) return;
      upgradeShown.current = true;
      const release = () => { upgradeShown.current = false; };
      showAlert(
        'Recurso do plano Pro',
        `${message || 'Este recurso está disponível no plano Pro.'} Com o Pro você tem alunos ilimitados, página pública, Explore, leads, chat, agenda e gamificação.`,
        [
          { text: 'Agora não', style: 'cancel', onPress: release },
          { text: 'Ver planos', onPress: () => { release(); router.push('/personal/assinatura'); } },
        ],
      );
    });
    return () => setPlanFeatureRequiredHandler(null);
  }, [isTrainer]);

  if (loading) return <Loading />;

  const detailHeader = {
    headerShown: true,
    headerStyle: { backgroundColor: t.surface },
    headerTintColor: t.text,
    headerTitleStyle: { fontWeight: '600' },
    headerBackTitle: 'Voltar',
    contentStyle: { backgroundColor: t.bg },
  };

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
      <Stack.Screen name="index" />

      {/* Telas de visitante: sem Stack.Protected de propósito. Com a sessão salva, abrir uma
          delas pela URL deixava o Stack sem nenhuma tela (página em branco); o efeito acima
          já leva quem está logado para a sua área. */}
      <Stack.Screen name="login" />
      <Stack.Screen name="cadastro" options={{ ...detailHeader, title: 'Cadastro de personal' }} />
      <Stack.Screen name="cadastro-aluno" options={{ ...detailHeader, title: 'Criar conta de aluno' }} />
      <Stack.Screen name="definir-senha" options={{ ...detailHeader, title: 'Definir senha' }} />
      <Stack.Screen name="pagamento" options={{ ...detailHeader, title: 'Pagamento' }} />

      <Stack.Screen name="legal/[doc]" options={{ ...detailHeader, title: 'Documento' }} />
      <Stack.Screen name="p/[slug]" options={{ ...detailHeader, title: 'Personal' }} />

      <Stack.Protected guard={isTrainer}>
        <Stack.Screen name="trainer" />
        <Stack.Screen name="aluno/[id]" options={{ ...detailHeader, title: 'Aluno' }} />
        <Stack.Screen name="personal" />
      </Stack.Protected>

      <Stack.Protected guard={isLinkedStudent}>
        <Stack.Screen name="student" />
        <Stack.Screen name="treino/[id]" options={{ ...detailHeader, title: 'Treino' }} />
        <Stack.Screen name="compromissos" options={{ ...detailHeader, title: 'Compromissos' }} />
        <Stack.Screen name="mensagens" options={{ ...detailHeader, title: 'Mensagens' }} />
        <Stack.Screen name="area" />
      </Stack.Protected>

      <Stack.Protected guard={isStudent}>
        <Stack.Screen name="explore" />
        <Stack.Screen name="explorar" />
      </Stack.Protected>

      <Stack.Protected guard={!!user && !isOwner}>
        <Stack.Screen name="conversa/[id]" options={{ ...detailHeader, title: 'Conversa' }} />
      </Stack.Protected>

      <Stack.Protected guard={!!user}>
        <Stack.Screen name="privacidade" options={{ ...detailHeader, title: 'Privacidade e dados' }} />
      </Stack.Protected>

      <Stack.Protected guard={isOwner}>
        <Stack.Screen name="owner" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <RootNavigator />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
