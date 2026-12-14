import { useEffect, useState } from 'react';

import { Button, Input, Loading, Notice, Screen, Section, Txt } from '../../components/ui';
import { SelectField, SwitchField } from '../../components/forms';
import { anamnesisService } from '../../services/anamnesisService';
import { apiErrorMessage } from '../../services/api';
import { showAlert } from '../../utils/alert';

const empty = {
  mainGoal: '', trainingExperience: '', injuries: '', healthRestrictions: '', availableDaysPerWeek: '', trainingLocation: '',
  availableEquipment: '', sleepQuality: '', stressLevel: '', foodRoutineNotes: '', additionalNotes: '',
};
// value = texto gravado pelo site (sem acento), label = exibição.
const goals = [['Emagrecimento', 'Emagrecimento'], ['Hipertrofia', 'Hipertrofia'], ['Ganho de forca', 'Ganho de força'], ['Condicionamento fisico', 'Condicionamento físico'], ['Saude e qualidade de vida', 'Saúde e qualidade de vida']];
const experiences = [['Nunca treinei', 'Nunca treinei'], ['Iniciante', 'Iniciante'], ['Intermediario', 'Intermediário'], ['Avancado', 'Avançado']];
const locations = [['Academia', 'Academia'], ['Casa', 'Casa'], ['Ao ar livre', 'Ao ar livre'], ['Academia e casa', 'Academia e casa']];
const sleepLabels = { 1: 'Muito ruim', 2: 'Ruim', 3: 'Regular', 4: 'Boa', 5: 'Excelente' };
const stressLabels = { 1: 'Muito baixo', 2: 'Baixo', 3: 'Moderado', 4: 'Alto', 5: 'Muito alto' };
const OTHER = '__outro__';
const strip = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const match = (list, v) => list.find(([o]) => strip(o) === strip(v))?.[0];
const str = (v) => (v === null || v === undefined ? '' : String(v));

/** Pílulas com opção "Outro" que abre um campo livre. */
function ChoiceWithOther({ label, list, value, onChange, otherLabel }) {
  const known = match(list, value);
  const [other, setOther] = useState(!known && !!value);
  const selected = other ? OTHER : known || '';
  return (
    <>
      <SelectField
        label={label}
        options={[...list.map(([value, l]) => ({ value, label: l })), { value: OTHER, label: 'Outro' }]}
        value={selected}
        onChange={(v) => {
          if (v === OTHER) { setOther(true); if (known) onChange(''); return; }
          setOther(false);
          onChange(v);
        }}
      />
      {other ? <Input label={otherLabel} value={value} onChangeText={onChange} /> : null}
    </>
  );
}

export default function AnamnesisScreen() {
  const [form, setForm] = useState(empty);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hasExisting, setHasExisting] = useState(false);
  const [injury, setInjury] = useState(false);
  const [restriction, setRestriction] = useState(false);

  useEffect(() => {
    anamnesisService.getOwn().then((r) => {
      const d = r.data.data;
      if (!d) return;
      const loaded = Object.fromEntries(Object.keys(empty).map((k) => [k, str(d[k])]));
      setForm(loaded);
      setHasExisting(true);
      setInjury(!!loaded.injuries.trim());
      setRestriction(!!loaded.healthRestrictions.trim());
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const set = (field) => (v) => setForm((p) => ({ ...p, [field]: v }));

  const save = async () => {
    setSaving(true);
    try {
      await anamnesisService.save({
        ...form,
        injuries: injury ? form.injuries : '',
        healthRestrictions: restriction ? form.healthRestrictions : '',
        availableDaysPerWeek: form.availableDaysPerWeek ? parseInt(form.availableDaysPerWeek, 10) : null,
        sleepQuality: form.sleepQuality ? parseInt(form.sleepQuality, 10) : null,
        stressLevel: form.stressLevel ? parseInt(form.stressLevel, 10) : null,
      });
      setHasExisting(true);
      showAlert('Perfil de treino', 'Informações salvas com sucesso!');
    } catch (err) {
      showAlert('Perfil de treino', apiErrorMessage(err, 'Erro ao salvar.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  const scale = (labels) => Object.entries(labels).map(([v, l]) => ({ value: v, label: `${v} · ${l}` }));

  return (
    <Screen edges={[]}>
      <Txt variant="muted">Essas informações ajudam seu personal a montar treinos mais seguros e alinhados aos seus objetivos.</Txt>
      <Notice variant={hasExisting ? 'success' : 'warning'}>{hasExisting ? 'Informações carregadas' : 'Perfil pronto para ser preenchido'}</Notice>

      <Section title="Objetivo e experiência">
        <ChoiceWithOther label="Objetivo principal" list={goals} value={form.mainGoal} onChange={set('mainGoal')} otherLabel="Qual é seu objetivo?" />
        <ChoiceWithOther label="Experiência com treino" list={experiences} value={form.trainingExperience} onChange={set('trainingExperience')} otherLabel="Descreva sua experiência" />
      </Section>

      <Section title="Rotina de treino">
        <SelectField
          label="Dias disponíveis por semana"
          options={[1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: String(n), label: String(n) }))}
          value={form.availableDaysPerWeek}
          onChange={set('availableDaysPerWeek')}
        />
        <ChoiceWithOther label="Onde você treina" list={locations} value={form.trainingLocation} onChange={set('trainingLocation')} otherLabel="Descreva o local" />
        <Input label="Equipamentos disponíveis" multiline placeholder="Halteres, elásticos, esteira..." value={form.availableEquipment} onChangeText={set('availableEquipment')} />
      </Section>

      <Section title="Saúde">
        <SwitchField label="Tem alguma lesão ou dor?" value={injury} onChange={setInjury} />
        {injury ? <Input label="Descreva lesões ou dores" multiline value={form.injuries} onChangeText={set('injuries')} /> : null}
        <SwitchField label="Tem restrição médica?" value={restriction} onChange={setRestriction} />
        {restriction ? <Input label="Descreva as restrições" multiline value={form.healthRestrictions} onChangeText={set('healthRestrictions')} /> : null}
      </Section>

      <Section title="Bem-estar">
        <SelectField label="Qualidade do sono" options={scale(sleepLabels)} value={form.sleepQuality} onChange={set('sleepQuality')} />
        <SelectField label="Nível de estresse" options={scale(stressLabels)} value={form.stressLevel} onChange={set('stressLevel')} />
        <Input label="Rotina alimentar" multiline value={form.foodRoutineNotes} onChangeText={set('foodRoutineNotes')} />
        <Input label="Observações adicionais" multiline value={form.additionalNotes} onChangeText={set('additionalNotes')} />
      </Section>

      <Button title="Salvar perfil de treino" loading={saving} onPress={save} />
    </Screen>
  );
}
