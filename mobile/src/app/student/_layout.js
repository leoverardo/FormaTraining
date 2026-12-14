import { CalendarCheck, ClipboardList, LayoutDashboard, Menu, TrendingUp } from 'lucide-react-native';
import { TabsLayout } from '../../components/TabsLayout';

export default function StudentTabs() {
  return (
    <TabsLayout
      tabs={[
        { name: 'index', title: 'Início', icon: LayoutDashboard },
        { name: 'workouts', title: 'Treinos', icon: ClipboardList },
        { name: 'checkin', title: 'Check-in', icon: CalendarCheck },
        { name: 'progress', title: 'Progresso', icon: TrendingUp },
        { name: 'more', title: 'Mais', icon: Menu },
      ]}
    />
  );
}
