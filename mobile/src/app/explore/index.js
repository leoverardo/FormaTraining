import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Compass } from 'lucide-react-native';
import { EmptyState, Loading, Screen, Title, Txt } from '../../components/ui';
import { FeedCard } from '../../components/FeedCard';
import { TrainerCard } from '../../components/TrainerCard';
import { exploreService } from '../../services/exploreService';
import { apiErrorMessage } from '../../services/api';

export default function ExploreFeed() {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [recommended, setRecommended] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [feed, rec] = await Promise.allSettled([
      exploreService.getFeed({ page: 1, pageSize: 20 }),
      exploreService.getRecommended({}),
    ]);
    if (feed.status === 'fulfilled') {
      setItems(feed.value.data.data || []);
      setError('');
    } else {
      setItems([]);
      setError(apiErrorMessage(feed.reason, 'Não foi possível carregar o feed agora.'));
    }
    setRecommended(rec.status === 'fulfilled' ? rec.value.data?.data?.items || [] : []);
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const updateTrainer = (next) => setRecommended((prev) => prev.map((x) => (x.trainerId === next.trainerId ? next : x)));

  if (loading) return <Loading />;

  return (
    <Screen onRefresh={load}>
      <Title subtitle="Dicas, aulas e publicações abertas dos personais.">Explorar</Title>

      {recommended.length > 0 ? (
        <>
          <Txt variant="strong">Personais recomendados</Txt>
          {recommended.slice(0, 3).map((trainer) => (
            <TrainerCard key={trainer.trainerId} trainer={trainer} onChange={updateTrainer} />
          ))}
        </>
      ) : null}

      <Txt variant="strong" style={{ marginTop: 4 }}>Feed público</Txt>
      {error ? <Txt variant="muted">{error}</Txt> : null}
      {!error && items.length === 0 ? (
        <EmptyState icon={Compass} title="Nada por aqui ainda" description="Quando os personais publicarem conteúdos abertos, eles aparecerão aqui." />
      ) : null}
      {items.map((post, idx) => <FeedCard key={post.id ?? `post-${idx}`} post={post} />)}
    </Screen>
  );
}
