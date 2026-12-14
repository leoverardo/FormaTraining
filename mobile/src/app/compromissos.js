import { useCallback, useState } from 'react';

import { useFocusEffect } from 'expo-router';
import { CalendarDays } from 'lucide-react-native';
import { Button, EmptyState, Loading, Screen } from '../components/ui';
import { AppointmentCard } from '../components/AppointmentCard';
import { appointmentService } from '../services/appointmentService';
import { apiErrorMessage } from '../services/api';
import { showAlert } from '../utils/alert';

export default function StudentAppointments() {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [confirmingId, setConfirmingId] = useState(null);

  const load = useCallback(async () => {
    try {
      const response = await appointmentService.studentList();
      setItems((response.data.data || []).slice().sort((a, b) => new Date(a.startAt) - new Date(b.startAt)));
    } catch (err) {
      showAlert('Compromissos', apiErrorMessage(err, 'Erro ao carregar compromissos.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const confirm = async (id) => {
    setConfirmingId(id);
    try {
      await appointmentService.studentConfirm(id);
      await load();
    } catch (err) {
      showAlert('Compromissos', apiErrorMessage(err, 'Não foi possível confirmar.'));
    } finally {
      setConfirmingId(null);
    }
  };

  if (loading) return <Loading />;

  return (
    <Screen onRefresh={load} edges={[]}>
      {items.length === 0 ? (
        <EmptyState icon={CalendarDays} title="Nenhum compromisso" description="Quando seu personal agendar, aparecerá aqui." />
      ) : items.map((item) => (
        <AppointmentCard
          key={item.id}
          item={item}
          actions={item.status === 'Scheduled'
            ? <Button size="sm" title="Confirmar presença" loading={confirmingId === item.id} onPress={() => confirm(item.id)} />
            : null}
        />
      ))}
    </Screen>
  );
}
