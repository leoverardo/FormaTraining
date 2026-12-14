import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, View } from 'react-native';
import { Download, Library } from 'lucide-react-native';
import { Badge, Button, Card, Chips, EmptyState, Input, Loading, Row, Screen, Txt } from '../../components/ui';
import { exerciseLibraryService } from '../../services/exerciseLibraryService';
import { apiErrorMessage, resolveMediaUrl } from '../../services/api';
import { levelFromApi, normalized } from '../../utils/options';
import { showAlert } from '../../utils/alert';

const levels = [
  { value: 'all', label: 'Todos os níveis' },
  { value: 'Beginner', label: 'Iniciante' },
  { value: 'Intermediate', label: 'Intermediário' },
  { value: 'Advanced', label: 'Avançado' },
];

export default function LibraryScreen() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [importingId, setImportingId] = useState(null);
  const [search, setSearch] = useState('');
  const [muscle, setMuscle] = useState('all');
  const [level, setLevel] = useState('all');

  const load = useCallback(async () => {
    try {
      const r = await exerciseLibraryService.getAll();
      setItems(r.data.data || []);
    } catch (err) {
      showAlert('Biblioteca', apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const groups = useMemo(() => Array.from(new Set(items.map((i) => i.muscleGroup).filter(Boolean))).sort(), [items]);
  const filtered = useMemo(() => items.filter((i) => (
    (!search || normalized(i.name).includes(normalized(search)) || normalized(i.description).includes(normalized(search)))
    && (muscle === 'all' || normalized(i.muscleGroup) === normalized(muscle))
    && (level === 'all' || i.level === level)
  )), [items, search, muscle, level]);

  const importItem = async (item) => {
    setImportingId(item.id);
    try {
      await exerciseLibraryService.duplicateToMyLibrary(item.id);
      setItems((prev) => prev.map((e) => (e.id === item.id ? { ...e, alreadyAdded: true } : e)));
    } catch (err) {
      showAlert('Biblioteca', apiErrorMessage(err, 'Erro ao adicionar exercício.'));
    } finally {
      setImportingId(null);
    }
  };

  if (loading) return <Loading />;

  return (
    <Screen edges={[]} onRefresh={load}>
      <Txt variant="muted">Exercícios prontos para adicionar à sua biblioteca pessoal.</Txt>
      <Input placeholder="Buscar exercício base" value={search} onChangeText={setSearch} />
      <Chips options={[{ value: 'all', label: 'Todos' }, ...groups.map((g) => ({ value: g, label: g }))]} value={muscle} onChange={setMuscle} />
      <Chips options={levels} value={level} onChange={setLevel} />
      {filtered.length === 0 ? (
        <EmptyState icon={Library} title="Nenhum exercício encontrado" description="Ajuste os filtros ou tente outro termo." />
      ) : filtered.map((item) => {
        const img = resolveMediaUrl(item.imageUrl);
        return (
          <Card key={item.id} style={{ padding: 0, overflow: 'hidden' }}>
            {img ? <Image source={{ uri: img }} style={{ width: '100%', height: 140 }} resizeMode="cover" /> : null}
            <View style={{ padding: 14, gap: 6 }}>
              <Row>
                <Badge variant="info">Base UpCoach</Badge>
                {item.level ? <Badge>{levelFromApi(item.level).label}</Badge> : null}
              </Row>
              <Txt variant="strong">{item.name}</Txt>
              <Txt variant="small">{item.muscleGroup || 'Grupo não informado'}</Txt>
              <Txt variant="muted" numberOfLines={3}>{item.description || 'Exercício da biblioteca base pronto para uso.'}</Txt>
              <Button
                size="sm"
                icon={Download}
                title={item.alreadyAdded ? 'Adicionado' : 'Adicionar aos meus exercícios'}
                disabled={item.alreadyAdded}
                loading={importingId === item.id}
                onPress={() => importItem(item)}
              />
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}
