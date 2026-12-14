import { Tabs } from 'expo-router';
import { useTheme } from '../theme/theme';

/**
 * Barra de abas inferior com o tema do app.
 * tabs: [{ name: 'index', title: 'Início', icon: LucideIcon }]
 */
export function TabsLayout({ tabs }) {
  const t = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.link,
        tabBarInactiveTintColor: t.textSecondary,
        tabBarStyle: { backgroundColor: t.surface, borderTopColor: t.border },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        sceneStyle: { backgroundColor: t.bg },
      }}
    >
      {tabs.map(({ name, title, icon: Icon }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{ title, tabBarIcon: ({ color, size }) => <Icon color={color} size={size - 2} /> }}
        />
      ))}
    </Tabs>
  );
}
