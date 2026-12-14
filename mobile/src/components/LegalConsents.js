import { router } from 'expo-router';
import { View } from 'react-native';
import { SwitchField } from './forms';
import { Row, Txt } from './ui';

/** Aceite obrigatório dos termos e da política, com links para lê-los no app. */
export function LegalConsents({ terms, privacy, onTerms, onPrivacy }) {
  return (
    <View style={{ gap: 8 }}>
      <SwitchField label="Li e concordo com os Termos de Uso" value={terms} onChange={onTerms} />
      <SwitchField label="Li e concordo com a Política de Privacidade" value={privacy} onChange={onPrivacy} />
      <Row>
        <Txt variant="link" onPress={() => router.push('/legal/termos')}>Ler os Termos</Txt>
        <Txt variant="link" onPress={() => router.push('/legal/privacidade')}>Ler a Política</Txt>
      </Row>
    </View>
  );
}
