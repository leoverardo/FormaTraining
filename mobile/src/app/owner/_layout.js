import { LayoutDashboard, MoreHorizontal, ShieldCheck, Tag } from 'lucide-react-native';
import { TabsLayout } from '../../components/TabsLayout';

export default function OwnerLayout() {
  return (
    <TabsLayout
      tabs={[
        { name: 'index', title: 'Painel', icon: LayoutDashboard },
        { name: 'plans', title: 'Planos', icon: Tag },
        { name: 'privacy', title: 'LGPD', icon: ShieldCheck },
        { name: 'more', title: 'Mais', icon: MoreHorizontal },
      ]}
    />
  );
}
