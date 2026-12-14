import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Search } from 'lucide-react-native';
import { Button, Card, EmptyState, Input, Loading, Row, Screen, Title, Txt } from '../../components/ui';
import { TrainerCard } from '../../components/TrainerCard';
import { exploreService } from '../../services/exploreService';
import { apiErrorMessage } from '../../services/api';

const defaultQuery = { search: '', city: '', state: '' };

export default function ExploreTrainers() {
  const [query, setQuery] = useState(defaultQuery);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (params) => {
    try {
      setError('');
      const response = await exploreService.getTrainers({ ...params, page: 1 });
      const payload = response.data?.data || {};
      setItems(payload.items || []);
      setTotal(payload.total || 0);
    } catch (err) {
      setItems([]);
      setTotal(0);
      setError(apiErrorMessage(err, 'Não foi possível carregar a busca de personais agora.'));
    }
  }, []);

  useEffect(() => { load(defaultQuery).finally(() => setLoading(false)); }, [load]);

  const search = async () => {
    setSearching(true);
    await load(query);
    setSearching(false);
  };

  const updateTrainer = (next) => setItems((prev) => prev.map((x) => (x.trainerId === next.trainerId ? next : x)));
  const set = (field) => (value) => setQuery((p) => ({ ...p, [field]: value }));

  return (
    <Screen onRefresh={() => load(query)}>
      <Title>Encontrar personais</Title>
      <Card style={{ gap: 10 }}>
        <Input placeholder="Nome, especialidade..." value={query.search} onChangeText={set('search')} returnKeyType="search" onSubmitEditing={search} />
        <Row style={{ flexWrap: 'nowrap' }}>
          <View style={{ flex: 2 }}><Input placeholder="Cidade" value={query.city} onChangeText={set('city')} /></View>
          <View style={{ flex: 1 }}><Input placeholder="UF" autoCapitalize="characters" maxLength={2} value={query.state} onChangeText={set('state')} /></View>
        </Row>
        <Button title="Buscar" icon={Search} loading={searching} onPress={search} />
      </Card>

      {loading ? <Loading full={false} /> : (
        <>
          {error ? <Txt variant="muted">{error}</Txt> : <Txt variant="small">{total} {total === 1 ? 'personal encontrado' : 'personais encontrados'}</Txt>}
          {!error && items.length === 0 ? (
            <EmptyState icon={Search} title="Nenhum personal encontrado" description="Tente outra cidade ou termo de busca." />
          ) : null}
          {items.map((trainer) => <TrainerCard key={trainer.trainerId} trainer={trainer} onChange={updateTrainer} />)}
        </>
      )}
    </Screen>
  );
}
