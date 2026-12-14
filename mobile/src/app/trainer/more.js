import {
  BarChart2, CalendarRange, ClipboardList, CreditCard, Dumbbell, FileText, Globe, Inbox, Library, Shield, ShoppingBag, UserCircle,
} from 'lucide-react-native';
import { MoreMenu } from '../../components/MoreMenu';

export default function TrainerMore() {
  return (
    <MoreMenu
      roleLabel="Personal trainer"
      sections={[
        {
          title: 'Treinos',
          items: [
            { label: 'Treinos', icon: ClipboardList, href: '/personal/treinos' },
            { label: 'Meus exercícios', icon: Dumbbell, href: '/personal/exercicios' },
            { label: 'Biblioteca base', icon: Library, href: '/personal/biblioteca' },
            { label: 'Rotina semanal', icon: CalendarRange, href: '/personal/rotina' },
          ],
        },
        {
          title: 'Negócio',
          items: [
            { label: 'Relatórios', icon: BarChart2, href: '/personal/relatorios' },
            { label: 'Conteúdos', icon: FileText, href: '/personal/conteudos' },
            { label: 'Leads', icon: Inbox, href: '/personal/leads' },
            { label: 'Serviços e vendas', icon: ShoppingBag, href: '/personal/vendas' },
            { label: 'Página pública', icon: Globe, href: '/personal/pagina-publica' },
          ],
        },
        {
          title: 'Conta',
          items: [
            { label: 'Meu perfil', icon: UserCircle, href: '/personal/perfil' },
            { label: 'Assinatura', icon: CreditCard, href: '/personal/assinatura' },
            { label: 'Privacidade e dados', icon: Shield, href: '/privacidade' },
          ],
        },
      ]}
    />
  );
}
