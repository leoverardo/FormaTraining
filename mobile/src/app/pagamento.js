import { useCallback, useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Button, Card, EmptyState, Notice, Row, Screen, Txt } from '../components/ui';
import { onboardingService } from '../services/onboardingService';
import { ONBOARDING_KEY, storage } from '../services/storage';
import { canPurchasePlatformPlan, SITE_ONLY_MESSAGE } from '../utils/billing';


/** Status do pagamento do cadastro de personal (atualiza a cada 5s). */
function OnboardingPaymentScreenFlow() {
  const params = useLocalSearchParams();
  const [id, setId] = useState(params.onboardingId ? String(params.onboardingId) : null);
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [resolved, setResolved] = useState(!!params.onboardingId);

  useEffect(() => {
    if (id) return;
    storage.get(ONBOARDING_KEY).then((v) => { if (v) setId(v); }).finally(() => setResolved(true));
  }, [id]);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const r = await onboardingService.paymentStatus(id);
      setStatus(r.data?.data || null);
    } catch { /* tenta de novo no próximo ciclo */ } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (status?.isPaymentConfirmed) storage.remove(ONBOARDING_KEY);
  }, [status?.isPaymentConfirmed]);

  if (resolved && !id) {
    return <Screen edges={[]}><EmptyState title="Contratação não encontrada" description="Volte ao cadastro para iniciar a contratação." /></Screen>;
  }

  const confirmed = !!status?.isPaymentConfirmed;

  return (
    <Screen edges={[]}>
      <Card style={{ gap: 10 }}>
        <Txt style={{ fontSize: 18, fontWeight: '700' }}>{confirmed ? 'Pagamento confirmado' : 'Aguardando confirmação do pagamento'}</Txt>
        <Txt variant="muted">
          {confirmed
            ? 'Sua assinatura foi ativada. Confira seu e-mail para definir a senha e concluir o acesso.'
            : 'Seu pagamento está em processamento. Esta tela atualiza automaticamente.'}
        </Txt>
        <Txt variant="small">Cadastro: {status?.onboardingStatus || '-'}</Txt>
        <Txt variant="small">Assinatura: {status?.subscriptionStatus || '-'}</Txt>
        <Txt variant="small">Pagamento: {status?.paymentStatus || '-'}</Txt>
        <Row>
          <Button size="sm" title="Atualizar status" loading={loading} onPress={load} />
          {status?.checkoutUrl && !confirmed ? <Button size="sm" variant="outline" title="Voltar ao pagamento" onPress={() => WebBrowser.openBrowserAsync(status.checkoutUrl)} /> : null}
        </Row>
      </Card>
      {confirmed ? (
        <>
          <Notice variant="success">Tudo certo! Use o link do e-mail para definir sua senha.</Notice>
          <Button title="Definir senha" variant="outline" onPress={() => router.push('/definir-senha')} />
          <Button title="Ir para o login" onPress={() => router.replace('/login')} />
        </>
      ) : null}
    </Screen>
  );
}

/** Nos apps das lojas o cadastro pago de personal fica no site (ver utils/billing.js). */
export default function OnboardingPaymentScreen() {
  if (canPurchasePlatformPlan) return <OnboardingPaymentScreenFlow />;
  return (
    <Screen>
      <Notice variant="info">{`Pagamento: ${SITE_ONLY_MESSAGE} Depois é só entrar no app com seu e-mail e senha.`}</Notice>
    </Screen>
  );
}
