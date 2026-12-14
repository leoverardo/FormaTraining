import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Pencil, Plus, Tag, Trash2 } from 'lucide-react-native';
import { Badge, Button, Card, EmptyState, Input, Loading, Row, Screen, Title, Txt } from '../../components/ui';
import { FormSheet, SwitchField } from '../../components/forms';
import { platformPlanService } from '../../services/platformPlanService';
import { apiErrorMessage } from '../../services/api';
import { confirmAction } from '../../utils/confirm';
import { money } from '../../utils/options';
import { showAlert } from '../../utils/alert';

const empty = {
  code: '', name: '', description: '', monthlyPrice: '', maxActiveStudents: '', hasUnlimitedStudents: false,
  active: true, isPublic: true, isComingSoon: false, isAvailableForPurchase: true,
};

export default function PlansScreen() {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await platformPlanService.getAll();
      setPlans(r.data.data || []);
    } catch (err) {
      showAlert('Planos', apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openEdit = (p) => {
    setForm({
      code: p.code || '', name: p.name, description: p.description || '', monthlyPrice: String(p.monthlyPrice ?? ''),
      maxActiveStudents: String(p.maxActiveStudents ?? ''), hasUnlimitedStudents: !!p.hasUnlimitedStudents, active: p.active,
      isPublic: p.isPublic ?? true, isComingSoon: p.isComingSoon ?? false, isAvailableForPurchase: p.isAvailableForPurchase ?? true,
    });
    setEditing(p);
  };

  const save = async () => {
    const price = parseFloat(String(form.monthlyPrice).replace(',', '.'));
    if (!form.name.trim() || Number.isNaN(price)) { showAlert('Plano', 'Informe nome e preço mensal.'); return; }
    if (!form.hasUnlimitedStudents && !parseInt(form.maxActiveStudents, 10)) { showAlert('Plano', 'Informe o limite de alunos.'); return; }
    setSaving(true);
    try {
      const payload = {
        ...form,
        code: (form.code || form.name).toUpperCase(),
        monthlyPrice: price,
        maxActiveStudents: form.hasUnlimitedStudents ? 0 : parseInt(form.maxActiveStudents, 10),
      };
      if (editing === 'new') await platformPlanService.create(payload);
      else await platformPlanService.update(editing.id, payload);
      setEditing(null);
      await load();
    } catch (err) {
      showAlert('Plano', apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = (p) => confirmAction('Excluir plano', `Deseja excluir o plano "${p.name}"?`, async () => {
    try { await platformPlanService.delete(p.id); await load(); } catch (err) { showAlert('Plano', apiErrorMessage(err)); }
  }, 'Excluir');

  const set = (field) => (v) => setForm((p) => ({ ...p, [field]: v }));

  if (loading) return <Loading />;

  return (
    <Screen onRefresh={load}>
      <Title subtitle={`${plans.length} planos cadastrados`} right={<Button size="sm" icon={Plus} title="Novo" onPress={() => { setForm(empty); setEditing('new'); }} />}>
        Planos
      </Title>
      {plans.length === 0 ? <EmptyState icon={Tag} title="Nenhum plano" description="Crie planos para os personal trainers contratarem." /> : plans.map((p) => (
        <Card key={p.id} style={{ gap: 6 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt variant="strong" style={{ fontSize: 17 }}>{p.name}</Txt>
            <Row gap={4}>
              {p.isComingSoon ? <Badge variant="warning">Em breve</Badge> : null}
              <Badge variant={p.active ? 'success' : 'gray'}>{p.active ? 'Ativo' : 'Inativo'}</Badge>
            </Row>
          </Row>
          <Txt style={{ fontSize: 22, fontWeight: '700' }}>{money(p.monthlyPrice)}<Txt variant="small">/mês</Txt></Txt>
          <Txt variant="muted">{p.hasUnlimitedStudents ? 'Alunos ilimitados' : `Até ${p.maxActiveStudents} alunos ativos`}</Txt>
          {p.description ? <Txt variant="small">{p.description}</Txt> : null}
          <Row style={{ flexWrap: 'nowrap' }}>
            <Button size="sm" variant="secondary" icon={Pencil} title="Editar" style={{ flex: 1 }} onPress={() => openEdit(p)} />
            <Button size="sm" variant="danger" icon={Trash2} title="Excluir" style={{ flex: 1 }} onPress={() => remove(p)} />
          </Row>
        </Card>
      ))}

      <FormSheet visible={!!editing} title={editing === 'new' ? 'Novo plano' : 'Editar plano'} onClose={() => setEditing(null)} onSubmit={save} saving={saving}>
        <Input label="Código" autoCapitalize="characters" value={form.code} onChangeText={(v) => set('code')(v.toUpperCase())} />
        <Input label="Nome do plano" value={form.name} onChangeText={set('name')} />
        <Input label="Descrição" value={form.description} onChangeText={set('description')} />
        <Row style={{ flexWrap: 'nowrap' }}>
          <View style={{ flex: 1 }}><Input label="Preço mensal (R$)" keyboardType="decimal-pad" value={form.monthlyPrice} onChangeText={set('monthlyPrice')} /></View>
          <View style={{ flex: 1 }}><Input label="Limite de alunos" keyboardType="number-pad" editable={!form.hasUnlimitedStudents} value={form.hasUnlimitedStudents ? '' : form.maxActiveStudents} onChangeText={set('maxActiveStudents')} /></View>
        </Row>
        <SwitchField label="Alunos ilimitados" value={form.hasUnlimitedStudents} onChange={set('hasUnlimitedStudents')} />
        <SwitchField label="Plano ativo" value={form.active} onChange={set('active')} />
        <SwitchField label="Plano público" value={form.isPublic} onChange={set('isPublic')} />
        <SwitchField label="Em breve" value={form.isComingSoon} onChange={set('isComingSoon')} />
        <SwitchField label="Disponível para contratação" value={form.isAvailableForPurchase} onChange={set('isAvailableForPurchase')} />
      </FormSheet>
    </Screen>
  );
}
