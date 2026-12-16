import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { AlertTriangle, CalendarDays, ClipboardList, MessageCircle, Users } from 'lucide-react-native';
import { Button, EmptyState, Loading, Row, Screen, Section, Stat, Title } from '../../components/ui';
import { FeedCard } from '../../components/FeedCard';
import { TrainerPastDueBanner } from '../../components/BillingNotices';
import { trainerService } from '../../services/trainerService';
import { apiErrorMessage } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';

export default function TrainerDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await trainerService.getDashboard();
      setData(response.data.data);
      setError('');
    } catch (err) {
      setError(apiErrorMessage(err, 'Não foi possível carregar o painel.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (loading) return <Loading />;

  if (!data) {
    return (
      <Screen onRefresh={load}>
        <EmptyState icon={AlertTriangle} title="Painel indisponível" description={error} action={<Button title="Tentar novamente" onPress={load} />} />
      </Screen>
    );
  }

  return (
    <Screen onRefresh={load}>
      <Title subtitle="Resumo da consultoria e ações rápidas.">Olá, {user?.name?.split(' ')[0] || 'personal'}</Title>
      <TrainerPastDueBanner />

      <Row style={{ flexWrap: 'wrap' }}>
        <Stat label="Alunos ativos" value={data.activeStudents ?? 0} />
        <Stat label="Treinos criados" value={data.totalWorkouts ?? 0} />
        <Stat label="Check-ins pendentes" value={data.missingCheckInsCount ?? 0} />
        <Stat label="Compromissos hoje" value={data.appointmentsTodayCount ?? 0} />
      </Row>

      <Section title="Gestão rápida">
        <Button variant="outline" icon={Users} title="Gerenciar alunos" onPress={() => router.push('/trainer/students')} />
        <Button variant="outline" icon={ClipboardList} title="Ver treinos" onPress={() => router.push('/personal/treinos')} />
        <Button variant="outline" icon={CalendarDays} title="Abrir agenda" onPress={() => router.push('/trainer/appointments')} />
        <Button variant="outline" icon={MessageCircle} title="Mensagens" onPress={() => router.push('/trainer/messages')} />
      </Section>

      {data.recentActivities?.length ? (
        <Section title="Atividade recente" description="Suas publicações recentes">
          {data.recentActivities.map((post, idx) => (
            <FeedCard key={post.id ?? post.relatedEntityId ?? `activity-${idx}`} post={post} authorName={user?.name} />
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}
