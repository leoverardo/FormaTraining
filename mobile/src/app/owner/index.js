import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { ShieldAlert } from 'lucide-react-native';
import { Badge, Button, Card, Chips, EmptyState, Loading, ProgressBar, Row, Screen, Section, Stat, Title, Txt } from '../../components/ui';
import { ownerService } from '../../services/ownerService';
import { apiErrorMessage } from '../../services/api';
import { formatDate } from '../../utils/format';
import { money } from '../../utils/options';

const periods = [{ value: 7, label: '7 dias' }, { value: 30, label: '30 dias' }, { value: 90, label: '90 dias' }];
const pct = (v) => `${Number(v || 0).toFixed(1)}%`;
const num = (v) => Number(v || 0).toLocaleString('pt-BR');
const sevVariant = { High: 'danger', Medium: 'warning', Low: 'gray' };
const statusVariant = { Active: 'success', Approved: 'success', Pending: 'warning', Expired: 'danger', Rejected: 'danger', Canceled: 'gray' };
const cycleLabel = { Monthly: 'Mensal', Quarterly: 'Trimestral', Semiannual: 'Semestral', Yearly: 'Anual' };

function Bar({ label, value, max, right, extra }) {
  return (
    <View style={{ gap: 4 }}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <Txt style={{ flex: 1 }} numberOfLines={1}>{label}</Txt>
        <Txt variant="strong">{right ?? num(value)}</Txt>
      </Row>
      {extra ? <Txt variant="small">{extra}</Txt> : null}
      <ProgressBar value={value || 0} max={max || 1} />
    </View>
  );
}

export default function OwnerDashboard() {
  const [range, setRange] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await ownerService.getDashboard(range);
      setData(r.data.data);
      setError('');
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao carregar o painel.'));
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => { setLoading(true); load(); }, [load]);

  if (loading) return <Loading />;
  if (!data) {
    return (
      <Screen>
        <EmptyState icon={ShieldAlert} title="Erro ao carregar o painel" description={error} action={<Button title="Tentar novamente" onPress={load} />} />
      </Screen>
    );
  }

  const summary = data.summary || {};
  const revenue = data.revenue || {};
  const subs = data.subscriptions || {};
  const onboarding = data.onboarding || {};
  const students = data.studentMetrics || {};
  const leads = data.leadFunnel || {};
  const sales = data.serviceSales || {};
  const alerts = data.attentionItems || [];
  const periodLabel = periods.find((p) => p.value === range)?.label;
  const highAlerts = alerts.filter((a) => a.severity === 'High').length;

  return (
    <Screen onRefresh={load}>
      <Title subtitle="Visão executiva de negócio, operação e crescimento." right={highAlerts ? <Badge variant="danger">{`${highAlerts} alerta${highAlerts > 1 ? 's' : ''}`}</Badge> : null}>
        Painel Owner
      </Title>
      <Chips options={periods} value={range} onChange={setRange} />

      <Row>
        <Stat label="MRR estimado" value={money(revenue.monthlyRecurringRevenue)} />
        <Stat label={`Receita (${periodLabel})`} value={money(revenue.revenueInPeriod)} hint={`Mês: ${pct(revenue.growthPercentageComparedToLastMonth)}`} />
        <Stat label="Trainers pagantes" value={num(summary.activeTrainers)} hint={`${num(summary.totalTrainers)} cadastrados · ${num(data.newTrainersInPeriod)} novos`} />
        <Stat label="Alunos ativos" value={num(summary.activeStudents)} hint={`${num(summary.totalStudents)} total`} />
      </Row>

      {alerts.length ? (
        <Section title="Alertas operacionais">
          {alerts.map((a, i) => (
            <Card key={`${a.type}-${i}`} style={{ gap: 4 }}>
              <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                <Txt variant="strong" style={{ flex: 1 }}>{a.title}</Txt>
                <Badge variant={sevVariant[a.severity] || 'gray'}>{a.severity}</Badge>
              </Row>
              <Txt variant="muted">{a.description}</Txt>
              <Txt variant="small">{a.type} · {formatDate(a.createdAt)}</Txt>
            </Card>
          ))}
        </Section>
      ) : null}

      <Section title="Receita e assinaturas SaaS">
        <Row>
          <Stat label="Assinaturas ativas" value={num(subs.active)} hint={`${num(subs.expiringIn7Days)} vencem em 7 dias`} />
          <Stat label={`Novas (${periodLabel})`} value={num(subs.newInPeriod)} />
          <Stat label="Inadimplência" value={money(revenue.overdueAmount)} />
          <Stat label="Ticket médio/personal" value={money(revenue.averageRevenuePerTrainer)} />
        </Row>
        <Bar label="Ativas" value={subs.active} max={summary.totalSubscriptions} />
        <Bar label="Pendentes" value={subs.pending} max={summary.totalSubscriptions} />
        <Bar label="Vencidas" value={subs.expired} max={summary.totalSubscriptions} />
        <Bar label="Canceladas" value={subs.canceled} max={summary.totalSubscriptions} />
      </Section>

      {data.planDistribution?.length ? (
        <Section title="Receita por plano (MRR)">
          {data.planDistribution.map((p) => (
            <Bar key={p.planId} label={p.planName} value={p.revenue} max={revenue.monthlyRecurringRevenue} right={money(p.revenue)} extra={`${p.activeSubscriptions} assin. · ${pct(p.percentage)} do MRR`} />
          ))}
        </Section>
      ) : null}

      {data.billingCycleDistribution?.length ? (
        <Section title="Distribuição por ciclo">
          {data.billingCycleDistribution.map((c) => (
            <Bar key={c.billingCycle} label={cycleLabel[c.billingCycle] || c.billingCycle} value={c.count} max={subs.active} right={`${c.count} · ${money(c.revenue)}/mês`} extra={`${pct(c.percentage)} do MRR`} />
          ))}
        </Section>
      ) : null}

      <Section title="Próximos vencimentos (30 dias)">
        {!data.upcomingExpirations?.length ? <Txt variant="muted">Nenhum vencimento próximo.</Txt> : data.upcomingExpirations.map((s) => (
          <Row key={s.subscriptionId} style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}>
              <Txt variant="strong" numberOfLines={1}>{s.brandName}</Txt>
              <Txt variant="small">{s.planName} · {money(s.amount)}</Txt>
            </View>
            <Txt variant="small">{formatDate(s.endDate)} ({s.daysRemaining}d)</Txt>
          </Row>
        ))}
      </Section>

      <Section title="Pagamentos recentes">
        {!data.recentPayments?.length ? <Txt variant="muted">Nenhum pagamento no período.</Txt> : data.recentPayments.map((p) => (
          <Row key={p.paymentId} style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}>
              <Txt variant="strong" numberOfLines={1}>{p.brandName}</Txt>
              <Txt variant="small">{p.planName} · {formatDate(p.paidAt || p.createdAt)}</Txt>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <Txt variant="strong">{money(p.amount)}</Txt>
              <Badge variant={statusVariant[p.status] || 'gray'}>{p.status}</Badge>
            </View>
          </Row>
        ))}
      </Section>

      <Section title="Aquisição de trainers">
        <Row>
          <Stat label={`Onboardings (${periodLabel})`} value={num(onboarding.inPeriod)} hint={`${num(onboarding.totalAllTime)} no total`} />
          <Stat label="Concluídos" value={num(onboarding.completed)} />
          <Stat label="Taxa de conclusão" value={pct(onboarding.completionRate)} />
        </Row>
        {[
          ['Iniciado', (onboarding.totalAllTime || 0) - (onboarding.canceled || 0)],
          ['Aguardando pagamento', onboarding.waitingPayment],
          ['Pagamento aprovado', onboarding.paymentApproved],
          ['Conta criada', onboarding.accountCreated],
          ['Concluído', onboarding.completed],
        ].map(([label, v]) => <Bar key={label} label={label} value={v} max={onboarding.totalAllTime} />)}
        {data.recentTrainers?.length ? <Txt variant="strong" style={{ marginTop: 8 }}>Trainers recentes</Txt> : null}
        {data.recentTrainers?.slice(0, 8).map((tr) => (
          <Row key={tr.trainerId} style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}>
              <Txt numberOfLines={1}>{tr.brandName || tr.name}</Txt>
              <Txt variant="small" numberOfLines={1}>{tr.email} · {tr.currentPlan || 'sem plano'}</Txt>
            </View>
            <Badge variant={statusVariant[tr.subscriptionStatus] || 'gray'}>{tr.subscriptionStatus || 'None'}</Badge>
          </Row>
        ))}
      </Section>

      <Section title="Alunos e uso">
        <Row>
          <Stat label="Total de alunos" value={num(students.totalStudents)} hint={`${num(students.newStudentsInPeriod)} novos`} />
          <Stat label="Ativos" value={num(students.activeStudents)} hint={`${num(students.inactiveStudents)} inativos`} />
          <Stat label="Média por trainer" value={students.averagePerActiveTrainer ?? '0'} />
          <Stat label="Trainers no limite" value={num(students.trainersAtCapacity)} hint={`${num(students.trainersNearCapacity)} próximos`} />
        </Row>
        {data.topTrainersByStudents?.slice(0, 6).map((tr) => (
          <Bar key={tr.trainerId} label={tr.brandName} value={tr.activeStudents} max={tr.maxStudents || data.topTrainersByStudents[0]?.activeStudents} right={tr.maxStudents ? `${tr.activeStudents}/${tr.maxStudents}` : num(tr.activeStudents)} extra={tr.occupancyRate != null ? `${pct(tr.occupancyRate)} ocupado` : null} />
        ))}
      </Section>

      <Section title="Funil público: Explorar, páginas e leads">
        <Row>
          <Stat label="Páginas públicas" value={num(leads.trainersWithPublicPage)} />
          <Stat label="No Explorar" value={num(leads.trainersInExplore)} />
          <Stat label="Aceitando alunos" value={num(leads.trainersAcceptingStudents)} />
          <Stat label={`Leads (${periodLabel})`} value={num(leads.inPeriod)} hint={`${num(leads.totalAllTime)} total · ${pct(leads.conversionRate)} conv.`} />
        </Row>
        <Bar label="Novos" value={leads.newLeads} max={leads.totalAllTime} />
        <Bar label="Contatados" value={leads.contactedLeads} max={leads.totalAllTime} />
        <Bar label="Convertidos" value={leads.convertedLeads} max={leads.totalAllTime} />
        <Bar label="Arquivados" value={leads.archivedLeads} max={leads.totalAllTime} />
        {data.topTrainersByLeads?.slice(0, 6).map((tr) => (
          <Bar key={tr.trainerId} label={tr.brandName} value={tr.totalLeads} max={data.topTrainersByLeads[0]?.totalLeads} right={`${num(tr.totalLeads)} · ${num(tr.convertedLeads)} conv.`} />
        ))}
      </Section>

      <Section title="Vendas B2C dos trainers">
        <Row>
          <Stat label={`Volume (${periodLabel})`} value={money(sales.volumeApprovedInPeriod)} />
          <Stat label="Pedidos" value={num(sales.ordersInPeriod)} hint={`${num(sales.approvedInPeriod)} aprovados · ${num(sales.pendingInPeriod)} pendentes`} />
          <Stat label="Aprovação" value={pct(sales.approvalRate)} />
          <Stat label="Ticket médio" value={money(sales.averageTicket)} />
        </Row>
        {sales.pendingManualLinking ? <Txt variant="small">{`${num(sales.pendingManualLinking)} pedido(s) aprovados aguardando vínculo manual.`}</Txt> : null}
        {data.topTrainersByB2C?.slice(0, 6).map((tr) => (
          <Bar key={tr.trainerId} label={tr.brandName} value={tr.volumeApproved} max={data.topTrainersByB2C[0]?.volumeApproved} right={money(tr.volumeApproved)} extra={`${num(tr.approvedOrders)} pedidos`} />
        ))}
        {data.topServicesByOrders?.slice(0, 6).map((s) => (
          <Row key={s.offerId} style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}>
              <Txt numberOfLines={1}>{s.title}</Txt>
              <Txt variant="small">{s.trainerBrandName}</Txt>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Txt variant="strong">{money(s.totalVolume)}</Txt>
              <Txt variant="small">{num(s.approvedOrders)} vendas</Txt>
            </View>
          </Row>
        ))}
        <Row>
          <Stat label="Ofertas" value={num(sales.totalOffers)} />
          <Stat label="Públicas ativas" value={num(sales.activePublicOffers)} />
          <Stat label="Trainers vendendo" value={num(sales.trainersWithActiveOffers)} />
        </Row>
      </Section>

      <Button variant="outline" title="Gerenciar planos" onPress={() => router.push('/owner/plans')} />
    </Screen>
  );
}
