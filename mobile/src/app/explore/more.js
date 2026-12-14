import { Bookmark, LayoutDashboard, Shield, UserCheck } from 'lucide-react-native';
import { MoreMenu } from '../../components/MoreMenu';
import { useAuth } from '../../contexts/AuthContext';

export default function ExploreMore() {
  const { isLinkedStudent } = useAuth();
  return (
    <MoreMenu
      roleLabel={isLinkedStudent ? 'Aluno' : 'Aluno explorador'}
      sections={[
        ...(isLinkedStudent ? [{ items: [{ label: 'Voltar para minha área', icon: LayoutDashboard, href: '/student' }] }] : []),
        {
          title: 'Personais',
          items: [
            { label: 'Personais salvos', icon: Bookmark, href: '/explorar/salvos' },
            { label: 'Seguindo', icon: UserCheck, href: '/explorar/seguindo' },
          ],
        },
        { title: 'Conta', items: [{ label: 'Privacidade e dados', icon: Shield, href: '/privacidade' }] },
      ]}
    />
  );
}
