import { UserCheck } from 'lucide-react-native';
import { TrainerListScreen } from '../../components/TrainerListScreen';
import { exploreService } from '../../services/exploreService';

const fetcher = () => exploreService.getFollowing();

export default function FollowingScreen() {
  return <TrainerListScreen fetcher={fetcher} icon={UserCheck} intro="Personais que você segue." emptyTitle="Você ainda não segue ninguém" emptyText="Siga personais no Explorar para acompanhar as novidades." />;
}
