import { useCallback, useEffect, useState } from 'react';
import { router } from 'expo-router';
import { FileText } from 'lucide-react-native';
import { Button, EmptyState, Loading, Screen } from '../../components/ui';
import { FeedCard } from '../../components/FeedCard';
import { studentAreaService } from '../../services/studentAreaService';

export default function StudentPostsScreen() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await studentAreaService.getPosts();
      setPosts(r.data.data || []);
      setError('');
    } catch (err) {
      setError(err.response?.status === 403 ? 'Você ainda não possui um personal vinculado.' : 'Não foi possível carregar os conteúdos agora.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <Loading />;

  return (
    <Screen edges={[]} onRefresh={load}>
      {posts.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={error ? 'Conteúdos indisponíveis' : 'Ainda não há conteúdos por aqui'}
          description={error || 'Quando seu personal publicar dicas, aulas ou avisos, eles aparecerão aqui.'}
          action={error ? <Button title="Explorar personais" onPress={() => router.push('/explore')} /> : null}
        />
      ) : posts.map((post) => (
        <FeedCard key={post.id} post={post} onPress={() => router.push({ pathname: '/area/conteudo/[id]', params: { id: post.id } })} />
      ))}
    </Screen>
  );
}
