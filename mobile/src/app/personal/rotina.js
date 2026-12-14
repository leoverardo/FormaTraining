import { useEffect, useState } from 'react';

import { CalendarDays } from 'lucide-react-native';
import { Chips, EmptyState, Loading, Screen, Txt } from '../../components/ui';
import { WeeklySchedule } from '../../components/WeeklySchedule';
import { studentService } from '../../services/studentService';
import { apiErrorMessage } from '../../services/api';
import { showAlert } from '../../utils/alert';

export default function ScheduleScreen() {
  const [students, setStudents] = useState([]);
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    studentService.getAll()
      .then((r) => setStudents((r.data.data || []).filter((s) => s.status === 'Active')))
      .catch((err) => showAlert('Rotina', apiErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Loading />;

  return (
    <Screen edges={[]}>
      <Txt variant="strong">Selecionar aluno</Txt>
      {students.length === 0 ? <Txt variant="muted">Nenhum aluno ativo.</Txt> : (
        <Chips options={students.map((s) => ({ value: s.id, label: s.name }))} value={selected} onChange={setSelected} />
      )}
      {!selected ? (
        <EmptyState icon={CalendarDays} title="Selecione um aluno" description="Escolha um aluno acima para ver ou montar a rotina semanal." />
      ) : <WeeklySchedule key={selected} studentId={selected} />}
    </Screen>
  );
}
