import { useCallback, useEffect, useState } from 'react';
import { EmptyState, Loading, Screen, Txt } from './ui';
import { TrainerCard } from './TrainerCard';

/** Lista de personais (salvos ou seguidos) usando o mesmo card do Explorar. */
export function TrainerListScreen({ fetcher, icon, emptyTitle, emptyText, intro }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await fetcher();
      setItems(r.data.data || []);
      setError('');
    } catch (err) {
      setItems([]);
      setError(err?.response?.status === 404 ? 'Esta lista ainda não está disponível.' : 'Não foi possível carregar agora.');
    } finally {
      setLoading(false);
    }
  }, [fetcher]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <Loading />;

  return (
    <Screen edges={[]} onRefresh={load}>
      {intro ? <Txt variant="muted">{intro}</Txt> : null}
      {items.length === 0 ? <EmptyState icon={icon} title={emptyTitle} description={error || emptyText} /> : items.map((tr) => (
        <TrainerCard key={tr.trainerId || tr.id} trainer={{ ...tr, id: tr.trainerId || tr.id }} onChange={load} />
      ))}
    </Screen>
  );
}
