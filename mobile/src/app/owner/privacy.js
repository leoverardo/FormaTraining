import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Badge, Button, Card, Loading, Row, Screen, Section, Title, Txt } from '../../components/ui';
import { privacyService } from '../../services/privacyService';
import { apiErrorMessage } from '../../services/api';
import { formatDate } from '../../utils/format';
import { showAlert } from '../../utils/alert';

const statusVariant = { Pending: 'warning', InProgress: 'info', Completed: 'success', Rejected: 'danger', Open: 'warning', Resolved: 'success' };

export default function OwnerPrivacyScreen() {
  const [requests, setRequests] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    const [r, i, v] = await Promise.allSettled([privacyService.ownerRequests(), privacyService.ownerIncidents(), privacyService.ownerVendors()]);
    if (r.status === 'fulfilled') setRequests(r.value.data?.data || []);
    if (i.status === 'fulfilled') setIncidents(i.value.data?.data || []);
    if (v.status === 'fulfilled') setVendors(v.value.data?.data || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const setStatus = async (req, status) => {
    setBusyId(req.id);
    try { await privacyService.ownerUpdateRequestStatus(req.id, { status }); await load(); } catch (err) { showAlert('LGPD', apiErrorMessage(err)); } finally { setBusyId(null); }
  };

  if (loading) return <Loading />;

  return (
    <Screen onRefresh={load}>
      <Title subtitle="Solicitações de titulares, incidentes e fornecedores.">Privacidade / LGPD</Title>
      <Section title={`Solicitações (${requests.length})`}>
        {requests.length === 0 ? <Txt variant="muted">Nenhuma solicitação.</Txt> : requests.map((r) => (
          <Card key={r.id} style={{ gap: 6 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt variant="strong">{r.requestType}</Txt>
              <Badge variant={statusVariant[r.status] || 'gray'}>{r.status}</Badge>
            </Row>
            {r.userEmail || r.requesterEmail ? <Txt variant="small">{r.userEmail || r.requesterEmail}</Txt> : null}
            {r.createdAt ? <Txt variant="small">{formatDate(r.createdAt)}</Txt> : null}
            {r.status === 'Pending' ? <Button size="sm" variant="outline" title="Iniciar atendimento" loading={busyId === r.id} onPress={() => setStatus(r, 'InProgress')} /> : null}
          </Card>
        ))}
      </Section>
      <Section title={`Incidentes (${incidents.length})`}>
        {incidents.length === 0 ? <Txt variant="muted">Nenhum incidente registrado.</Txt> : incidents.map((i) => (
          <Row key={i.id} style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <Txt style={{ flex: 1 }}>{i.title}</Txt>
            <Badge variant={statusVariant[i.status] || 'gray'}>{i.status}</Badge>
          </Row>
        ))}
      </Section>
      <Section title={`Fornecedores (${vendors.length})`}>
        {vendors.length === 0 ? <Txt variant="muted">Nenhum fornecedor cadastrado.</Txt> : vendors.map((v) => (
          <View key={v.id}>
            <Txt>{v.name}</Txt>
            <Txt variant="small">{v.countryOrRegion}</Txt>
          </View>
        ))}
      </Section>
    </Screen>
  );
}
