import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Pencil, Plus, Trash2 } from 'lucide-react-native';
import { Badge, Button, Card, Chips, EmptyState, Input, Notice, Row, Section, Stat, Txt } from './ui';
import { FormSheet, SelectField } from './forms';
import { habitService } from '../services/habitService';
import { gamificationService } from '../services/gamificationService';
import { apiErrorMessage } from '../services/api';
import { confirmAction } from '../utils/confirm';
import { useTheme } from '../theme/theme';
import { showAlert } from '../utils/alert';

const categories = [
  { value: 'Custom', label: 'Personalizado' }, { value: 'Water', label: 'Água' }, { value: 'Sleep', label: 'Sono' },
  { value: 'Nutrition', label: 'Alimentação' }, { value: 'Cardio', label: 'Cardio' }, { value: 'Steps', label: 'Passos' },
];
const categoryLabel = Object.fromEntries(categories.map((c) => [c.value, c.label]));
const emptyHabit = { title: '', description: '', category: 'Custom', targetValue: '', targetUnit: '' };

/** Aba "Hábitos" do detalhe do aluno (visão do personal). */
export function StudentHabits({ studentId }) {
  const t = useTheme();
  const [habits, setHabits] = useState([]);
  const [days, setDays] = useState(7);
  const [adherence, setAdherence] = useState(null);
  const [guidance, setGuidance] = useState({ guidanceText: '', strategicNotes: '' });
  const [gamification, setGamification] = useState(null);
  const [goals, setGoals] = useState({ workoutTarget: '8', habitDaysTarget: '20', checkInTarget: '4' });
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyHabit);
  const [saving, setSaving] = useState('');

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;

  const loadHabits = useCallback(async () => {
    const [h, a] = await Promise.allSettled([habitService.getTrainerHabits(studentId), habitService.getAdherence(studentId, days)]);
    if (h.status === 'fulfilled') setHabits(h.value.data.data || []);
    if (a.status === 'fulfilled') setAdherence(a.value.data.data || null);
  }, [studentId, days]);

  useEffect(() => { loadHabits(); }, [loadHabits]);

  useEffect(() => {
    habitService.getTrainerGuidance(studentId).then((r) => {
      const g = r.data.data;
      if (g) setGuidance({ guidanceText: g.guidanceText || '', strategicNotes: g.strategicNotes || '' });
    }).catch(() => {});
    gamificationService.getTrainerSummary(studentId).then((r) => setGamification(r.data.data || null)).catch(() => {});
    gamificationService.getTrainerMonthlyGoals(studentId, year, month).then((r) => {
      const g = r.data.data;
      if (g) setGoals({ workoutTarget: String(g.workoutTarget ?? 8), habitDaysTarget: String(g.habitDaysTarget ?? 20), checkInTarget: String(g.checkInTarget ?? 4) });
    }).catch(() => {});
  }, [studentId, year, month]);

  const openCreate = () => { setForm(emptyHabit); setEditing('new'); };
  const openEdit = (h) => {
    setForm({ title: h.title || '', description: h.description || '', category: h.category || 'Custom', targetValue: h.targetValue != null ? String(h.targetValue) : '', targetUnit: h.targetUnit || '' });
    setEditing(h);
  };

  const saveHabit = async () => {
    if (!form.title.trim()) { showAlert('Hábito', 'Informe o título.'); return; }
    setSaving('habit');
    try {
      const payload = {
        title: form.title, description: form.description || null, category: form.category || 'Custom',
        targetValue: form.targetValue === '' ? null : Number(String(form.targetValue).replace(',', '.')), targetUnit: form.targetUnit || null,
      };
      if (editing === 'new') await habitService.createHabit(studentId, payload);
      else await habitService.updateHabit(studentId, editing.id, payload);
      setEditing(null);
      await loadHabits();
    } catch (err) {
      showAlert('Hábito', apiErrorMessage(err, 'Erro ao salvar hábito.'));
    } finally {
      setSaving('');
    }
  };

  const toggleHabit = async (h) => {
    try { await habitService.updateHabitStatus(studentId, h.id, { isActive: !h.isActive }); await loadHabits(); } catch (err) { showAlert('Hábito', apiErrorMessage(err)); }
  };

  const archiveHabit = (h) => confirmAction('Arquivar hábito', `Arquivar "${h.title}"?`, async () => {
    try { await habitService.deleteHabit(studentId, h.id); await loadHabits(); } catch (err) { showAlert('Hábito', apiErrorMessage(err)); }
  }, 'Arquivar');

  const saveGuidance = async () => {
    setSaving('guidance');
    try { await habitService.upsertTrainerGuidance(studentId, guidance); showAlert('Orientação', 'Orientação alimentar salva!'); } catch (err) { showAlert('Orientação', apiErrorMessage(err)); } finally { setSaving(''); }
  };

  const saveGoals = async () => {
    setSaving('goals');
    try {
      const toNum = (v) => Math.max(1, parseInt(v, 10) || 1);
      await gamificationService.updateTrainerMonthlyGoals(studentId, year, month, {
        workoutTarget: toNum(goals.workoutTarget), habitDaysTarget: toNum(goals.habitDaysTarget), checkInTarget: toNum(goals.checkInTarget),
      });
      const s = await gamificationService.getTrainerSummary(studentId);
      setGamification(s.data.data || null);
      showAlert('Metas', 'Metas mensais atualizadas!');
    } catch (err) {
      showAlert('Metas', apiErrorMessage(err));
    } finally {
      setSaving('');
    }
  };

  const setF = (field) => (v) => setForm((p) => ({ ...p, [field]: v }));

  return (
    <View style={{ gap: 14 }}>
      <Card style={{ gap: 6 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Txt variant="small">Aderência ({days} dias)</Txt>
          <Chips options={[{ value: 7, label: '7 dias' }, { value: 30, label: '30 dias' }]} value={days} onChange={setDays} />
        </Row>
        <Txt style={{ fontSize: 26, fontWeight: '700' }}>{adherence?.completionRate ?? 0}%</Txt>
        <Txt variant="small">{adherence?.totalCompleted ?? 0} de {adherence?.totalExpected ?? 0} marcações concluídas</Txt>
        {adherence?.lowestHabitTitle ? <Notice>{`Menor taxa: ${adherence.lowestHabitTitle} (${adherence.lowestHabitRate}%)`}</Notice> : null}
      </Card>

      <Section title="Hábitos" right={<Button size="sm" icon={Plus} title="Novo" onPress={openCreate} />}>
        {habits.length === 0 ? <EmptyState title="Nenhum hábito configurado" description="Crie hábitos diários para acompanhar a rotina do aluno." /> : habits.map((h) => (
          <Card key={h.id} style={{ gap: 6 }}>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
              <View style={{ flex: 1 }}>
                <Txt variant="strong">{h.title}</Txt>
                <Txt variant="small">{categoryLabel[h.category] || h.category}{h.targetValue ? ` · ${h.targetValue} ${h.targetUnit || ''}` : ''}</Txt>
              </View>
              <Badge variant={h.isActive ? 'success' : 'gray'}>{h.isActive ? 'Ativo' : 'Inativo'}</Badge>
            </Row>
            <Row>
              <Button size="sm" variant="secondary" icon={Pencil} title="Editar" onPress={() => openEdit(h)} />
              <Button size="sm" variant="secondary" title={h.isActive ? 'Inativar' : 'Ativar'} onPress={() => toggleHabit(h)} />
              <Pressable onPress={() => archiveHabit(h)} hitSlop={8} style={{ padding: 6 }} accessibilityLabel="Arquivar hábito"><Trash2 size={16} color={t.dangerText} /></Pressable>
            </Row>
          </Card>
        ))}
      </Section>

      <Section title="Orientação alimentar">
        <Input multiline placeholder="Ex.: priorizar alimentos in natura, manter hidratação..." value={guidance.guidanceText} onChangeText={(v) => setGuidance((p) => ({ ...p, guidanceText: v }))} />
        <Input multiline placeholder="Observações estratégicas (opcional)" value={guidance.strategicNotes} onChangeText={(v) => setGuidance((p) => ({ ...p, strategicNotes: v }))} />
        <Button size="sm" title="Salvar orientação" loading={saving === 'guidance'} onPress={saveGuidance} />
      </Section>

      <Section title="Sequências (gamificação)">
        {!gamification ? <Txt variant="muted">Sem dados suficientes.</Txt> : (
          <Row>
            <Stat label="Treino" value={gamification.trainingStreak?.current ?? 0} />
            <Stat label="Hábitos" value={gamification.habitStreak?.current ?? 0} />
            <Stat label="Check-ins" value={gamification.checkInStreak?.current ?? 0} />
          </Row>
        )}
      </Section>

      <Section title="Metas do mês">
        <Row style={{ flexWrap: 'nowrap' }}>
          <View style={{ flex: 1 }}><Input label="Treinos" keyboardType="number-pad" value={goals.workoutTarget} onChangeText={(v) => setGoals((p) => ({ ...p, workoutTarget: v }))} /></View>
          <View style={{ flex: 1 }}><Input label="Hábitos" keyboardType="number-pad" value={goals.habitDaysTarget} onChangeText={(v) => setGoals((p) => ({ ...p, habitDaysTarget: v }))} /></View>
          <View style={{ flex: 1 }}><Input label="Check-ins" keyboardType="number-pad" value={goals.checkInTarget} onChangeText={(v) => setGoals((p) => ({ ...p, checkInTarget: v }))} /></View>
        </Row>
        <Button size="sm" title="Salvar metas" loading={saving === 'goals'} onPress={saveGoals} />
      </Section>

      <FormSheet visible={!!editing} title={editing === 'new' ? 'Novo hábito' : 'Editar hábito'} onClose={() => setEditing(null)} onSubmit={saveHabit} saving={saving === 'habit'}>
        <Input label="Título" value={form.title} onChangeText={setF('title')} />
        <Input label="Descrição (opcional)" value={form.description} onChangeText={setF('description')} />
        <SelectField label="Categoria" options={categories} value={form.category} onChange={setF('category')} />
        <Input label="Meta numérica (opcional)" keyboardType="decimal-pad" value={form.targetValue} onChangeText={setF('targetValue')} />
        <Input label="Unidade da meta (opcional)" placeholder="litros, horas, passos..." value={form.targetUnit} onChangeText={setF('targetUnit')} />
      </FormSheet>
    </View>
  );
}
