import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ChevronDown, ChevronUp, ClipboardList, Pencil, Plus, Trash2 } from 'lucide-react-native';
import {
  Badge, Button, Card, Divider, EmptyState, Input, Loading, Row, Screen, Txt,
} from '../../components/ui';
import { FormSheet, SelectField } from '../../components/forms';
import { workoutService } from '../../services/workoutService';
import { exerciseService } from '../../services/exerciseService';
import { apiErrorMessage } from '../../services/api';
import { confirmAction } from '../../utils/confirm';
import { levelFromApi, levelOptions } from '../../utils/options';
import { useTheme } from '../../theme/theme';
import { showAlert } from '../../utils/alert';

const emptyWorkout = { name: '', goal: '', level: 1, description: '', status: 1 };
const statusOptions = [{ value: 1, label: 'Ativo' }, { value: 2, label: 'Inativo' }];

export default function WorkoutsScreen() {
  const t = useTheme();
  const [workouts, setWorkouts] = useState([]);
  const [exercises, setExercises] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);
  const [editing, setEditing] = useState(null); // null | 'new' | workout
  const [form, setForm] = useState(emptyWorkout);
  const [addTo, setAddTo] = useState(null);
  const [exForm, setExForm] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [w, e] = await Promise.all([workoutService.getAll(), exerciseService.getAll()]);
      setWorkouts(w.data.data || []);
      setExercises(e.data.data || []);
    } catch (err) {
      showAlert('Treinos', apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openCreate = () => { setForm(emptyWorkout); setEditing('new'); };
  const openEdit = (w) => {
    setForm({ name: w.name, goal: w.goal || '', level: levelFromApi(w.level).value, description: w.description || '', status: w.status === 'Active' ? 1 : 2 });
    setEditing(w);
  };
  const openAdd = (w) => {
    setExForm({ exerciseId: exercises[0]?.id || '', sets: '3', reps: '12', suggestedLoad: '', restSeconds: '60', notes: '', orderIndex: String((w.exercises?.length || 0) + 1) });
    setAddTo(w);
  };

  const saveWorkout = async () => {
    if (!form.name.trim()) { showAlert('Treino', 'Informe o nome do treino.'); return; }
    setSaving(true);
    try {
      if (editing === 'new') await workoutService.create(form);
      else await workoutService.update(editing.id, form);
      setEditing(null);
      await load();
    } catch (err) {
      showAlert('Treino', apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const addExercise = async () => {
    if (!exForm.exerciseId) { showAlert('Exercício', 'Selecione um exercício.'); return; }
    setSaving(true);
    try {
      await workoutService.addExercise(addTo.id, {
        ...exForm,
        sets: parseInt(exForm.sets, 10) || 1,
        restSeconds: parseInt(exForm.restSeconds, 10) || 0,
        orderIndex: parseInt(exForm.orderIndex, 10) || 1,
      });
      setExpandedId(addTo.id);
      setAddTo(null);
      await load();
    } catch (err) {
      showAlert('Exercício', apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const removeExercise = (w, we) => confirmAction('Remover exercício', `Remover "${we.exercise?.name}" de ${w.name}?`, async () => {
    try { await workoutService.removeExercise(w.id, we.id); await load(); } catch (err) { showAlert('Treino', apiErrorMessage(err)); }
  });

  const removeWorkout = (w) => confirmAction('Excluir treino', `Deseja excluir "${w.name}"?`, async () => {
    try { await workoutService.delete(w.id); await load(); } catch (err) { showAlert('Treino', apiErrorMessage(err)); }
  }, 'Excluir');

  const set = (field) => (v) => setForm((p) => ({ ...p, [field]: v }));
  const setEx = (field) => (v) => setExForm((p) => ({ ...p, [field]: v }));

  if (loading) return <Loading />;

  return (
    <Screen edges={[]} onRefresh={load}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt variant="muted">{workouts.length} treinos criados</Txt>
        <Button size="sm" icon={Plus} title="Novo treino" onPress={openCreate} />
      </Row>

      {workouts.length === 0 ? (
        <EmptyState icon={ClipboardList} title="Nenhum treino criado" description="Crie seu primeiro treino e adicione exercícios." />
      ) : workouts.map((w) => {
        const open = expandedId === w.id;
        const Chevron = open ? ChevronUp : ChevronDown;
        return (
          <Card key={w.id}>
            <Pressable onPress={() => setExpandedId(open ? null : w.id)}>
              <Row style={{ flexWrap: 'nowrap' }}>
                <View style={{ flex: 1 }}>
                  <Txt variant="strong">{w.name}</Txt>
                  <Txt variant="small">{w.exercises?.length || 0} exercícios · {levelFromApi(w.level).label}</Txt>
                </View>
                <Badge variant={w.status === 'Active' ? 'success' : 'gray'}>{w.status === 'Active' ? 'Ativo' : 'Inativo'}</Badge>
                <Chevron size={18} color={t.textSecondary} />
              </Row>
            </Pressable>
            <Row style={{ marginTop: 10 }}>
              <Button size="sm" variant="secondary" icon={Plus} title="Exercício" onPress={() => openAdd(w)} />
              <Button size="sm" variant="secondary" icon={Pencil} title="Editar" onPress={() => openEdit(w)} />
              <Button size="sm" variant="danger" icon={Trash2} title="Excluir" onPress={() => removeWorkout(w)} />
            </Row>
            {open ? (
              <View style={{ marginTop: 6 }}>
                {w.goal ? <Txt variant="muted">Objetivo: {w.goal}</Txt> : null}
                {!w.exercises?.length ? <Txt variant="small" style={{ marginTop: 8 }}>Nenhum exercício adicionado.</Txt> : null}
                {(w.exercises || []).slice().sort((a, b) => a.orderIndex - b.orderIndex).map((we) => (
                  <View key={we.id}>
                    <Divider />
                    <Row style={{ flexWrap: 'nowrap' }}>
                      <View style={{ flex: 1 }}>
                        <Txt variant="strong">{we.orderIndex}. {we.exercise?.name}</Txt>
                        <Txt variant="small">{we.sets}x{we.reps} · {we.suggestedLoad || 'Carga livre'} · Descanso: {we.restSeconds ?? '-'}s</Txt>
                        {we.notes ? <Txt variant="small">{we.notes}</Txt> : null}
                      </View>
                      <Pressable onPress={() => removeExercise(w, we)} hitSlop={8} accessibilityLabel="Remover exercício">
                        <Trash2 size={16} color={t.dangerText} />
                      </Pressable>
                    </Row>
                  </View>
                ))}
              </View>
            ) : null}
          </Card>
        );
      })}

      <FormSheet visible={!!editing} title={editing === 'new' ? 'Novo treino' : 'Editar treino'} onClose={() => setEditing(null)} onSubmit={saveWorkout} saving={saving}>
        <Input label="Nome do treino" value={form.name} onChangeText={set('name')} />
        <Input label="Objetivo" value={form.goal} onChangeText={set('goal')} />
        <SelectField label="Nível" options={levelOptions} value={form.level} onChange={set('level')} />
        <SelectField label="Status" options={statusOptions} value={form.status} onChange={set('status')} />
        <Input label="Descrição" multiline value={form.description} onChangeText={set('description')} />
      </FormSheet>

      <FormSheet visible={!!addTo} title={`Adicionar exercício · ${addTo?.name || ''}`} onClose={() => setAddTo(null)} onSubmit={addExercise} saving={saving} submitLabel="Adicionar">
        {exercises.length === 0 ? (
          <Txt variant="muted">Você ainda não tem exercícios. Cadastre em “Meus exercícios” ou importe da biblioteca base.</Txt>
        ) : (
          <SelectField label="Exercício" options={exercises.map((e) => ({ value: e.id, label: e.name }))} value={exForm.exerciseId} onChange={setEx('exerciseId')} />
        )}
        <Row style={{ flexWrap: 'nowrap' }}>
          <View style={{ flex: 1 }}><Input label="Séries" keyboardType="number-pad" value={exForm.sets} onChangeText={setEx('sets')} /></View>
          <View style={{ flex: 1 }}><Input label="Repetições" placeholder="12 ou 8-12" value={exForm.reps} onChangeText={setEx('reps')} /></View>
        </Row>
        <Row style={{ flexWrap: 'nowrap' }}>
          <View style={{ flex: 1 }}><Input label="Carga sugerida" placeholder="ex: 20kg" value={exForm.suggestedLoad} onChangeText={setEx('suggestedLoad')} /></View>
          <View style={{ flex: 1 }}><Input label="Descanso (s)" keyboardType="number-pad" value={exForm.restSeconds} onChangeText={setEx('restSeconds')} /></View>
        </Row>
        <Input label="Ordem" keyboardType="number-pad" value={exForm.orderIndex} onChangeText={setEx('orderIndex')} />
        <Input label="Observação" value={exForm.notes} onChangeText={setEx('notes')} />
      </FormSheet>
    </Screen>
  );
}
