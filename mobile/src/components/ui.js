import { useState } from 'react';
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { radius, space, useTheme } from '../theme/theme';

/** Tela rolável com "puxar para atualizar". */
export function Screen({ children, onRefresh, edges = ['top'], contentStyle, scroll = true }) {
  const t = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = onRefresh ? async () => {
    setRefreshing(true);
    try { await onRefresh(); } finally { setRefreshing(false); }
  } : undefined;

  if (!scroll) {
    return <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: t.bg }}>{children}</SafeAreaView>;
  }
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        contentContainerStyle={[{ padding: space.lg, gap: space.md, paddingBottom: space.xl * 2 }, contentStyle]}
        keyboardShouldPersistTaps="handled"
        refreshControl={handleRefresh ? <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={t.primary} /> : undefined}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Title({ children, subtitle, right }) {
  const t = useTheme();
  return (
    <View style={styles.titleRow}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, { color: t.text }]}>{children}</Text>
        {subtitle ? <Text style={[styles.subtitle, { color: t.textSecondary }]}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Card({ children, style, onPress }) {
  const t = useTheme();
  const base = [styles.card, { backgroundColor: t.surface, borderColor: t.border }, style];
  if (onPress) {
    return <Pressable onPress={onPress} style={({ pressed }) => [...base, pressed && { opacity: 0.7 }]}>{children}</Pressable>;
  }
  return <View style={base}>{children}</View>;
}

export function Section({ title, description, children, right }) {
  const t = useTheme();
  return (
    <Card>
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.sectionTitle, { color: t.text }]}>{title}</Text>
          {description ? <Text style={[styles.small, { color: t.textSecondary }]}>{description}</Text> : null}
        </View>
        {right}
      </View>
      {children ? <View style={{ marginTop: space.md, gap: space.sm }}>{children}</View> : null}
    </Card>
  );
}

export function Txt({ children, variant = 'body', color, style, numberOfLines, onPress }) {
  const t = useTheme();
  const variants = {
    body: { fontSize: 15, color: t.text },
    strong: { fontSize: 15, fontWeight: '600', color: t.text },
    muted: { fontSize: 13, color: t.textSecondary },
    small: { fontSize: 12, color: t.textSecondary },
    link: { fontSize: 14, fontWeight: '600', color: t.link },
  };
  return <Text numberOfLines={numberOfLines} onPress={onPress} style={[variants[variant], color && { color }, style]}>{children}</Text>;
}

export function Button({ title, onPress, variant = 'primary', loading, disabled, icon: Icon, size = 'md', style }) {
  const t = useTheme();
  const palette = {
    primary: { bg: t.primaryStrong, fg: t.onPrimary, border: t.primaryStrong },
    secondary: { bg: t.surfaceSubtle, fg: t.text, border: t.surfaceSubtle },
    outline: { bg: 'transparent', fg: t.text, border: t.borderStrong },
    danger: { bg: t.dangerBg, fg: t.dangerText, border: t.dangerBg },
    success: { bg: t.success, fg: '#fff', border: t.success },
  }[variant];
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        size === 'sm' && styles.buttonSm,
        { backgroundColor: palette.bg, borderColor: palette.border, opacity: off ? 0.55 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={palette.fg} /> : (
        <>
          {Icon ? <Icon size={size === 'sm' ? 14 : 16} color={palette.fg} /> : null}
          <Text style={{ color: palette.fg, fontWeight: '600', fontSize: size === 'sm' ? 13 : 15 }}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Input({ label, multiline, style, ...props }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={{ fontSize: 13, fontWeight: '600', color: t.text }}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={t.textSecondary}
        multiline={multiline}
        style={[
          styles.input,
          { borderColor: t.controlBorder, color: t.text, backgroundColor: t.surface },
          multiline && { minHeight: 90, textAlignVertical: 'top' },
          style,
        ]}
        {...props}
      />
    </View>
  );
}

export function Badge({ children, variant = 'gray' }) {
  const t = useTheme();
  const map = {
    gray: [t.surfaceSubtle, t.textSecondary],
    success: [t.successBg, t.successText],
    warning: [t.warningBg, t.warningText],
    danger: [t.dangerBg, t.dangerText],
    info: [t.primarySoft, t.link],
  };
  const [bg, fg] = map[variant] || map.gray;
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={{ color: fg, fontSize: 11, fontWeight: '600' }}>{children}</Text>
    </View>
  );
}

export function Notice({ children, variant = 'warning' }) {
  const t = useTheme();
  const map = {
    warning: [t.warningBg, t.warningText],
    success: [t.successBg, t.successText],
    danger: [t.dangerBg, t.dangerText],
    info: [t.primarySoft, t.link],
  };
  const [bg, fg] = map[variant];
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.sm, padding: space.md }}>
      {typeof children === 'string' ? <Text style={{ color: fg, fontSize: 13 }}>{children}</Text> : children}
    </View>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  const t = useTheme();
  return (
    <Card style={{ alignItems: 'center', paddingVertical: space.xl * 1.5 }}>
      {Icon ? (
        <View style={[styles.emptyIcon, { backgroundColor: t.primarySoft }]}>
          <Icon size={26} color={t.link} />
        </View>
      ) : null}
      <Text style={{ color: t.text, fontWeight: '600', fontSize: 16, textAlign: 'center', marginTop: space.md }}>{title}</Text>
      {description ? <Text style={{ color: t.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 4 }}>{description}</Text> : null}
      {action ? <View style={{ marginTop: space.lg, alignSelf: 'stretch' }}>{action}</View> : null}
    </Card>
  );
}

export function Loading({ full = true }) {
  const t = useTheme();
  return (
    <View style={[full ? { flex: 1 } : { paddingVertical: space.xl }, { alignItems: 'center', justifyContent: 'center', backgroundColor: full ? t.bg : 'transparent' }]}>
      <ActivityIndicator size="large" color={t.primary} />
    </View>
  );
}

export function Stat({ label, value, hint }) {
  const t = useTheme();
  return (
    <Card style={{ flex: 1, minWidth: '45%' }}>
      <Text style={{ color: t.textSecondary, fontSize: 12 }}>{label}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: t.text, fontSize: 22, fontWeight: '700', marginTop: 4 }}>{value}</Text>
      {hint ? <Text style={{ color: t.textSecondary, fontSize: 11, marginTop: 2 }}>{hint}</Text> : null}
    </Card>
  );
}

export function Row({ children, style, gap = space.sm }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap, flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Divider() {
  const t = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.border, marginVertical: space.sm }} />;
}

export function ProgressBar({ value, max }) {
  const t = useTheme();
  const ratio = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: t.surfaceSubtle, overflow: 'hidden' }}>
      <View style={{ width: `${ratio * 100}%`, height: 8, backgroundColor: t.primary }} />
    </View>
  );
}

/** Seletor simples em "pílulas" (substitui <select> do web). */
export function Chips({ options, value, onChange }) {
  const t = useTheme();
  return (
    <Row>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={String(opt.value)}
            onPress={() => onChange(opt.value)}
            style={[styles.chip, { backgroundColor: active ? t.primaryStrong : t.surfaceSubtle }]}
          >
            <Text style={{ color: active ? t.onPrimary : t.text, fontSize: 13, fontWeight: '600' }}>{opt.label}</Text>
          </Pressable>
        );
      })}
    </Row>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  title: { fontSize: 26, fontWeight: '700' },
  subtitle: { fontSize: 14, marginTop: 4 },
  sectionTitle: { fontSize: 16, fontWeight: '600' },
  small: { fontSize: 12, marginTop: 2 },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg },
  button: {
    minHeight: 46, paddingHorizontal: space.lg, borderRadius: radius.md, borderWidth: 1,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  buttonSm: { minHeight: 34, paddingHorizontal: space.md, borderRadius: radius.sm },
  input: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, alignSelf: 'flex-start' },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill },
});
