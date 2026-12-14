import { Pressable, View } from 'react-native';
import { Txt } from './ui';
import { useTheme } from '../theme/theme';

export function RatingInput({ label, value, onChange }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Txt variant="strong" style={{ fontSize: 13 }}>{label}</Txt>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[1, 2, 3, 4, 5].map((v) => (
          <Pressable
            key={v}
            onPress={() => onChange(v)}
            accessibilityLabel={`${label}: ${v}`}
            style={{
              width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
              backgroundColor: value === v ? t.primaryStrong : t.surfaceSubtle,
            }}
          >
            <Txt variant="strong" color={value === v ? '#fff' : t.textSecondary}>{v}</Txt>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
