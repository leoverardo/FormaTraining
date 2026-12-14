import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { ChevronRight, ClipboardList } from 'lucide-react-native';
import { Badge, Card, EmptyState, Loading, Row, Screen, Title, Txt } from '../../components/ui';
import { studentAreaService } from '../../services/studentAreaService';
import { apiErrorMessage } from '../../services/api';
import { levelLabel, levelVariant } from '../../utils/format';
import { useTheme } from '../../theme/theme';

export default function StudentWorkouts() {
  const t = useTheme();
  const [workouts, setWorkouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const response = await studentAreaService.getWorkouts();
      setWorkouts(response.data.data || []);
    } catch (err) {
      setError(err.response?.status === 403 ? 'Você ainda não possui um personal vinculado.' : apiErrorMessage(err, 'Não foi possível carregar seus treinos agora.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (loading) return <Loading />;

  return (
    <Screen onRefresh={load}>
      <Title>Meus treinos</Title>
      {error ? (
        <EmptyState icon={ClipboardList} title="Treinos indisponíveis" description={error} />
      ) : workouts.length === 0 ? (
        <EmptyState icon={ClipboardList} title="Nenhum treino disponível" description="Seu personal trainer ainda não criou treinos para você." />
      ) : (
        workouts.map((w) => (
          <Card key={w.id} onPress={() => router.push(`/treino/${w.id}`)}>
            <Row style={{ flexWrap: 'nowrap' }}>
              <View style={{ flex: 1 }}>
                <Txt variant="strong">{w.name}</Txt>
                <Txt variant="muted">{w.exercises?.length || 0} exercícios · {w.goal || 'Treino geral'}</Txt>
              </View>
              {w.level ? <Badge variant={levelVariant[w.level]}>{levelLabel[w.level] || w.level}</Badge> : null}
              <ChevronRight size={18} color={t.textSecondary} />
            </Row>
          </Card>
        ))
      )}
    </Screen>
  );
}
