import { useCallback, useMemo, useState } from 'react';
import { Image, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Download, Dumbbell, Pencil, PlayCircle, Plus, Trash2 } from 'lucide-react-native';
import {
  Badge, Button, Card, Chips, EmptyState, Input, Loading, Row, Screen, Txt,
} from '../../components/ui';
import { FormSheet, ImageField, SelectField } from '../../components/forms';
import { exerciseService } from '../../services/exerciseService';
import { MediaCategory } from '../../services/uploadService';
import { apiErrorMessage, resolveMediaUrl } from '../../services/api';
import { confirmAction } from '../../utils/confirm';
import { levelFromApi, levelOptions, muscleOptions, normalized } from '../../utils/options';

import { useTheme } from '../../theme/theme';
import { showAlert } from '../../utils/alert';

const empty = { name: '', muscleGroup: '', description: '', instructions: '', imageUrl: '', videoUrl: '', level: 1 };
const emptyMedia = { imageMediaId: null, videoMediaId: null };

export default function ExercisesScreen() {
  const t = useTheme();
  const [exercises, setExercises] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // null | 'new' | exercise
  const [form, setForm] = useState(empty);
  const [mediaIds, setMediaIds] = useState(emptyMedia);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [muscle, setMuscle] = useState('all');
  const [level, setLevel] = useState('all');

  const load = useCallback(async () => {
    try {
      const r = await exerciseService.getAll();
      setExercises(r.data.data || []);
    } catch (err) {
      showAlert('Exercícios', apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Grupos reais dos exercícios cadastrados + sugestões padrão.
  const groups = useMemo(() => Array.from(new Set([...exercises.map((e) => e.muscleGroup).filter(Boolean), ...muscleOptions])).sort(), [exercises]);

  const filtered = useMemo(() => exercises.filter((ex) => {
    const matchesSearch = !search || normalized(ex.name).includes(normalized(search)) || normalized(ex.description).includes(normalized(search));
    const matchesMuscle = muscle === 'all' || normalized(ex.muscleGroup) === normalized(muscle);
    const matchesLevel = level === 'all' || levelFromApi(ex.level).value === level;
    return matchesSearch && matchesMuscle && matchesLevel;
  }), [exercises, search, muscle, level]);

  const openCreate = () => { setForm(empty); setMediaIds(emptyMedia); setEditing('new'); };
  const openEdit = (ex) => {
    setForm({
      name: ex.name || '', muscleGroup: ex.muscleGroup || '', description: ex.description || '',
      instructions: ex.instructions || '', imageUrl: ex.imageUrl || '', videoUrl: ex.videoUrl || '', level: levelFromApi(ex.level).value,
    });
    setMediaIds({ imageMediaId: ex.imageMediaId || null, videoMediaId: ex.videoMediaId || null });
    setEditing(ex);
  };

  const save = async () => {
    if (!form.name.trim()) { showAlert('Exercício', 'Informe o nome.'); return; }
    setSaving(true);
    try {
      const payload = { ...form, ...mediaIds };
      if (editing === 'new') await exerciseService.create(payload);
      else await exerciseService.update(editing.id, payload);
      setEditing(null);
      await load();
    } catch (err) {
      showAlert('Exercício', apiErrorMessage(err, 'Erro ao salvar exercício.'));
    } finally {
      setSaving(false);
    }
  };

  const remove = (ex) => confirmAction('Excluir exercício', `Deseja excluir "${ex.name}"?`, async () => {
    try { await exerciseService.delete(ex.id); await load(); } catch (err) { showAlert('Exercício', apiErrorMessage(err)); }
  }, 'Excluir');

  const set = (field) => (v) => setForm((p) => ({ ...p, [field]: v }));

  if (loading) return <Loading />;

  return (
    <Screen edges={[]} onRefresh={load}>
      <Row>
        <Button size="sm" icon={Plus} title="Novo exercício" onPress={openCreate} />
        <Button size="sm" variant="outline" icon={Download} title="Biblioteca base" onPress={() => router.push('/personal/biblioteca')} />
      </Row>
      <Input placeholder="Buscar exercício" value={search} onChangeText={setSearch} />
      <Chips options={[{ value: 'all', label: 'Todos' }, ...groups.map((m) => ({ value: m, label: m }))]} value={muscle} onChange={setMuscle} />
      <Chips options={[{ value: 'all', label: 'Todos os níveis' }, ...levelOptions]} value={level} onChange={setLevel} />

      {filtered.length === 0 ? (
        <EmptyState icon={Dumbbell} title="Nenhum exercício encontrado" description="Crie um exercício ou importe da biblioteca base." />
      ) : filtered.map((ex) => {
        const lv = levelFromApi(ex.level);
        const img = resolveMediaUrl(ex.imageUrl);
        return (
          <Card key={ex.id} style={{ padding: 0, overflow: 'hidden' }}>
            {img ? <Image source={{ uri: img }} style={{ width: '100%', height: 140 }} resizeMode="cover" /> : null}
            <View style={{ padding: 14, gap: 6 }}>
              <Row style={{ flexWrap: 'nowrap' }}>
                <View style={{ flex: 1 }}>
                  <Txt variant="strong">{ex.name}</Txt>
                  <Txt variant="small">{ex.muscleGroup || 'Grupo não informado'}</Txt>
                </View>
                <Badge variant={lv.badge}>{lv.label}</Badge>
              </Row>
              <Txt variant="muted" numberOfLines={2}>{ex.description || 'Sem descrição cadastrada.'}</Txt>
              <Row gap={4}>
                <PlayCircle size={14} color={ex.videoUrl ? t.successText : t.textSecondary} />
                <Txt variant="small">{ex.videoUrl ? 'Vídeo disponível' : 'Sem vídeo'}</Txt>
              </Row>
              <Row style={{ flexWrap: 'nowrap', marginTop: 4 }}>
                <Button size="sm" variant="secondary" icon={Pencil} title="Editar" style={{ flex: 1 }} onPress={() => openEdit(ex)} />
                <Button size="sm" variant="danger" icon={Trash2} title="Excluir" style={{ flex: 1 }} onPress={() => remove(ex)} />
              </Row>
            </View>
          </Card>
        );
      })}

      <FormSheet
        visible={!!editing}
        title={editing === 'new' ? 'Novo exercício' : 'Editar exercício'}
        onClose={() => setEditing(null)}
        onSubmit={save}
        saving={saving}
        submitLabel={editing === 'new' ? 'Criar exercício' : 'Salvar'}
      >
        <Input label="Nome" value={form.name} onChangeText={set('name')} />
        <SelectField label="Nível" options={levelOptions} value={form.level} onChange={set('level')} />
        <Input label="Grupo muscular" placeholder="Ex: Peito" value={form.muscleGroup} onChangeText={set('muscleGroup')} />
        <Input label="Descrição" multiline value={form.description} onChangeText={set('description')} />
        <Input label="Instruções de execução" multiline value={form.instructions} onChangeText={set('instructions')} />
        <ImageField
          label="Imagem do exercício"
          category={MediaCategory.ExerciseImage}
          url={form.imageUrl}
          onUploaded={(m) => { setMediaIds((p) => ({ ...p, imageMediaId: m.id })); set('imageUrl')(m.url); }}
          onRemoved={() => { setMediaIds((p) => ({ ...p, imageMediaId: null })); set('imageUrl')(''); }}
        />
        <ImageField
          label="Vídeo demonstrativo"
          video
          category={MediaCategory.ExerciseVideo}
          url={form.videoUrl}
          onUploaded={(m) => { setMediaIds((p) => ({ ...p, videoMediaId: m.id })); set('videoUrl')(m.url); }}
          onRemoved={() => { setMediaIds((p) => ({ ...p, videoMediaId: null })); set('videoUrl')(''); }}
        />
      </FormSheet>
    </Screen>
  );
}
