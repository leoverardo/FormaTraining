import { useCallback, useEffect, useState } from 'react';
import { Share } from 'react-native';
import { Download, FileDown, Trash2 } from 'lucide-react-native';
import { Badge, Button, Card, Loading, Notice, Row, Screen, Section, Txt } from '../components/ui';
import { SwitchField } from '../components/forms';
import { privacyService } from '../services/privacyService';
import api, { apiErrorMessage } from '../services/api';
import { confirmAction } from '../utils/confirm';
import { formatDateTime } from '../utils/format';
import { showAlert } from '../utils/alert';

const requestType = { DataExport: 'Exportação de dados', AccountDeletion: 'Exclusão de conta', Access: 'Acesso', Correction: 'Correção' };
const requestStatus = { Pending: ['Pendente', 'warning'], InProgress: ['Em andamento', 'info'], Completed: ['Concluída', 'success'], Rejected: ['Rejeitada', 'danger'], Cancelled: ['Cancelada', 'gray'] };

export default function PrivacyScreen() {
  const [consents, setConsents] = useState([]);
  const [requests, setRequests] = useState([]);
  const [latestExport, setLatestExport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const [c, r, e] = await Promise.allSettled([privacyService.getConsents(), privacyService.myRequests(), privacyService.latestExport()]);
      if (c.status === 'fulfilled') setConsents(c.value.data?.data || []);
      if (r.status === 'fulfilled') setRequests(r.value.data?.data || []);
      if (e.status === 'fulfilled') setLatestExport(e.value.data?.data || null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const run = async (key, fn, ok) => {
    setBusy(key);
    try { await fn(); if (ok) showAlert('Privacidade', ok); await load(); } catch (err) { showAlert('Privacidade', apiErrorMessage(err)); } finally { setBusy(''); }
  };

  const toggle = (c, v) => {
    setConsents((prev) => prev.map((x) => (x.code === c.code ? { ...x, isGranted: v } : x)));
    run(`c-${c.code}`, () => privacyService.updateConsent(c.code, v));
  };

  const shareExport = () => run('download', async () => {
    // O export é um JSON; no celular compartilhamos o conteúdo (salvar em Arquivos, e-mail etc.).
    const r = await api.get(`/privacy/data-export/download/${latestExport.id}`, { responseType: 'text', transformResponse: (d) => d });
    const text = typeof r.data === 'string' ? r.data : JSON.stringify(r.data, null, 2);
    await Share.share({ title: 'Meus dados - UpCoach', message: text });
  });

  const requestDeletion = () => confirmAction(
    'Solicitar exclusão',
    'Sua solicitação de exclusão de conta será analisada pela equipe. Deseja continuar?',
    () => run('delete', () => privacyService.requestDeletion('Solicitação enviada pelo app'), 'Solicitação de exclusão registrada.'),
    'Solicitar',
  );

  if (loading) return <Loading />;

  const optional = consents.filter((c) => c.code !== 'HEALTH_RELATED_DATA_PROCESSING');
  const health = consents.find((c) => c.code === 'HEALTH_RELATED_DATA_PROCESSING');

  return (
    <Screen edges={[]} onRefresh={load}>
      <Section title="Consentimentos opcionais">
        {optional.length === 0 ? <Txt variant="muted">Nenhum consentimento opcional.</Txt> : optional.map((c) => (
          <SwitchField key={c.code} label={c.description || c.code} value={!!c.isGranted} onChange={(v) => toggle(c, v)} />
        ))}
      </Section>

      {health ? (
        <Section title="Dados potencialmente sensíveis">
          <Txt variant="muted">{health.description}</Txt>
        </Section>
      ) : null}

      <Section title="Seus dados">
        <Button icon={FileDown} title="Solicitar exportação" variant="outline" loading={busy === 'export'} onPress={() => run('export', () => privacyService.requestExport(), 'Exportação solicitada. Ela aparecerá aqui quando estiver pronta.')} />
        {latestExport?.id ? <Button icon={Download} title="Compartilhar último export" variant="outline" loading={busy === 'download'} onPress={shareExport} /> : null}
        <Button icon={Trash2} title="Solicitar exclusão da conta" variant="danger" loading={busy === 'delete'} onPress={requestDeletion} />
      </Section>

      <Section title="Solicitações">
        {requests.length === 0 ? <Txt variant="muted">Nenhuma solicitação.</Txt> : requests.map((r) => {
          const [label, variant] = requestStatus[r.status] || [r.status, 'gray'];
          return (
            <Card key={r.id} style={{ gap: 4 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Txt variant="strong">{requestType[r.requestType] || r.requestType}</Txt>
                <Badge variant={variant}>{label}</Badge>
              </Row>
              {r.createdAt ? <Txt variant="small">{formatDateTime(r.createdAt)}</Txt> : null}
            </Card>
          );
        })}
      </Section>
      <Notice variant="info">Você também pode ler a Política de Privacidade e os Termos de Uso em “Mais”.</Notice>
    </Screen>
  );
}
