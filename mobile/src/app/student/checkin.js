import { useCallback, useState } from 'react';
import { Switch, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { CalendarCheck } from 'lucide-react-native';
import {
  Button, Card, Input, Loading, Notice, Row, Screen, Title, Txt,
} from '../../components/ui';
import { RatingInput } from '../../components/RatingInput';
import { checkInService } from '../../services/checkInService';
import { apiErrorMessage } from '../../services/api';
import { formatDate, toNumberOrNull } from '../../utils/format';
import { useTheme } from '../../theme/theme';
import { showAlert } from '../../utils/alert';

const empty = {
  weight: '', moodLevel: 3, energyLevel: 3, sleepQuality: 3, dietAdherence: 3, trainingAdherence: 3,
  completedWorkoutsCount: '', hasPain: false, painDescription: '', notes: '', photoUrl: '',
};

const ratings = [
  ['moodLevel', 'Humor geral'],
  ['energyLevel', 'Nível de energia'],
  ['sleepQuality', 'Qualidade do sono'],
  ['dietAdherence', 'Aderência à dieta'],
  ['trainingAdherence', 'Aderência aos treinos'],
];

export default function StudentCheckIn() {
  const t = useTheme();
  const [checkIns, setCheckIns] = useState([]);
  const [currentWeek, setCurrentWeek] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [all, week] = await Promise.allSettled([checkInService.getOwn(), checkInService.getCurrentWeek()]);
    setCheckIns(all.status === 'fulfilled' ? all.value.data.data || [] : []);
    setCurrentWeek(week.status === 'fulfilled' ? week.value.data.data : null);
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openForm = () => {
    setForm(currentWeek ? {
      ...empty,
      ...Object.fromEntries(Object.keys(empty).map((k) => [k, currentWeek[k] ?? empty[k]])),
      weight: currentWeek.weight != null ? String(currentWeek.weight) : '',
      completedWorkoutsCount: currentWeek.completedWorkoutsCount != null ? String(currentWeek.completedWorkoutsCount) : '',
    } : empty);
    setEditing(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        ...form,
        weight: toNumberOrNull(form.weight),
        completedWorkoutsCount: form.completedWorkoutsCount ? parseInt(form.completedWorkoutsCount, 10) : null,
      };
      if (currentWeek) await checkInService.update(currentWeek.id, payload);
      else await checkInService.create(payload);
      showAlert('Tudo certo!', 'Seu personal já pode acompanhar sua semana.');
      setEditing(false);
      await load();
    } catch (err) {
      showAlert('Check-in', apiErrorMessage(err, 'Erro ao salvar o check-in.'));
    } finally {
      setSaving(false);
    }
  };

  const set = (field) => (value) => setForm((p) => ({ ...p, [field]: value }));

  if (loading) return <Loading />;

  if (editing) {
    return (
      <Screen>
        <Title>{currentWeek ? 'Atualizar check-in' : 'Check-in desta semana'}</Title>
        <Card style={{ gap: 16 }}>
          <Row style={{ flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}><Input label="Peso (kg)" keyboardType="decimal-pad" value={form.weight} onChangeText={set('weight')} /></View>
            <View style={{ flex: 1 }}><Input label="Treinos feitos" keyboardType="number-pad" value={form.completedWorkoutsCount} onChangeText={set('completedWorkoutsCount')} /></View>
          </Row>
          {ratings.map(([field, label]) => <RatingInput key={field} label={label} value={form[field]} onChange={set(field)} />)}
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt>Sinto dores ou desconforto</Txt>
            <Switch value={form.hasPain} onValueChange={set('hasPain')} trackColor={{ true: t.primary }} />
          </Row>
          {form.hasPain ? <Input label="Descreva a dor/desconforto" value={form.painDescription} onChangeText={set('painDescription')} /> : null}
          <Input label="Observações gerais" multiline value={form.notes} onChangeText={set('notes')} />
          <Row style={{ flexWrap: 'nowrap' }}>
            <Button title="Cancelar" variant="secondary" style={{ flex: 1 }} onPress={() => setEditing(false)} />
            <Button title="Enviar" style={{ flex: 1 }} loading={saving} onPress={save} />
          </Row>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen onRefresh={load}>
      <Title right={<Button size="sm" title={currentWeek ? 'Atualizar' : 'Fazer check-in'} onPress={openForm} />}>
        Check-in
      </Title>

      {currentWeek ? (
        <Card style={{ backgroundColor: t.success, borderColor: t.success }}>
          <Txt color="#d1fae5" variant="small" style={{ fontWeight: '600' }}>ESTA SEMANA ✓</Txt>
          <Row style={{ marginTop: 10, flexWrap: 'nowrap' }}>
            {[['Humor', currentWeek.moodLevel], ['Energia', currentWeek.energyLevel], ['Dieta', currentWeek.dietAdherence]].map(([label, value]) => (
              <View key={label} style={{ flex: 1, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 12, padding: 8 }}>
                <Txt color="#d1fae5" variant="small">{label}</Txt>
                <Txt color="#fff" style={{ fontSize: 20, fontWeight: '700' }}>{value ?? '-'}/5</Txt>
              </View>
            ))}
          </Row>
          {currentWeek.notes ? <Txt color="#d1fae5" variant="small" style={{ marginTop: 10 }}>{currentWeek.notes}</Txt> : null}
        </Card>
      ) : (
        <Notice>
          <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
            <CalendarCheck size={18} color={t.warningText} />
            <View style={{ flex: 1 }}>
              <Txt color={t.warningText} style={{ fontWeight: '600' }}>Check-in pendente esta semana</Txt>
              <Txt color={t.warningText} variant="small">Informe como foi sua semana para seu personal acompanhar seu progresso.</Txt>
            </View>
          </Row>
        </Notice>
      )}

      {checkIns.length > 0 ? <Txt variant="strong" style={{ marginTop: 4 }}>Histórico</Txt> : null}
      {checkIns.map((c) => (
        <Card key={c.id} style={{ gap: 10 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt variant="strong">Semana de {formatDate(c.weekStartDate)}</Txt>
            {c.weight ? <Txt variant="muted">{c.weight} kg</Txt> : null}
          </Row>
          <Row>
            {[['Humor', c.moodLevel], ['Energia', c.energyLevel], ['Sono', c.sleepQuality], ['Dieta', c.dietAdherence], ['Treino', c.trainingAdherence]]
              .filter(([, v]) => v != null)
              .map(([label, value]) => (
                <View key={label} style={{ alignItems: 'center', backgroundColor: t.surfaceMuted, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 10 }}>
                  <Txt variant="small">{label}</Txt>
                  <Txt variant="strong">{value}/5</Txt>
                </View>
              ))}
          </Row>
          {c.notes ? <Txt variant="muted">{c.notes}</Txt> : null}
          {c.comments?.map((cm) => (
            <Notice key={cm.id} variant="info">
              <Txt color={t.link} variant="small" style={{ fontWeight: '600' }}>{cm.authorName}</Txt>
              <Txt color={t.link} variant="small">{cm.comment}</Txt>
            </Notice>
          ))}
        </Card>
      ))}
    </Screen>
  );
}
