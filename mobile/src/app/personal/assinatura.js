import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useLocalSearchParams } from 'expo-router';
import { Badge, Button, Card, Chips, Divider, Input, Loading, Notice, Row, Screen, Section, Txt } from '../../components/ui';
import { PastDueNotice } from '../../components/BillingNotices';
import { trainerService } from '../../services/trainerService';
import { paymentService } from '../../services/paymentService';
import {
  billingService, cycleLabels, cycleOptions, cycleValues, featureLabels, findOption, formatCents, formatDate, planTaglines,
} from '../../services/billingService';
import { apiErrorMessage } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { showAlert } from '../../utils/alert';
import { canPurchasePlatformPlan, SITE_ONLY_MESSAGE } from '../../utils/billing';

const statusLabels = {
  Active: 'Ativa',
  PastDue: 'Pagamento pendente',
  Pending: 'Aguardando pagamento',
  Expired: 'Expirada',
  Canceled: 'Cancelada',
  Abandoned: 'Checkout expirado',
};
const statusVariant = { Active: 'success', PastDue: 'warning', Pending: 'warning', Expired: 'danger', Canceled: 'gray', Abandoned: 'gray' };
const paymentStatus = (s) => (s === 'Approved' ? 'Pago' : s === 'Rejected' ? 'Recusado' : s);

/** Também é a tela mostrada quando a API responde ACTIVE_SUBSCRIPTION_REQUIRED ou PLAN_FEATURE_REQUIRED. */
function SubscriptionContent({ blockedMessage }) {
  const { refreshMe } = useAuth();
  const [sub, setSub] = useState(null);
  const [plans, setPlans] = useState([]);
  const [couponsEnabled, setCouponsEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [cycle, setCycle] = useState('Monthly');
  const [coupon, setCoupon] = useState('');

  const load = useCallback(async () => {
    const [s, p, c] = await Promise.allSettled([
      trainerService.getSubscription(),
      billingService.getPublicPlans(),
      billingService.getBillingConfig(),
    ]);
    setSub(s.status === 'fulfilled' ? s.value.data?.data || null : null);
    if (p.status === 'fulfilled') setPlans(p.value.data?.data || []);
    if (c.status === 'fulfilled') setCouponsEnabled(!!c.value.data?.data?.couponsEnabled);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const run = async (key, action, successMessage) => {
    if (busy) return null;
    setBusy(key);
    try {
      const res = await action();
      if (successMessage) showAlert('Assinatura', res?.data?.message || successMessage);
      return res;
    } catch (err) {
      showAlert('Assinatura', apiErrorMessage(err, err.message || 'Não foi possível concluir. Tente novamente.'));
      return null;
    } finally {
      setBusy(null);
    }
  };

  /** Abre o checkout no navegador e, ao voltar, recarrega o status. */
  const openCheckout = async (url) => {
    if (!url) { showAlert('Assinatura', 'Checkout indisponível no momento.'); return; }
    await WebBrowser.openBrowserAsync(url);
    await load();
    await refreshMe?.();
  };

  const choosePlan = async (plan) => {
    const res = await run(`plan:${plan.id}`, () => paymentService.createCheckout({
      platformPlanId: plan.id,
      billingCycle: cycleValues[cycle],
      couponCode: couponsEnabled ? coupon.trim() || null : null,
    }));
    if (res) await openCheckout(res.data?.data?.checkoutUrl);
  };

  const confirmCancel = () => showAlert(
    'Cancelar assinatura',
    `A renovação automática será encerrada. Você mantém o acesso até ${formatDate(sub?.endDate)}; depois disso o painel e a área dos seus alunos ficam bloqueados. Seus dados são preservados.`,
    [
      { text: 'Voltar', style: 'cancel' },
      {
        text: 'Cancelar renovação',
        style: 'destructive',
        onPress: async () => { if (await run('cancel', () => billingService.cancelSubscription(), 'Cancelamento agendado.')) load(); },
      },
    ],
  );

  const confirmUndo = () => showAlert(
    'Desfazer cancelamento',
    `A renovação já foi encerrada na operadora, então uma nova assinatura é criada: você paga agora o valor atual do ciclo do seu plano e o novo período começa depois de ${formatDate(sub?.endDate)}, somando o tempo que você ainda tem.`,
    [
      { text: 'Voltar', style: 'cancel' },
      {
        text: 'Ir para o pagamento',
        onPress: async () => {
          const res = await run('undo', () => billingService.undoCancel());
          if (res) await openCheckout(res.data?.data?.checkoutUrl);
        },
      },
    ],
  );

  const schedulePlan = async (plan) => {
    if (await run(`change:${plan.id}`, () => billingService.schedulePlanChange(plan.id), 'Troca de plano agendada.')) load();
  };

  const keepPlan = async () => {
    if (await run('keep', () => billingService.cancelPlanChange(), 'Troca de plano cancelada.')) load();
  };

  if (loading) return <Loading full={false} />;

  const effective = sub?.effectiveStatus || sub?.status;
  const hasAccess = !!sub?.hasAccess;
  // Troca só no mesmo ciclo e vale na próxima renovação.
  const canChangePlan = canPurchasePlatformPlan && hasAccess && !sub.cancelAtPeriodEnd && !!sub.abacatePaySubscriptionId;
  const changeTargets = canChangePlan ? plans.filter((p) => p.code !== sub.planCode && findOption(p, sub.billingCycle)) : [];
  const showChooser = canPurchasePlatformPlan && (!sub || !hasAccess);

  return (
    <View style={{ gap: 14 }}>
      {blockedMessage ? <Notice>{blockedMessage}</Notice> : null}

      {sub ? (
        <Card style={{ gap: 6 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt variant="strong" style={{ fontSize: 18 }}>{sub.planName}</Txt>
            <Badge variant={statusVariant[effective] || 'gray'}>{statusLabels[effective] || effective}</Badge>
          </Row>
          <Txt variant="muted">
            {`Ciclo: ${cycleLabels[sub.billingCycle] || sub.billingCycle}${sub.contractedPriceInCents ? ` · ${formatCents(sub.contractedPriceInCents)}` : ''}`}
          </Txt>
          <Txt variant="muted">{sub.hasUnlimitedStudents ? 'Alunos ilimitados' : `Até ${sub.maxActiveStudents} alunos ativos`}</Txt>
          {hasAccess && !sub.cancelAtPeriodEnd && effective === 'Active' ? <Txt variant="muted">{`Próxima renovação: ${formatDate(sub.endDate)}`}</Txt> : null}

          <PastDueNotice subscription={sub} showLink={false} />

          {sub.cancelAtPeriodEnd && hasAccess ? (
            <Notice variant="info">
              <View style={{ gap: 6 }}>
                <Txt>{`Cancelamento agendado. Seu acesso continua até ${formatDate(sub.endDate)}.`}</Txt>
                {sub.canUndoCancel && canPurchasePlatformPlan ? (
                  <Button size="sm" variant="secondary" title="Desfazer cancelamento" loading={busy === 'undo'} disabled={!!busy} onPress={confirmUndo} />
                ) : null}
              </View>
            </Notice>
          ) : null}

          {sub.scheduledPlanName ? (
            <Notice variant="info">
              <View style={{ gap: 6 }}>
                <Txt>{`Seu plano muda para ${sub.scheduledPlanName} em ${formatDate(sub.scheduledChangeDate)}.`}</Txt>
                <Button size="sm" variant="secondary" title="Manter plano atual" loading={busy === 'keep'} disabled={!!busy} onPress={keepPlan} />
              </View>
            </Notice>
          ) : null}

          {sub.pendingCheckoutUrl && !hasAccess && canPurchasePlatformPlan ? (
            <Button size="sm" title="Continuar pagamento" onPress={() => openCheckout(sub.pendingCheckoutUrl)} />
          ) : null}

          {sub.features?.length ? (
            <View style={{ gap: 2, paddingTop: 4 }}>
              {sub.features.filter((f) => featureLabels[f]).map((f) => <Txt key={f} variant="small">{`✓ ${featureLabels[f]}`}</Txt>)}
            </View>
          ) : null}

          {hasAccess && !sub.cancelAtPeriodEnd ? (
            <Button size="sm" variant="danger" title="Cancelar assinatura" loading={busy === 'cancel'} disabled={!!busy} onPress={confirmCancel} />
          ) : null}
        </Card>
      ) : <Notice variant="info">{canPurchasePlatformPlan ? 'Nenhuma assinatura encontrada. Escolha um plano abaixo.' : 'Nenhuma assinatura encontrada.'}</Notice>}

      {!canPurchasePlatformPlan ? <Notice variant="info">{SITE_ONLY_MESSAGE}</Notice> : null}

      {changeTargets.length > 0 && !sub.scheduledPlanName ? (
        <Section title="Trocar de plano" description={`A troca vale a partir da próxima renovação (${formatDate(sub.endDate)}), no mesmo ciclo. Não há cobrança proporcional.`}>
          {changeTargets.map((p) => {
            const option = findOption(p, sub.billingCycle);
            return (
              <Card key={p.id} style={{ gap: 6 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="strong">{p.name}</Txt>
                  {p.isRecommended ? <Badge variant="info">Recomendado</Badge> : null}
                </Row>
                <Txt variant="small">
                  {`${formatCents(option.finalAmountInCents)}/${(cycleLabels[sub.billingCycle] || '').toLowerCase()} · ${p.hasUnlimitedStudents ? 'alunos ilimitados' : `até ${p.maxActiveStudents} alunos`}`}
                </Txt>
                <Button size="sm" variant="secondary" title="Mudar na renovação" loading={busy === `change:${p.id}`} disabled={!!busy} onPress={() => schedulePlan(p)} />
              </Card>
            );
          })}
        </Section>
      ) : null}

      {showChooser ? (
        <Section title="Escolher plano">
          <Chips options={cycleOptions} value={cycle} onChange={setCycle} />
          {couponsEnabled ? <Input placeholder="Cupom de desconto (opcional)" autoCapitalize="characters" value={coupon} onChangeText={setCoupon} /> : null}
          {plans.length === 0 ? <Txt variant="muted">Nenhum plano disponível no momento.</Txt> : null}
          {plans.map((p) => {
            const option = findOption(p, cycle);
            return (
              <Card key={p.id} style={{ gap: 6 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="strong" style={{ fontSize: 16 }}>{p.name}</Txt>
                  {p.isRecommended ? <Badge variant="info">Recomendado</Badge> : null}
                </Row>
                <Txt variant="muted">{planTaglines[p.code] || p.description}</Txt>
                {option ? (
                  <>
                    <Txt variant="strong">{`${formatCents(option.finalAmountInCents)}/${cycleLabels[cycle].toLowerCase()}`}</Txt>
                    {cycle !== 'Monthly' ? <Txt variant="small">{`equivale a ${formatCents(option.monthlyEquivalentInCents)}/mês`}</Txt> : null}
                  </>
                ) : <Txt variant="small">Indisponível neste ciclo</Txt>}
                <Txt variant="small">{p.hasUnlimitedStudents ? 'Alunos ilimitados' : `Até ${p.maxActiveStudents} alunos ativos`}</Txt>
                <Button
                  title={`Assinar ${p.name}`}
                  disabled={!option || !!busy}
                  loading={busy === `plan:${p.id}`}
                  onPress={() => choosePlan(p)}
                />
              </Card>
            );
          })}
          <Txt variant="small">O pagamento é concluído em uma página segura do provedor de pagamento.</Txt>
        </Section>
      ) : null}

      {sub?.payments?.length ? (
        <Section title="Pagamentos">
          {sub.payments.map((p, i) => (
            <View key={p.id} style={{ gap: 6 }}>
              {i > 0 ? <Divider /> : null}
              <Row style={{ justifyContent: 'space-between' }}>
                <Txt variant="muted">{formatDate(p.paidAt || p.createdAt)}</Txt>
                <Txt variant="muted">{paymentStatus(p.status)}</Txt>
                <Txt>{formatCents(Math.round(p.amount * 100))}</Txt>
              </Row>
            </View>
          ))}
        </Section>
      ) : null}
    </View>
  );
}

export default function SubscriptionScreen() {
  const { blocked } = useLocalSearchParams();
  return (
    <Screen edges={[]}>
      <SubscriptionContent blockedMessage={blocked ? String(blocked) : null} />
    </Screen>
  );
}
