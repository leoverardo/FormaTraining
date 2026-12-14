import { Stack } from 'expo-router';
import { useTheme } from '../theme/theme';

/** Pilha de telas com cabeçalho e botão voltar, no tema do app. */
export function StackLayout({ titles = {} }) {
  const t = useTheme();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: t.surface },
        headerTintColor: t.text,
        headerTitleStyle: { fontWeight: '600' },
        headerBackTitle: 'Voltar',
        contentStyle: { backgroundColor: t.bg },
      }}
    >
      {Object.entries(titles).map(([name, title]) => (
        <Stack.Screen key={name} name={name} options={{ title }} />
      ))}
    </Stack>
  );
}
