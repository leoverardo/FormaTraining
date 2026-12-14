import { Shield } from 'lucide-react-native';
import { MoreMenu } from '../../components/MoreMenu';

export default function OwnerMore() {
  return <MoreMenu roleLabel="Owner da plataforma" sections={[{ title: 'Conta', items: [{ label: 'Minha privacidade', icon: Shield, href: '/privacidade' }] }]} />;
}
