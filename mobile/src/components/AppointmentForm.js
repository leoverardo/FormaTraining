import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { Input, Row, Txt } from './ui';
import { FormSheet, SelectField } from './forms';
import { appointmentService } from '../services/appointmentService';
import { studentService } from '../services/studentService';
import { apiErrorMessage } from '../services/api';
import { appointmentTypeLabel } from '../utils/format';

const types = ['PhysicalAssessment', 'Consultation', 'FollowUp', 'OnlineSession', 'InPersonSession', 'Other'];
const pad = (n) => String(n).padStart(2, '0');
const toDate = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
const toTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function parseLocal(date, time) {
  const dm = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date.trim());
  const tm = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!dm || !tm) return null;
  const d = new Date(Number(dm[3]), Number(dm[2]) - 1, Number(dm[1]), Number(tm[1]), Number(tm[2]));
  return Number.isNaN(d.getTime()) ? null : d;
}

function initialForm(item) {
  if (item) {
    const s = new Date(item.startAt);
    const e = new Date(item.endAt);
    return {
      studentId: item.studentId || '', title: item.title || '', description: item.description || '', type: item.type || 'Other',
      date: toDate(s), start: toTime(s), end: toTime(e), location: item.location || '', onlineMeetingUrl: item.onlineMeetingUrl || '',
    };
  }
  const s = new Date();
  s.setHours(s.getHours() + 1, 0, 0, 0);
  const e = new Date(s.getTime() + 60 * 60 * 1000);
  return { studentId: '', title: '', description: '', type: 'Consultation', date: toDate(s), start: toTime(s), end: toTime(e), location: '', onlineMeetingUrl: '' };
}

/** Criar (item = 'new') ou editar (item = compromisso) um compromisso do personal. */
export function AppointmentForm({ item, onClose, onSaved, defaultStudentId }) {
  const [form, setForm] = useState(() => initialForm(item === 'new' ? null : item));
  const [students, setStudents] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({ ...initialForm(item === 'new' ? null : item), ...(item === 'new' && defaultStudentId ? { studentId: defaultStudentId } : {}) });
  }, [item, defaultStudentId]);

  useEffect(() => {
    studentService.getAll().then((r) => setStudents((r.data.data || []).filter((s) => s.status === 'Active'))).catch(() => {});
  }, []);

  const set = (field) => (v) => setForm((p) => ({ ...p, [field]: v }));

  const save = async () => {
    const startAt = parseLocal(form.date, form.start);
    const endAt = parseLocal(form.date, form.end);
    if (!form.title.trim()) { Alert.alert('Compromisso', 'Informe o título.'); return; }
    if (!startAt || !endAt) { Alert.alert('Compromisso', 'Use data DD/MM/AAAA e horários HH:MM.'); return; }
    if (endAt <= startAt) { Alert.alert('Compromisso', 'O horário de término deve ser depois do início.'); return; }
    setSaving(true);
    try {
      const payload = {
        studentId: form.studentId || null, title: form.title, description: form.description || null, type: form.type,
        startAt: startAt.toISOString(), endAt: endAt.toISOString(), location: form.location || null, onlineMeetingUrl: form.onlineMeetingUrl || null,
      };
      if (item === 'new') await appointmentService.trainerCreate(payload);
      else await appointmentService.trainerUpdate(item.id, payload);
      onSaved?.();
    } catch (err) {
      Alert.alert('Compromisso', apiErrorMessage(err, 'Erro ao salvar compromisso.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormSheet visible={!!item} title={item === 'new' ? 'Novo compromisso' : 'Editar compromisso'} onClose={onClose} onSubmit={save} saving={saving}>
      <SelectField
        label="Aluno"
        options={[{ value: '', label: 'Sem aluno' }, ...students.map((s) => ({ value: s.id, label: s.name }))]}
        value={form.studentId}
        onChange={set('studentId')}
      />
      <Input label="Título" value={form.title} onChangeText={set('title')} />
      <SelectField label="Tipo" options={types.map((t) => ({ value: t, label: appointmentTypeLabel[t] || t }))} value={form.type} onChange={set('type')} />
      <Input label="Descrição" multiline value={form.description} onChangeText={set('description')} />
      <Input label="Data (DD/MM/AAAA)" keyboardType="numbers-and-punctuation" value={form.date} onChangeText={set('date')} />
      <Row style={{ flexWrap: 'nowrap' }}>
        <View style={{ flex: 1 }}><Input label="Início (HH:MM)" keyboardType="numbers-and-punctuation" value={form.start} onChangeText={set('start')} /></View>
        <View style={{ flex: 1 }}><Input label="Término (HH:MM)" keyboardType="numbers-and-punctuation" value={form.end} onChangeText={set('end')} /></View>
      </Row>
      <Input label="Local (opcional)" value={form.location} onChangeText={set('location')} />
      <Input label="Link online (opcional)" autoCapitalize="none" keyboardType="url" value={form.onlineMeetingUrl} onChangeText={set('onlineMeetingUrl')} />
      <Txt variant="small">O aluno é notificado e pode confirmar presença pelo app.</Txt>
    </FormSheet>
  );
}
