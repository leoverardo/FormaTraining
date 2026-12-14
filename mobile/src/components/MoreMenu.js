import { Alert, Platform, Pressable } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight, FileText, LogOut, Scale } from 'lucide-react-native';
import { Card, Screen, Title, Txt } from './ui';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../theme/theme';

/**
 * Tela "Mais": atalhos agrupados para as telas fora das abas, documentos legais e sair.
 * sections: [{ title?, items: [{ label, icon, href }] }]
 */
export function MoreMenu({ sections = [], roleLabel }) {
  const { user, logout } = useAuth();
  const t = useTheme();

  const confirmLogout = () => {
    if (Platform.OS === 'web') { logout(); return; }
    Alert.alert('Sair', 'Deseja sair da sua conta?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: () => logout() },
    ]);
  };

  const MenuRow = ({ label, icon: Icon, onPress, trailing: Trailing = ChevronRight, danger }) => (
    <Pressable onPress={onPress} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, opacity: pressed ? 0.6 : 1 }]}>
      <Icon size={20} color={danger ? t.dangerText : t.link} />
      <Txt style={{ flex: 1, color: danger ? t.dangerText : t.text }}>{label}</Txt>
      {Trailing ? <Trailing size={18} color={t.textSecondary} /> : null}
    </Pressable>
  );

  return (
    <Screen>
      <Title subtitle={roleLabel}>{user?.name || 'Minha conta'}</Title>
      <Txt variant="muted">{user?.email}</Txt>

      {sections.filter((s) => s.items?.length).map((section, i) => (
        <Card key={section.title || i} style={{ paddingVertical: 4 }}>
          {section.title ? <Txt variant="small" style={{ marginTop: 8, fontWeight: '600', textTransform: 'uppercase' }}>{section.title}</Txt> : null}
          {section.items.map((item) => (
            <MenuRow key={item.href} label={item.label} icon={item.icon} onPress={() => router.push(item.href)} />
          ))}
        </Card>
      ))}

      <Card style={{ paddingVertical: 4 }}>
        <MenuRow label="Termos de Uso" icon={FileText} onPress={() => router.push('/legal/termos')} />
        <MenuRow label="Política de Privacidade" icon={Scale} onPress={() => router.push('/legal/privacidade')} />
      </Card>

      <Card style={{ paddingVertical: 4 }}>
        <MenuRow label="Sair" icon={LogOut} trailing={null} danger onPress={confirmLogout} />
      </Card>
    </Screen>
  );
}
