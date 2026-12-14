import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useLocalSearchParams } from 'expo-router';
import { Badge, Button, Card, Chips, Input, Loading, Notice, Screen, Txt } from '../../components/ui';
import { trainerService } from '../../services/trainerService';
import { platformPlanService } from '../../services/platformPlanService';
import { paymentService } from '../../services/paymentService';
import { apiErrorMessage } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { money } from '../../utils/options';
import { showAlert } from '../../utils/alert';
import { canPurchasePlatformPlan, SITE_ONLY_MESSAGE } from '../../utils/billing';

const cycles = [
  { value: 1, label: 'Mensal', api: 'Monthly', months: 1, name: 'mês' },
  { value: 2, label: 'Trimestral -10%', api: 'Quarterly', months: 3, name: 'trimestre' },
  { value: 3, label: 'Semestral -15%', api: 'Semiannual', months: 6, name: 'semestre' },
  { value: 4, label: 'Anual -20%', api: 'Yearly', months: 12, name: 'ano' },
];
const statusLabel = { Active: 'Ativa', Pending: 'Pendente', Expired: 'Expirada', Canceled: 'Cancelada' };
const cycleLabel = { Monthly: 'Mensal', Quarterly: 'Trimestral', Semiannual: 'Semestral', Yearly: 'Anual' };

/** Também é a tela mostrada quando a API responde ACTIVE_SUBSCRIPTION_REQUIRED. */
function SubscriptionContent({ blockedMessage }) {
  const { refreshMe } = useAuth();
  const [sub, setSub] = useState(null);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cycle, setCycle] = useState(1);
  const [coupon, setCoupon] = useState('');
  const [busyPlan, setBusyPlan] = useState(null);

  const load = useCallback(async () => {
    const [s, p] = await Promise.allSettled([trainerService.getSubscription(), platformPlanService.getAll()]);
    if (s.status === 'fulfilled') setSub(s.value.data.data);
    if (p.status === 'fulfilled') setPlans(p.value.data.data || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const choose = async (plan) => {
    setBusyPlan(plan.id);
    try {
      const res = await paymentService.createCheckout({ platformPlanId: plan.id, billingCycle: cycle, couponCode: coupon.trim() || null });
      const url = res.data?.data?.checkoutUrl;
      if (!url) throw new Error('Checkout sem URL.');
      await WebBrowser.openBrowserAsync(url);
      // Ao voltar do navegador, recarrega o status.
      await load();
      await refreshMe?.();
    } catch (err) {
      showAlert('Assinatura', apiErrorMessage(err, err.message || 'Erro ao gerar checkout.'));
    } finally {
      setBusyPlan(null);
    }
  };

  if (loading) return <Loading full={false} />;
  const c = cycles.find((x) => x.value === cycle);

  return (
    <View style={{ gap: 14 }}>
      {blockedMessage ? <Notice>{blockedMessage}</Notice> : null}
      {sub ? (
        <Card style={{ gap: 4 }}>
          <Txt variant="small">Plano atual</Txt>
          <Txt variant="strong" style={{ fontSize: 18 }}>{sub.planName}</Txt>
          <Txt variant="muted">Status: {statusLabel[sub.status] || sub.status}</Txt>
          {sub.billingCycle ? <Txt variant="muted">Ciclo: {cycleLabel[sub.billingCycle] || sub.billingCycle}</Txt> : null}
        </Card>
      ) : <Notice variant="info">{canPurchasePlatformPlan ? 'Nenhuma assinatura encontrada. Escolha um plano abaixo.' : 'Nenhuma assinatura encontrada.'}</Notice>}

      {!canPurchasePlatformPlan ? <Notice variant="info">{SITE_ONLY_MESSAGE}</Notice> : null}
      {canPurchasePlatformPlan ? (
      <>
      <Txt variant="strong">{sub ? 'Trocar de plano' : 'Escolher plano'}</Txt>
      <Chips options={cycles} value={cycle} onChange={setCycle} />
      <Input placeholder="Cupom de desconto (opcional)" autoCapitalize="characters" value={coupon} onChangeText={setCoupon} />

      {plans.filter((p) => p.active && p.isPublic).map((p) => {
        const cyclePrice = p.prices?.find((x) => x.billingCycle === c.api)?.price;
        const price = cyclePrice ?? p.monthlyPrice;
        return (
          <Card key={p.id} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Txt variant="strong" style={{ fontSize: 16 }}>{p.name}</Txt>
              {p.isComingSoon ? <Badge variant="warning">Em breve</Badge> : null}
            </View>
            <Txt variant="muted">
              {p.code === 'BASIC' ? 'Para organizar alunos e treinos' : p.code === 'PRO' ? 'Para automatizar atendimento e retenção' : 'Para captar alunos e crescer o negócio'}
            </Txt>
            <Txt variant="strong">{money(price)}/{c.name}</Txt>
            {cycle !== 1 && cyclePrice ? <Txt variant="small">equivale a {money(cyclePrice / c.months)}/mês</Txt> : null}
            <Txt variant="small">{p.hasUnlimitedStudents ? 'Alunos ilimitados' : `Até ${p.maxActiveStudents} alunos ativos`}</Txt>
            <Button
              title={p.isAvailableForPurchase ? `Assinar ${p.name}` : 'Em breve'}
              disabled={!p.isAvailableForPurchase}
              loading={busyPlan === p.id}
              onPress={() => choose(p)}
            />
          </Card>
        );
      })}
      <Txt variant="small">O pagamento é concluído em uma página segura do provedor de pagamento.</Txt>
      </>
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
