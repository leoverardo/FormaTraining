import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Pencil, Plus, ShoppingBag } from 'lucide-react-native';
import { Badge, Button, Card, Chips, EmptyState, Input, Loading, Row, Screen, Stat, Txt } from '../../components/ui';
import { FormSheet, SelectField, SwitchField } from '../../components/forms';
import { serviceSalesService } from '../../services/serviceSalesService';
import { apiErrorMessage } from '../../services/api';
import { formatDate } from '../../utils/format';
import { money } from '../../utils/options';
import { showAlert } from '../../utils/alert';

const initialForm = { title: '', description: '', price: '', billingType: 'OneTime', durationDays: '', isActive: true, isPublic: true, displayOrder: '0' };
const billingOptions = [{ value: 'OneTime', label: 'Pagamento único' }, { value: 'MonthlyRecurring', label: 'Mensal recorrente' }];
const orderStatus = {
  Approved: { label: 'Aprovado', badge: 'success' }, PendingPayment: { label: 'Aguardando pagamento', badge: 'warning' },
  Rejected: { label: 'Rejeitado', badge: 'danger' }, Expired: { label: 'Expirado', badge: 'gray' },
  Cancelled: { label: 'Cancelado', badge: 'gray' },
};

export default function SalesScreen() {
  const [loading, setLoading] = useState(true);
  const [offers, setOffers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [summary, setSummary] = useState(null);
  const [tab, setTab] = useState('offers');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const [o, or, s] = await Promise.all([
        serviceSalesService.getOffers(), serviceSalesService.getOrders(), serviceSalesService.getOrdersSummary(),
      ]);
      setOffers(o.data.data || []);
      setOrders(or.data.data || []);
      setSummary(s.data.data || null);
    } catch (err) {
      showAlert('Comercial', apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => { setForm(initialForm); setEditing('new'); };
  const openEdit = (item) => {
    setForm({
      title: item.title || '', description: item.description || '', price: String(item.price ?? ''),
      billingType: item.billingType || 'OneTime', durationDays: item.durationDays ? String(item.durationDays) : '',
      isActive: item.isActive, isPublic: item.isPublic, displayOrder: String(item.displayOrder ?? 0),
    });
    setEditing(item);
  };

  const save = async () => {
    const price = Number(String(form.price).replace(',', '.'));
    if (!form.title.trim() || !(price > 0)) { showAlert('Oferta', 'Informe título e preço válido.'); return; }
    setSaving(true);
    try {
      const payload = { ...form, price, durationDays: form.durationDays ? Number(form.durationDays) : null, displayOrder: Number(form.displayOrder || 0) };
      if (editing === 'new') await serviceSalesService.createOffer(payload);
      else await serviceSalesService.updateOffer(editing.id, payload);
      setEditing(null);
      await load();
    } catch (err) {
      showAlert('Oferta', apiErrorMessage(err, 'Erro ao salvar oferta.'));
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (item) => {
    setBusyId(item.id);
    try { await serviceSalesService.updateOfferStatus(item.id, !item.isActive); await load(); } catch (err) { showAlert('Oferta', apiErrorMessage(err)); } finally { setBusyId(null); }
  };

  const set = (field) => (v) => setForm((p) => ({ ...p, [field]: v }));

  if (loading) return <Loading />;

  return (
    <Screen edges={[]} onRefresh={load}>
      {summary ? (
        <Row>
          <Stat label="Pedidos" value={summary.totalOrders ?? 0} />
          <Stat label="Aprovados" value={summary.approvedOrders ?? 0} />
          <Stat label="Pendentes" value={summary.pendingOrders ?? 0} />
          <Stat label="Rejeitados" value={summary.rejectedOrders ?? 0} />
          <Stat label="Volume" value={money(summary.approvedVolume || 0)} />
        </Row>
      ) : null}
      <Chips options={[{ value: 'offers', label: 'Serviços' }, { value: 'orders', label: 'Vendas' }]} value={tab} onChange={setTab} />

      {tab === 'offers' ? (
        <>
          <Button icon={Plus} title="Nova oferta" onPress={openCreate} />
          {offers.length === 0 ? <EmptyState icon={ShoppingBag} title="Nenhuma oferta cadastrada" description="Crie o primeiro serviço para começar a vender." /> : offers.map((item) => (
            <Card key={item.id} style={{ gap: 6 }}>
              <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                <Txt variant="strong" style={{ flex: 1 }}>{item.title}</Txt>
                <Txt variant="strong">{money(item.price)}</Txt>
              </Row>
              <Txt variant="muted">{item.description || 'Sem descrição'}</Txt>
              <Row>
                <Badge variant={item.isActive ? 'success' : 'gray'}>{item.isActive ? 'Ativa' : 'Inativa'}</Badge>
                <Badge variant={item.isPublic ? 'info' : 'gray'}>{item.isPublic ? 'Pública' : 'Privada'}</Badge>
                {item.durationDays ? <Badge>{item.durationDays} dias</Badge> : null}
              </Row>
              <Row style={{ flexWrap: 'nowrap' }}>
                <Button size="sm" variant="secondary" icon={Pencil} title="Editar" style={{ flex: 1 }} onPress={() => openEdit(item)} />
                <Button size="sm" variant="outline" title={item.isActive ? 'Inativar' : 'Ativar'} style={{ flex: 1 }} loading={busyId === item.id} onPress={() => toggle(item)} />
              </Row>
            </Card>
          ))}
        </>
      ) : orders.length === 0 ? <EmptyState icon={ShoppingBag} title="Nenhuma venda registrada" description="As contratações aparecerão aqui." /> : orders.map((item) => {
        const st = orderStatus[item.status] || { label: item.status, badge: 'gray' };
        return (
          <Card key={item.id} style={{ gap: 4 }}>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
              <Txt variant="strong" style={{ flex: 1 }}>{item.serviceTitle}</Txt>
              <Badge variant={st.badge}>{st.label}</Badge>
            </Row>
            <Txt variant="muted">{item.buyerName} · {item.buyerEmail}</Txt>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt variant="strong">{money(item.amount)}</Txt>
              {item.createdAt ? <Txt variant="small">{formatDate(item.createdAt)}</Txt> : null}
            </Row>
          </Card>
        );
      })}

      <FormSheet visible={!!editing} title={editing === 'new' ? 'Nova oferta' : 'Editar oferta'} onClose={() => setEditing(null)} onSubmit={save} saving={saving} submitLabel="Salvar oferta">
        <Input label="Título" value={form.title} onChangeText={set('title')} />
        <Input label="Descrição" multiline value={form.description} onChangeText={set('description')} />
        <Row style={{ flexWrap: 'nowrap' }}>
          <View style={{ flex: 1 }}><Input label="Preço (R$)" keyboardType="decimal-pad" value={form.price} onChangeText={set('price')} /></View>
          <View style={{ flex: 1 }}><Input label="Ordem" keyboardType="number-pad" value={form.displayOrder} onChangeText={set('displayOrder')} /></View>
        </Row>
        <SelectField label="Cobrança" options={billingOptions} value={form.billingType} onChange={set('billingType')} />
        <Input label="Duração (dias, opcional)" keyboardType="number-pad" value={form.durationDays} onChangeText={set('durationDays')} />
        <SwitchField label="Ativa" value={form.isActive} onChange={set('isActive')} />
        <SwitchField label="Pública" hint="Aparece na sua página pública" value={form.isPublic} onChange={set('isPublic')} />
      </FormSheet>
    </Screen>
  );
}
