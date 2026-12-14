import { Bookmark } from 'lucide-react-native';
import { TrainerListScreen } from '../../components/TrainerListScreen';
import { exploreService } from '../../services/exploreService';

const fetcher = () => exploreService.getSaved();

export default function SavedScreen() {
  return <TrainerListScreen fetcher={fetcher} icon={Bookmark} intro="Perfis que você marcou para ver depois." emptyTitle="Nenhum personal salvo" emptyText="Quando você salvar personais, eles aparecerão aqui." />;
}
