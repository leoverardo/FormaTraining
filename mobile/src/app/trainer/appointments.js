import { useCallback, useMemo, useState } from 'react';

import { useFocusEffect } from 'expo-router';
import { CalendarDays, Pencil, Plus } from 'lucide-react-native';
import { Button, Chips, EmptyState, Loading, Screen, Title } from '../../components/ui';
import { AppointmentCard } from '../../components/AppointmentCard';
import { AppointmentForm } from '../../components/AppointmentForm';
import { appointmentService } from '../../services/appointmentService';
import { apiErrorMessage } from '../../services/api';
import { confirmAction } from '../../utils/confirm';
import { showAlert } from '../../utils/alert';

const filters = [
  { value: 'upcoming', label: 'Próximos' },
  { value: 'Completed', label: 'Concluídos' },
  { value: 'Cancelled', label: 'Cancelados' },
  { value: 'all', label: 'Todos' },
];

export default function TrainerAppointments() {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('upcoming');
  const [busyId, setBusyId] = useState(null);
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    try {
      const response = await appointmentService.trainerList({});
      setItems(response.data.data || []);
    } catch (err) {
      showAlert('Agenda', apiErrorMessage(err, 'Erro ao carregar compromissos.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const visible = useMemo(() => {
    const sorted = items.slice().sort((a, b) => new Date(a.startAt) - new Date(b.startAt));
    if (filter === 'all') return sorted;
    if (filter === 'upcoming') return sorted.filter((i) => i.status === 'Scheduled' || i.status === 'Confirmed');
    return sorted.filter((i) => i.status === filter).reverse();
  }, [items, filter]);

  const run = async (item, action) => {
    setBusyId(item.id);
    try {
      if (action === 'complete') await appointmentService.trainerComplete(item.id);
      else await appointmentService.trainerCancel(item.id, { reason: 'Cancelado pelo trainer' });
      await load();
    } catch (err) {
      showAlert('Agenda', apiErrorMessage(err, 'Não foi possível atualizar o compromisso.'));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <Loading />;

  return (
    <Screen onRefresh={load}>
      <Title right={<Button size="sm" icon={Plus} title="Novo" onPress={() => setEditing('new')} />}>Agenda</Title>
      <Chips options={filters} value={filter} onChange={setFilter} />
      {visible.length === 0 ? (
        <EmptyState icon={CalendarDays} title="Nenhum compromisso" description="Não há compromissos neste filtro." />
      ) : visible.map((item) => {
        const open = item.status === 'Scheduled' || item.status === 'Confirmed';
        return (
          <AppointmentCard
            key={item.id}
            item={item}
            showStudent
            actions={open ? (
              <>
                <Button size="sm" variant="secondary" icon={Pencil} title="Editar" onPress={() => setEditing(item)} />
                <Button size="sm" title="Concluir" loading={busyId === item.id} onPress={() => run(item, 'complete')} />
                <Button
                  size="sm"
                  variant="secondary"
                  title="Cancelar"
                  disabled={busyId === item.id}
                  onPress={() => confirmAction('Cancelar compromisso', `Cancelar "${item.title}"?`, () => run(item, 'cancel'), 'Cancelar compromisso')}
                />
              </>
            ) : null}
          />
        );
      })}
      <AppointmentForm item={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
    </Screen>
  );
}
