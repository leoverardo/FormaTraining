import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import { Button, Card, Input, Row, Txt } from './ui';
import { formatCalendarDate, todayIso, toNumberOrNull } from '../utils/format';
import { useTheme } from '../theme/theme';
import { DateField } from './DateField';

export const metricLabels = [
  ['weight', 'Peso', 'kg'],
  ['height', 'Altura', 'cm'],
  ['chest', 'Peito', 'cm'],
  ['waist', 'Cintura', 'cm'],
  ['abdomen', 'Abdômen', 'cm'],
  ['hip', 'Quadril', 'cm'],
  ['rightArm', 'Braço direito', 'cm'],
  ['leftArm', 'Braço esquerdo', 'cm'],
  ['rightThigh', 'Coxa direita', 'cm'],
  ['leftThigh', 'Coxa esquerda', 'cm'],
  ['bodyFatPercentage', 'Gordura corporal', '%'],
];

const numberFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
export const fmt = (v) => numberFormat.format(v);

const emptyForm = () => ({
  ...Object.fromEntries(metricLabels.map(([field]) => [field, ''])),
  notes: '',
  progressDate: todayIso(),
});

/** Formulário de novo registro de medidas (usado pelo aluno e pelo personal). */
export function ProgressForm({ onSubmit, onCancel }) {
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      const payload = Object.fromEntries(metricLabels.map(([field]) => [field, toNumberOrNull(form[field])]));
      payload.progressDate = form.progressDate || null;
      payload.notes = form.notes || null;
      await onSubmit(payload);
      setForm(emptyForm());
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={{ gap: 12 }}>
      <Txt variant="strong">Novo registro</Txt>
      <DateField label="Data" maximumDate={new Date()} value={form.progressDate} onChange={(v) => setForm((p) => ({ ...p, progressDate: v }))} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {metricLabels.map(([field, label, unit]) => (
          <View key={field} style={{ width: '47%' }}>
            <Input
              label={`${label} (${unit})`}
              keyboardType="decimal-pad"
              value={form[field]}
              onChangeText={(v) => setForm((p) => ({ ...p, [field]: v }))}
            />
          </View>
        ))}
      </View>
      <Input label="Observações" multiline value={form.notes} onChangeText={(v) => setForm((p) => ({ ...p, notes: v }))} />
      <Row style={{ flexWrap: 'nowrap' }}>
        <Button title="Cancelar" variant="secondary" style={{ flex: 1 }} onPress={onCancel} />
        <Button title="Salvar" style={{ flex: 1 }} loading={saving} onPress={submit} />
      </Row>
    </Card>
  );
}

/** Card de um registro de medidas da linha do tempo. */
export function ProgressRecord({ record, label, onDelete }) {
  const t = useTheme();
  return (
    <Card style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <View style={{ flex: 1 }}>
          <Txt variant="strong" style={{ fontSize: 17 }}>{formatCalendarDate(record.progressDate)}</Txt>
          {label ? <Txt variant="small">{label}</Txt> : null}
        </View>
        {onDelete ? (
          <Pressable onPress={onDelete} hitSlop={10} accessibilityLabel="Remover registro">
            <Trash2 size={18} color={t.dangerText} />
          </Pressable>
        ) : null}
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 }}>
        {metricLabels.filter(([field]) => record[field] != null).map(([field, metric, unit]) => (
          <View key={field} style={{ width: '50%' }}>
            <Txt variant="small">{metric}</Txt>
            <Txt variant="strong">{fmt(record[field])} <Txt variant="small">{unit}</Txt></Txt>
          </View>
        ))}
      </View>
      {record.notes ? (
        <View style={{ backgroundColor: t.surfaceMuted, borderRadius: 10, padding: 10 }}>
          <Txt variant="small" style={{ fontWeight: '600' }}>Observações</Txt>
          <Txt style={{ marginTop: 4 }}>{record.notes}</Txt>
        </View>
      ) : null}
    </Card>
  );
}
