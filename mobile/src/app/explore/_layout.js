import { Compass, Menu, Search } from 'lucide-react-native';
import { TabsLayout } from '../../components/TabsLayout';

export default function ExploreTabs() {
  return (
    <TabsLayout
      tabs={[
        { name: 'index', title: 'Explorar', icon: Compass },
        { name: 'trainers', title: 'Personais', icon: Search },
        { name: 'more', title: 'Mais', icon: Menu },
      ]}
    />
  );
}
