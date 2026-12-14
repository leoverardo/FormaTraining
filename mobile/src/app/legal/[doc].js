import { useEffect, useState } from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Loading, Notice, Screen, Txt } from '../../components/ui';
import { legalService } from '../../services/privacyService';

const docs = {
  privacidade: { title: 'Política de Privacidade', load: legalService.getPrivacyPolicy },
  termos: { title: 'Termos de Uso', load: legalService.getTermsOfUse },
};

export default function LegalScreen() {
  const { doc } = useLocalSearchParams();
  const cfg = docs[doc] || docs.termos;
  const [content, setContent] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    cfg.load().then((r) => { if (active) setContent(r.data?.data?.contentMarkdown || ''); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [cfg]);

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: cfg.title }} />
      {failed ? <Notice variant="danger">Não foi possível carregar este documento. Tente novamente mais tarde.</Notice>
        : content === null ? <Loading full={false} /> : <Txt style={{ lineHeight: 22 }}>{content}</Txt>}
    </Screen>
  );
}
