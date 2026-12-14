import { CalendarDays, LayoutDashboard, Menu, MessageCircle, Users } from 'lucide-react-native';
import { TabsLayout } from '../../components/TabsLayout';

export default function TrainerTabs() {
  return (
    <TabsLayout
      tabs={[
        { name: 'index', title: 'Início', icon: LayoutDashboard },
        { name: 'students', title: 'Alunos', icon: Users },
        { name: 'appointments', title: 'Agenda', icon: CalendarDays },
        { name: 'messages', title: 'Mensagens', icon: MessageCircle },
        { name: 'more', title: 'Mais', icon: Menu },
      ]}
    />
  );
}
