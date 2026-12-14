import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { BarChart2 } from 'lucide-react-native';
import { Badge, Card, EmptyState, Loading, Row, Screen, Stat, Txt } from '../../components/ui';
import { reportsService } from '../../services/reportsService';
import { apiErrorMessage } from '../../services/api';
import { formatDate } from '../../utils/format';

const monitoringBadge = { OnTrack: 'success', ProgressingWell: 'success', MissingCheckIn: 'warning', WorkoutDelayed: 'warning', NeedsAttention: 'danger', Inactive: 'gray' };
const monitoringLabel = { OnTrack: 'Em dia', ProgressingWell: 'Evoluindo bem', MissingCheckIn: 'Sem check-in', WorkoutDelayed: 'Treino atrasado', NeedsAttention: 'Precisa atenção', Inactive: 'Inativo' };

export default function ReportsScreen() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await reportsService.getOverview();
      setData(r.data.data);
      setError('');
    } catch (err) {
      setError(apiErrorMessage(err, 'Não foi possível carregar os relatórios.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <Loading />;
  if (!data) return <Screen edges={[]}><EmptyState icon={BarChart2} title="Relatórios indisponíveis" description={error} /></Screen>;

  return (
    <Screen edges={[]} onRefresh={load}>
      <Txt variant="muted">Visão geral do engajamento dos seus alunos.</Txt>
      <Row>
        <Stat label="Total de alunos" value={data.totalStudents ?? 0} />
        <Stat label="Ativos" value={data.activeStudents ?? 0} />
        <Stat label="Check-ins na semana" value={data.studentsWithCheckInThisWeek ?? 0} />
        <Stat label="Sem check-in" value={data.studentsWithoutCheckInThisWeek ?? 0} />
        <Stat label="Treinos realizados" value={data.workoutsCompletedThisWeek ?? 0} />
        <Stat label="Progressos registrados" value={data.progressRecordsThisWeek ?? 0} />
        <Stat label="Notificações não lidas" value={data.unreadNotifications ?? 0} />
      </Row>

      {data.studentEngagement?.length ? <Txt variant="strong">Engajamento dos alunos este mês</Txt> : null}
      {data.studentEngagement?.map((s) => (
        <Card key={s.studentId} style={{ gap: 6 }}>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <Txt variant="strong" style={{ flex: 1 }}>{s.name}</Txt>
            <Badge variant={monitoringBadge[s.monitoringStatus] || 'gray'}>{monitoringLabel[s.monitoringStatus] || s.monitoringStatus}</Badge>
          </Row>
          <Row style={{ flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}>
              <Txt variant="small">Último acesso</Txt>
              <Txt>{s.lastLogin ? formatDate(s.lastLogin) : '-'}</Txt>
            </View>
            <View style={{ flex: 1 }}>
              <Txt variant="small">Último check-in</Txt>
              <Txt>{s.lastCheckIn ? formatDate(s.lastCheckIn) : '-'}</Txt>
            </View>
          </Row>
          <Row style={{ flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}>
              <Txt variant="small">Check-ins no mês</Txt>
              <Txt variant="strong">{s.checkInsThisMonth}</Txt>
            </View>
            <View style={{ flex: 1 }}>
              <Txt variant="small">Treinos no mês</Txt>
              <Txt variant="strong">{s.workoutsCompletedThisMonth}</Txt>
            </View>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
