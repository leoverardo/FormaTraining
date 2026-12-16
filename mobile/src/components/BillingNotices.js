import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Button, Notice, Txt } from './ui';
import { trainerService } from '../services/trainerService';
import { formatDayMonth } from '../services/billingService';
import { useTheme } from '../theme/theme';

/** Aviso de carência: assinatura em PastDue continua com acesso até graceEndsAt. */
export function PastDueNotice({ subscription, showLink = true }) {
  const t = useTheme();
  if (subscription?.effectiveStatus !== 'PastDue') return null;
  return (
    <Notice>
      <View style={{ gap: 6 }}>
        <Txt color={t.warningText} style={{ fontWeight: '600' }}>
          {`Pagamento pendente — regularize até ${formatDayMonth(subscription.graceEndsAt)}`}
        </Txt>
        {showLink ? <Button size="sm" variant="secondary" title="Ver assinatura" onPress={() => router.push('/personal/assinatura')} /> : null}
      </View>
    </Notice>
  );
}

/** Busca a assinatura do personal ao focar a tela e mostra o aviso de carência, se houver. */
export function TrainerPastDueBanner() {
  const [sub, setSub] = useState(null);
  useFocusEffect(useCallback(() => {
    let alive = true;
    trainerService.getSubscription()
      .then((r) => { if (alive) setSub(r.data?.data || null); })
      .catch(() => { if (alive) setSub(null); });
    return () => { alive = false; };
  }, []));
  return <PastDueNotice subscription={sub} />;
}
