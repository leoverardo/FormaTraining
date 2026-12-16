import { useEffect, useState } from 'react';
import { trainerService } from '../../services/trainerService';
import { paymentService } from '../../services/paymentService';
import { billingService, cycleLabels, cycleValues, featureLabels, formatCents, formatDate } from '../../services/billingService';
import { useToast } from '../../components/ui/Toast';
import { Button } from '../../components/ui/Button';
import { LoadingState } from '../../components/ui/LoadingState';
import { Modal } from '../../components/ui/Modal';

const statusLabels = {
  Active: 'Ativa',
  PastDue: 'Pagamento pendente',
  Pending: 'Aguardando pagamento',
  Expired: 'Expirada',
  Canceled: 'Cancelada',
  Abandoned: 'Checkout expirado',
};

const findOption = (plan, cycle) => plan?.options?.find(o => o.billingCycleName === cycle) || null;

export function SubscriptionPage() {
  const { toast } = useToast();
  const [sub, setSub] = useState(null);
  const [plans, setPlans] = useState([]);
  const [couponsEnabled, setCouponsEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);
  const [billingCycle, setBillingCycle] = useState('Monthly');
  const [couponCode, setCouponCode] = useState('');
  const [premiumBlockMessage, setPremiumBlockMessage] = useState('');

  const load = () => {
    setLoading(true);
    Promise.allSettled([trainerService.getSubscription(), billingService.getPublicPlans(), billingService.getBillingConfig()])
      .then(([s, p, c]) => {
        setSub(s.status === 'fulfilled' ? s.value.data.data : null);
        if (p.status === 'fulfilled') setPlans(p.value.data.data || []);
        if (c.status === 'fulfilled') setCouponsEnabled(!!c.value.data.data?.couponsEnabled);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const message = sessionStorage.getItem('premiumBlockMessage');
    if (!message) return;
    setPremiumBlockMessage(message);
    sessionStorage.removeItem('premiumBlockMessage');
  }, []);

  const run = async (key, action, successMessage) => {
    if (busy) return;
    setBusy(key);
    try {
      const res = await action();
      if (successMessage) toast(res?.data?.message || successMessage);
      return res;
    } catch (err) {
      toast(err.response?.data?.message || 'Não foi possível concluir. Tente novamente.', 'error');
      return null;
    } finally {
      setBusy(null);
    }
  };

  const redirectToCheckout = (res) => {
    const url = res?.data?.data?.checkoutUrl;
    if (!url) {
      toast('Checkout indisponível no momento.', 'error');
      return;
    }
    toast('Redirecionando para o pagamento...');
    window.location.assign(url);
  };

  const handleChoosePlan = async (plan) => {
    const res = await run(`plan:${plan.id}`, () => paymentService.createCheckout({
      platformPlanId: plan.id,
      billingCycle: cycleValues[billingCycle],
      couponCode: couponsEnabled ? couponCode || null : null,
    }));
    if (res) redirectToCheckout(res);
  };

  const handleCancel = async () => {
    const res = await run('cancel', () => billingService.cancelSubscription(), 'Cancelamento agendado.');
    if (res) { setCancelOpen(false); load(); }
  };

  const handleUndoCancel = async () => {
    const res = await run('undo', () => billingService.undoCancel());
    if (res) { setUndoOpen(false); redirectToCheckout(res); }
  };

  const handleSchedule = async (plan) => {
    const res = await run(`change:${plan.id}`, () => billingService.schedulePlanChange(plan.id), 'Troca de plano agendada.');
    if (res) load();
  };

  const handleKeepPlan = async () => {
    const res = await run('keep', () => billingService.cancelPlanChange(), 'Troca de plano cancelada.');
    if (res) load();
  };

  if (loading) return <LoadingState />;

  const effective = sub?.effectiveStatus || sub?.status;
  const hasAccess = !!sub?.hasAccess;
  const canChangePlan = hasAccess && !sub.cancelAtPeriodEnd && !!sub.abacatePaySubscriptionId;
  const changeTargets = canChangePlan
    ? plans.filter(p => p.code !== sub.planCode && findOption(p, sub.billingCycle))
    : [];

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="font-semibold text-gray-900 uc-heading">Minha Assinatura</h1>
        {premiumBlockMessage ? (
          <p className="mt-3 rounded-xl border border-[var(--status-warning-bg)] bg-[var(--status-warning-bg)] px-3 py-2 text-sm text-[var(--status-warning-text)]">
            {premiumBlockMessage}
          </p>
        ) : null}
      </div>

      {!sub ? (
        <div className="ds-card p-8 text-center p-[var(--card-padding)]">
          <p className="font-semibold text-gray-700 mb-2">Nenhuma assinatura encontrada</p>
          <Button onClick={() => setChooserOpen(true)}>Escolher plano</Button>
        </div>
      ) : (
        <div className="ds-card space-y-3 p-[var(--card-padding)]">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h2 className="text-lg font-semibold text-gray-900">{sub.planName}</h2>
            <span className="text-xs font-semibold rounded-full px-2 py-0.5 bg-[var(--surface-subtle)] text-gray-700">{statusLabels[effective] || effective}</span>
          </div>
          <p className="text-sm text-gray-500">Ciclo: {cycleLabels[sub.billingCycle] || sub.billingCycle}{sub.contractedPriceInCents ? ` · ${formatCents(sub.contractedPriceInCents)}` : ''}</p>
          <p className="text-sm text-gray-500">{sub.hasUnlimitedStudents ? 'Alunos ilimitados' : `Até ${sub.maxActiveStudents} alunos ativos`}</p>
          {hasAccess && !sub.cancelAtPeriodEnd && effective === 'Active' && <p className="text-sm text-gray-500">Próxima renovação: {formatDate(sub.endDate)}</p>}

          {effective === 'PastDue' && (
            <p className="rounded-xl bg-[var(--status-warning-bg)] px-3 py-2 text-sm text-[var(--status-warning-text)]">
              Pagamento pendente — regularize até {formatDate(sub.graceEndsAt)}. Seu acesso continua normal até lá.
            </p>
          )}

          {sub.cancelAtPeriodEnd && hasAccess && (
            <div className="rounded-xl bg-[var(--surface-subtle)] px-3 py-2 text-sm text-gray-700 space-y-2">
              <p>Cancelamento agendado. Seu acesso continua até {formatDate(sub.endDate)}.</p>
              {sub.canUndoCancel && <Button size="sm" variant="secondary" onClick={() => setUndoOpen(true)}>Desfazer cancelamento</Button>}
            </div>
          )}

          {sub.scheduledPlanName && (
            <div className="rounded-xl bg-[var(--primary-soft)] px-3 py-2 text-sm text-gray-700 space-y-2">
              <p>Seu plano muda para {sub.scheduledPlanName} em {formatDate(sub.scheduledChangeDate)}.</p>
              <Button size="sm" variant="secondary" loading={busy === 'keep'} disabled={!!busy} onClick={handleKeepPlan}>Manter plano atual</Button>
            </div>
          )}

          {sub.pendingCheckoutUrl && !hasAccess && (
            <Button size="sm" onClick={() => window.location.assign(sub.pendingCheckoutUrl)}>Continuar pagamento</Button>
          )}

          {sub.features?.length > 0 && (
            <ul className="text-xs text-gray-500 grid grid-cols-1 sm:grid-cols-2 gap-1 pt-2">
              {sub.features.filter(f => featureLabels[f]).map(f => <li key={f}>✓ {featureLabels[f]}</li>)}
            </ul>
          )}

          <div className="flex flex-wrap gap-2 pt-2">
            {!hasAccess && <Button size="sm" onClick={() => setChooserOpen(true)}>Assinar</Button>}
            {hasAccess && !sub.cancelAtPeriodEnd && <Button size="sm" variant="secondary" onClick={() => setCancelOpen(true)}>Cancelar assinatura</Button>}
          </div>
        </div>
      )}

      {changeTargets.length > 0 && !sub.scheduledPlanName && (
        <div className="ds-card space-y-3 p-[var(--card-padding)]">
          <h2 className="text-base font-semibold text-gray-900">Trocar de plano</h2>
          <p className="text-xs text-gray-500">A troca vale a partir da próxima renovação ({formatDate(sub.endDate)}), no mesmo ciclo. Não há cobrança proporcional.</p>
          {changeTargets.map(p => {
            const option = findOption(p, sub.billingCycle);
            return (
              <div key={p.id} className={`flex items-center justify-between gap-3 rounded-2xl border p-4 ${p.isRecommended ? 'border-[var(--primary)]' : 'border-gray-200'}`}>
                <div>
                  <p className="font-semibold text-gray-900">{p.name} {p.isRecommended && <span className="text-[10px] font-semibold text-[var(--link)] bg-[var(--primary-soft)] px-2 py-0.5 rounded-full">Recomendado</span>}</p>
                  <p className="text-xs text-gray-500">{formatCents(option.finalAmountInCents)}/{(cycleLabels[sub.billingCycle] || '').toLowerCase()} · {p.hasUnlimitedStudents ? 'alunos ilimitados' : `até ${p.maxActiveStudents} alunos`}</p>
                </div>
                <Button size="sm" variant="secondary" loading={busy === `change:${p.id}`} disabled={!!busy} onClick={() => handleSchedule(p)}>Mudar na renovação</Button>
              </div>
            );
          })}
        </div>
      )}

      {sub?.payments?.length > 0 && (
        <div className="ds-card p-[var(--card-padding)]">
          <h2 className="text-base font-semibold text-gray-900 mb-3">Pagamentos</h2>
          <ul className="divide-y divide-[var(--border)] text-sm">
            {sub.payments.map(p => (
              <li key={p.id} className="flex justify-between py-2 text-gray-600">
                <span>{formatDate(p.paidAt || p.createdAt)}</span>
                <span>{p.status === 'Approved' ? 'Pago' : p.status === 'Rejected' ? 'Recusado' : p.status}</span>
                <span>{formatCents(Math.round(p.amount * 100))}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Modal open={chooserOpen} onClose={() => !busy && setChooserOpen(false)} title="Escolher plano" size="lg">
        <div className="mb-4 flex flex-wrap gap-2">
          {Object.keys(cycleLabels).map(c => (
            <button key={c} type="button" onClick={() => setBillingCycle(c)} className={`px-3 py-1 text-xs rounded-lg border ${billingCycle === c ? 'bg-[var(--primary-strong)] text-white border-[var(--primary)]' : 'border-gray-300 text-gray-600'}`}>{cycleLabels[c]}</button>
          ))}
        </div>
        {couponsEnabled && (
          <div className="mb-4">
            <input value={couponCode} onChange={(e) => setCouponCode(e.target.value)} placeholder="Cupom de desconto (opcional)" className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm" />
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {plans.length === 0 && <p className="text-sm text-gray-500">Nenhum plano disponível no momento.</p>}
          {plans.map(p => {
            const option = findOption(p, billingCycle);
            return (
              <div key={p.id} className={`border rounded-2xl p-5 ${p.isRecommended ? 'border-[var(--primary)] bg-[var(--primary-soft)]/40' : 'border-gray-200'}`}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-gray-900">{p.name}</h3>
                  {p.isRecommended ? <span className="text-xs font-semibold text-[var(--link)] bg-[var(--primary-soft)] px-2 py-0.5 rounded-full">Recomendado</span> : null}
                </div>
                <p className="text-sm text-gray-500 mt-1">{p.description}</p>
                {option ? (
                  <>
                    <p className="text-sm text-gray-700 mt-2">{formatCents(option.finalAmountInCents)}/{cycleLabels[billingCycle].toLowerCase()}</p>
                    {billingCycle !== 'Monthly' && <p className="text-xs text-[var(--status-success-text)] mt-1">equivale a {formatCents(option.monthlyEquivalentInCents)}/mês</p>}
                  </>
                ) : <p className="text-sm text-gray-400 mt-2">Indisponível neste ciclo</p>}
                <p className="text-xs text-gray-500 mt-1">{p.hasUnlimitedStudents ? 'Alunos ilimitados' : `Até ${p.maxActiveStudents} alunos ativos`}</p>
                <Button className="w-full mt-4" size="sm" disabled={!option || !!busy} loading={busy === `plan:${p.id}`} onClick={() => handleChoosePlan(p)}>
                  Assinar {p.name}
                </Button>
              </div>
            );
          })}
        </div>
      </Modal>

      <Modal open={cancelOpen} onClose={() => !busy && setCancelOpen(false)} title="Cancelar assinatura" size="sm">
        <p className="text-sm text-gray-600 mb-6">
          A renovação automática será encerrada. Você mantém o acesso até {formatDate(sub?.endDate)}; depois disso o painel e a área dos seus alunos ficam bloqueados. Seus dados são preservados.
        </p>
        <div className="flex gap-3 justify-end">
          <Button variant="secondary" disabled={!!busy} onClick={() => setCancelOpen(false)}>Voltar</Button>
          <Button variant="danger" loading={busy === 'cancel'} disabled={!!busy} onClick={handleCancel}>Cancelar renovação</Button>
        </div>
      </Modal>

      <Modal open={undoOpen} onClose={() => !busy && setUndoOpen(false)} title="Desfazer cancelamento" size="sm">
        <p className="text-sm text-gray-600 mb-6">
          A renovação já foi encerrada na operadora, então uma nova assinatura é criada: você paga agora o valor atual do ciclo do seu plano e o novo período começa depois de {formatDate(sub?.endDate)}, somando o tempo que você ainda tem.
        </p>
        <div className="flex gap-3 justify-end">
          <Button variant="secondary" disabled={!!busy} onClick={() => setUndoOpen(false)}>Voltar</Button>
          <Button loading={busy === 'undo'} disabled={!!busy} onClick={handleUndoCancel}>Ir para o pagamento</Button>
        </div>
      </Modal>
    </div>
  );
}
