import { useCallback, useMemo, useState } from 'react';
import { Switch, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { ChevronRight, Plus, Users } from 'lucide-react-native';
import {
  Badge, Button, Card, Chips, EmptyState, Input, Loading, Row, Screen, Title, Txt,
} from '../../components/ui';
import { studentService } from '../../services/studentService';
import { apiErrorMessage } from '../../services/api';
import { useTheme } from '../../theme/theme';
import { showAlert } from '../../utils/alert';

const empty = { name: '', email: '', password: '', phone: '', goal: '', notes: '', activeOnCreate: true };

export default function TrainerStudents() {
  const t = useTheme();
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('Active');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await studentService.getAll();
      setStudents(r.data.data || []);
    } catch (err) {
      showAlert('Alunos', apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const visible = useMemo(() => students
    .filter((s) => filter === 'all' || (filter === 'Active' ? s.status === 'Active' : s.status !== 'Active'))
    .filter((s) => !search || `${s.name} ${s.email}`.toLowerCase().includes(search.toLowerCase())), [students, filter, search]);

  const save = async () => {
    if (!form.name || !form.email || !form.password) {
      showAlert('Novo aluno', 'Preencha nome, e-mail e senha inicial.');
      return;
    }
    setSaving(true);
    try {
      await studentService.create({ ...form, email: form.email.trim() });
      setCreating(false);
      setForm(empty);
      await load();
    } catch (err) {
      showAlert('Novo aluno', apiErrorMessage(err, 'Erro ao salvar aluno.'));
    } finally {
      setSaving(false);
    }
  };

  const set = (field) => (value) => setForm((p) => ({ ...p, [field]: value }));

  if (loading) return <Loading />;

  return (
    <Screen onRefresh={load}>
      <Title
        subtitle={`${students.length} alunos cadastrados`}
        right={!creating ? <Button size="sm" icon={Plus} title="Novo" onPress={() => setCreating(true)} /> : null}
      >
        Alunos
      </Title>

      {creating ? (
        <Card style={{ gap: 12 }}>
          <Txt variant="strong">Novo aluno</Txt>
          <Input label="Nome" value={form.name} onChangeText={set('name')} />
          <Input label="E-mail" autoCapitalize="none" keyboardType="email-address" value={form.email} onChangeText={set('email')} />
          <Input label="Senha inicial" secureTextEntry value={form.password} onChangeText={set('password')} />
          <Input label="Telefone" keyboardType="phone-pad" value={form.phone} onChangeText={set('phone')} />
          <Input label="Objetivo" value={form.goal} onChangeText={set('goal')} />
          <Input label="Observações" multiline value={form.notes} onChangeText={set('notes')} />
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt>Cadastrar como ativo</Txt>
            <Switch value={form.activeOnCreate} onValueChange={set('activeOnCreate')} trackColor={{ true: t.primary }} />
          </Row>
          <Row style={{ flexWrap: 'nowrap' }}>
            <Button title="Cancelar" variant="secondary" style={{ flex: 1 }} onPress={() => setCreating(false)} />
            <Button title="Salvar" style={{ flex: 1 }} loading={saving} onPress={save} />
          </Row>
        </Card>
      ) : null}

      <Input placeholder="Buscar por nome ou e-mail" value={search} onChangeText={setSearch} autoCapitalize="none" />
      <Chips
        options={[{ value: 'Active', label: 'Ativos' }, { value: 'Inactive', label: 'Inativos' }, { value: 'all', label: 'Todos' }]}
        value={filter}
        onChange={setFilter}
      />

      {visible.length === 0 ? (
        <EmptyState icon={Users} title="Nenhum aluno aqui" description={students.length ? 'Ajuste o filtro ou a busca.' : 'Adicione seu primeiro aluno para começar.'} />
      ) : visible.map((s) => (
        <Card key={s.id} onPress={() => router.push({ pathname: '/aluno/[id]', params: { id: s.id } })}>
          <Row style={{ flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}>
              <Txt variant="strong">{s.name}</Txt>
              <Txt variant="small">{s.email}</Txt>
              {s.goal ? <Txt variant="small">Objetivo: {s.goal}</Txt> : null}
            </View>
            <Badge variant={s.status === 'Active' ? 'success' : 'gray'}>{s.status === 'Active' ? 'Ativo' : 'Inativo'}</Badge>
            <ChevronRight size={18} color={t.textSecondary} />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
