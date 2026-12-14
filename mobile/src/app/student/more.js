import {
  Bookmark, CalendarDays, Camera, ClipboardCheck, Compass, FileText, KeyRound, MessageCircle, Shield, UserCheck,
} from 'lucide-react-native';
import { MoreMenu } from '../../components/MoreMenu';

export default function StudentMore() {
  return (
    <MoreMenu
      roleLabel="Aluno"
      sections={[
        {
          title: 'Meu acompanhamento',
          items: [
            { label: 'Compromissos', icon: CalendarDays, href: '/compromissos' },
            { label: 'Mensagens', icon: MessageCircle, href: '/mensagens' },
            { label: 'Perfil de treino', icon: ClipboardCheck, href: '/area/anamnese' },
            { label: 'Conteúdos do personal', icon: FileText, href: '/area/conteudos' },
            { label: 'Fotos de progresso', icon: Camera, href: '/area/fotos' },
          ],
        },
        {
          title: 'Explorar',
          items: [
            { label: 'Explorar personais', icon: Compass, href: '/explore' },
            { label: 'Personais salvos', icon: Bookmark, href: '/explorar/salvos' },
            { label: 'Seguindo', icon: UserCheck, href: '/explorar/seguindo' },
          ],
        },
        {
          title: 'Conta',
          items: [
            { label: 'Meu acesso', icon: KeyRound, href: '/area/acesso' },
            { label: 'Privacidade e dados', icon: Shield, href: '/privacidade' },
          ],
        },
      ]}
    />
  );
}
