import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Plus, Trash2 } from 'lucide-react-native';
import { Button, Card, Input, Loading, Row, Txt } from './ui';
import { FormSheet, SelectField } from './forms';
import { scheduleService } from '../services/scheduleService';
import { workoutService } from '../services/workoutService';
import { apiErrorMessage } from '../services/api';
import { confirmAction } from '../utils/confirm';
import { weekDays } from '../utils/options';
import { useTheme } from '../theme/theme';
import { showAlert } from '../utils/alert';

/** Rotina semanal por aluno. Também usada dentro do detalhe do aluno (studentId fixo). */
export function WeeklySchedule({ studentId }) {
  const t = useTheme();
  const [workouts, setWorkouts] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ workoutId: '', dayOfWeek: 1, notes: '' });
  const [saving, setSaving] = useState(false);

  const loadSchedule = useCallback(async () => {
    if (!studentId) { setSchedules([]); return; }
    const r = await scheduleService.getByStudent(studentId);
    setSchedules(r.data.data || []);
  }, [studentId]);

  useEffect(() => {
    setLoading(true);
    Promise.all([workoutService.getAll().then((r) => setWorkouts(r.data.data || [])), loadSchedule()])
      .catch((err) => showAlert('Rotina', apiErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [loadSchedule]);

  const add = async () => {
    if (!form.workoutId) { showAlert('Rotina', 'Selecione um treino.'); return; }
    setSaving(true);
    try {
      await scheduleService.create(studentId, { workoutId: form.workoutId, dayOfWeek: form.dayOfWeek, notes: form.notes });
      setAdding(false);
      await loadSchedule();
    } catch (err) {
      showAlert('Rotina', apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = (s) => confirmAction('Remover treino', `Remover "${s.workoutName}" da rotina?`, async () => {
    try { await scheduleService.delete(s.id); await loadSchedule(); } catch (err) { showAlert('Rotina', apiErrorMessage(err)); }
  });

  if (loading) return <Loading full={false} />;

  return (
    <View style={{ gap: 12 }}>
      <Button icon={Plus} title="Adicionar treino à rotina" onPress={() => { setForm({ workoutId: workouts[0]?.id || '', dayOfWeek: 1, notes: '' }); setAdding(true); }} />
      {weekDays.map((day, idx) => {
        const items = schedules.filter((s) => s.dayOfWeek === idx);
        return (
          <Card key={day} style={{ paddingVertical: 12 }}>
            <Txt variant="strong">{day}</Txt>
            {items.length === 0 ? <Txt variant="small" style={{ marginTop: 4 }}>Descanso</Txt> : items.map((s) => (
              <Row key={s.id} style={{ marginTop: 6, backgroundColor: t.primarySoft, borderRadius: 10, padding: 10, flexWrap: 'nowrap' }}>
                <View style={{ flex: 1 }}>
                  <Txt color={t.link} style={{ fontWeight: '600' }}>{s.workoutName}</Txt>
                  {s.notes ? <Txt variant="small">{s.notes}</Txt> : null}
                </View>
                <Pressable onPress={() => remove(s)} hitSlop={8} accessibilityLabel="Remover da rotina"><Trash2 size={16} color={t.dangerText} /></Pressable>
              </Row>
            ))}
          </Card>
        );
      })}
      <FormSheet visible={adding} title="Adicionar treino à rotina" onClose={() => setAdding(false)} onSubmit={add} saving={saving}>
        <SelectField label="Dia da semana" options={weekDays.map((d, i) => ({ value: i, label: d }))} value={form.dayOfWeek} onChange={(v) => setForm((p) => ({ ...p, dayOfWeek: v }))} />
        {workouts.length === 0 ? <Txt variant="muted">Crie um treino antes de montar a rotina.</Txt> : (
          <SelectField label="Treino" options={workouts.map((w) => ({ value: w.id, label: w.name }))} value={form.workoutId} onChange={(v) => setForm((p) => ({ ...p, workoutId: v }))} />
        )}
        <Input label="Observações (opcional)" value={form.notes} onChangeText={(v) => setForm((p) => ({ ...p, notes: v }))} />
      </FormSheet>
    </View>
  );
}
