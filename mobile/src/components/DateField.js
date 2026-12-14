import { createElement, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Calendar, Clock } from 'lucide-react-native';
import { Button } from './ui';
import { useTheme } from '../theme/theme';

const pad = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' / 'HH:MM' -> Date (horário local). */
function toDate(value, mode) {
  const now = new Date();
  if (!value) return now;
  if (mode === 'time') {
    const m = /^(\d{1,2}):(\d{2})/.exec(value);
    if (!m) return now;
    const d = new Date(now);
    d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    return d;
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : now;
}

function fromDate(d, mode) {
  return mode === 'time'
    ? `${pad(d.getHours())}:${pad(d.getMinutes())}`
    : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function display(value, mode) {
  if (!value) return '';
  if (mode === 'time') return value.slice(0, 5);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : value;
}

/**
 * Campo de data ou hora com seletor nativo.
 * value/onChange usam 'YYYY-MM-DD' (mode="date") ou 'HH:MM' (mode="time"); '' quando vazio.
 */
export function DateField({ label, value, onChange, mode = 'date', placeholder, optional, maximumDate, minimumDate }) {
  const t = useTheme();
  const isDark = useColorScheme() === 'dark';
  const [iosOpen, setIosOpen] = useState(false);
  const [draft, setDraft] = useState(() => toDate(value, mode));
  const Icon = mode === 'time' ? Clock : Calendar;
  const boxStyle = [styles.box, { borderColor: t.controlBorder, backgroundColor: t.surface }];

  const labelEl = label ? <Text style={{ fontSize: 13, fontWeight: '600', color: t.text }}>{label}</Text> : null;

  if (Platform.OS === 'web') {
    // No navegador o seletor nativo do sistema vem do próprio <input>.
    return (
      <View style={{ gap: 6 }}>
        {labelEl}
        {createElement('input', {
          type: mode,
          value: value || '',
          onChange: (e) => onChange(e.target.value),
          max: maximumDate ? fromDate(maximumDate, mode) : undefined,
          min: minimumDate ? fromDate(minimumDate, mode) : undefined,
          style: {
            border: `1px solid ${t.controlBorder}`, borderRadius: 10, padding: '10px 12px', fontSize: 15,
            color: t.text, background: t.surface, colorScheme: isDark ? 'dark' : 'light', fontFamily: 'inherit',
          },
        })}
      </View>
    );
  }

  const open = () => {
    const current = toDate(value, mode);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: current, mode, is24Hour: true, maximumDate, minimumDate,
        onChange: (event, d) => { if (event.type === 'set' && d) onChange(fromDate(d, mode)); },
      });
      return;
    }
    setDraft(current);
    setIosOpen(true);
  };

  return (
    <View style={{ gap: 6 }}>
      {labelEl}
      <Pressable onPress={open} style={({ pressed }) => [boxStyle, { opacity: pressed ? 0.7 : 1 }]}>
        <Text style={{ flex: 1, fontSize: 15, color: value ? t.text : t.textSecondary }}>
          {value ? display(value, mode) : placeholder || (mode === 'time' ? 'Selecionar horário' : 'Selecionar data')}
        </Text>
        <Icon size={18} color={t.textSecondary} />
      </Pressable>
      {Platform.OS === 'ios' ? (
        <Modal visible={iosOpen} transparent animationType="slide" onRequestClose={() => setIosOpen(false)}>
          <Pressable style={styles.backdrop} onPress={() => setIosOpen(false)} />
          <View style={[styles.sheet, { backgroundColor: t.surface }]}>
            <DateTimePicker
              value={draft}
              mode={mode}
              display={mode === 'date' ? 'inline' : 'spinner'}
              locale="pt-BR"
              is24Hour
              maximumDate={maximumDate}
              minimumDate={minimumDate}
              themeVariant={isDark ? 'dark' : 'light'}
              onChange={(_, d) => d && setDraft(d)}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {optional && value ? (
                <View style={{ flex: 1 }}><Button title="Limpar" variant="secondary" onPress={() => { onChange(''); setIosOpen(false); }} /></View>
              ) : null}
              <View style={{ flex: 1 }}><Button title="Cancelar" variant="secondary" onPress={() => setIosOpen(false)} /></View>
              <View style={{ flex: 1 }}><Button title="OK" onPress={() => { onChange(fromDate(draft, mode)); setIosOpen(false); }} /></View>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { padding: 16, paddingBottom: 34, gap: 12, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
});
