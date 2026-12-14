import { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { Inbox, UserPlus } from 'lucide-react-native';
import { Button, Card, Chips, EmptyState, Loading, Row, Screen, Txt } from '../../components/ui';
import { trainerService } from '../../services/trainerService';
import { apiErrorMessage } from '../../services/api';
import { confirmAction } from '../../utils/confirm';
import { formatDate } from '../../utils/format';
import { showAlert } from '../../utils/alert';

const statusOptions = [
  { value: 'New', label: 'Novo' },
  { value: 'Contacted', label: 'Contatado' },
  { value: 'Archived', label: 'Arquivado' },
  { value: 'Converted', label: 'Convertido' },
];
const statusOrder = statusOptions.map((s) => s.value);

export default function LeadsScreen() {
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const r = await trainerService.getLeads();
      setLeads(r.data.data || []);
    } catch (err) {
      showAlert('Leads', apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const updateStatus = async (lead, status) => {
    setBusyId(lead.id);
    try {
      await trainerService.updateLeadStatus(lead.id, statusOrder.indexOf(status) + 1);
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, status } : l)));
    } catch (err) {
      showAlert('Leads', apiErrorMessage(err, 'Falha ao atualizar status.'));
    } finally {
      setBusyId(null);
    }
  };

  const convert = (lead) => confirmAction('Converter em aluno', `Criar um aluno a partir de "${lead.name}"?`, async () => {
    setBusyId(lead.id);
    try {
      await trainerService.convertLeadToStudent(lead.id);
      showAlert('Leads', 'Lead convertido em aluno.');
      await load();
    } catch (err) {
      showAlert('Leads', apiErrorMessage(err, 'Falha ao converter lead.'));
    } finally {
      setBusyId(null);
    }
  }, 'Converter');

  if (loading) return <Loading />;

  return (
    <Screen edges={[]} onRefresh={load}>
      <Txt variant="muted">Contatos recebidos pela sua página e pelo Explorar.</Txt>
      {leads.length === 0 ? (
        <EmptyState icon={Inbox} title="Sem leads por enquanto" description="Quando alguém demonstrar interesse, aparecerá aqui." />
      ) : leads.map((lead) => (
        <Card key={lead.id} style={{ gap: 8 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt variant="strong">{lead.name}</Txt>
            <Txt variant="small">{formatDate(lead.createdAt)}</Txt>
          </Row>
          <Txt variant="link" onPress={() => Linking.openURL(`mailto:${lead.email}`)}>{lead.email}</Txt>
          {lead.phone ? <Txt variant="link" onPress={() => Linking.openURL(`tel:${lead.phone}`)}>{lead.phone}</Txt> : null}
          {lead.goal ? <Txt variant="muted">Objetivo: {lead.goal}</Txt> : null}
          <Chips options={statusOptions} value={lead.status} onChange={(s) => busyId !== lead.id && updateStatus(lead, s)} />
          {lead.status !== 'Converted' ? (
            <Button size="sm" icon={UserPlus} title="Converter em aluno" loading={busyId === lead.id} onPress={() => convert(lead)} />
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
