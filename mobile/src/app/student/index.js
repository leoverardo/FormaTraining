import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { AlertCircle, CheckCircle2, Circle, Dumbbell } from 'lucide-react-native';
import {
  Button, Card, EmptyState, Loading, Notice, ProgressBar, Row, Screen, Section, Stat, Title, Txt,
} from '../../components/ui';
import { studentAreaService } from '../../services/studentAreaService';
import { habitService } from '../../services/habitService';
import { gamificationService } from '../../services/gamificationService';
import { formatDate, formatDateTime, appointmentTypeLabel, appointmentStatusLabel } from '../../utils/format';
import { useTheme } from '../../theme/theme';

const weekDays = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export default function StudentDashboard() {
  const t = useTheme();
  const [loading, setLoading] = useState(true);
  const [access, setAccess] = useState(null);
  const [data, setData] = useState(null);
  const [habitsToday, setHabitsToday] = useState(null);
  const [nutrition, setNutrition] = useState(null);
  const [gamification, setGamification] = useState(null);
  const [updatingHabitId, setUpdatingHabitId] = useState(null);

  const load = useCallback(async () => {
    try {
      const r = await studentAreaService.getAccessStatus();
      const acc = r.data.data;
      setAccess(acc);
      if (!acc?.allowed) return;
      const [d, h, g, gm] = await Promise.allSettled([
        studentAreaService.getDashboard(),
        habitService.getToday(),
        habitService.getStudentGuidance(),
        gamificationService.getStudentSummary(),
      ]);
      if (d.status === 'fulfilled') setData(d.value.data.data);
      if (h.status === 'fulfilled') setHabitsToday(h.value.data.data || null);
      if (g.status === 'fulfilled') setNutrition(g.value.data.data || null);
      if (gm.status === 'fulfilled') setGamification(gm.value.data.data || null);
    } catch {
      setAccess(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const toggleHabit = async (item) => {
    setUpdatingHabitId(item.habitId);
    try {
      const response = await habitService.updateToday(item.habitId, { isCompleted: !item.isCompleted, value: item.value, note: item.note });
      const updated = response.data.data;
      setHabitsToday((prev) => {
        if (!prev) return prev;
        const items = prev.items.map((i) => (i.habitId === updated.habitId ? { ...i, ...updated } : i));
        return { ...prev, items, completedHabits: items.filter((i) => i.isCompleted).length };
      });
    } finally {
      setUpdatingHabitId(null);
    }
  };

  if (loading) return <Loading />;

  if (!access?.allowed) {
    return (
      <Screen onRefresh={load}>
        <EmptyState icon={AlertCircle} title="Acesso indisponível" description={access?.message || 'Seu acesso está temporariamente indisponível.'} />
      </Screen>
    );
  }

  const today = new Date().getDay();
  const goals = gamification?.monthlyGoals;

  return (
    <Screen onRefresh={load}>
      <Title subtitle={`Acompanhamento de ${data?.trainerBrand || 'seu personal'}`}>
        Olá, {data?.studentName?.split(' ')[0] || 'aluno'}
      </Title>

      <Card style={{ backgroundColor: t.primaryStrong, borderColor: t.primaryStrong }}>
        <Row>
          <Dumbbell size={18} color="#fff" />
          <Txt color="#e0e7ff" variant="small">Treino de hoje</Txt>
        </Row>
        <Txt color="#fff" style={{ fontSize: 20, fontWeight: '700', marginTop: 6 }}>
          {data?.todayWorkout?.name || 'Dia de descanso'}
        </Txt>
        {data?.todayWorkout ? (
          <Button
            title="Abrir treino"
            variant="secondary"
            style={{ marginTop: 12 }}
            onPress={() => router.push(`/treino/${data.todayWorkout.id}`)}
          />
        ) : null}
      </Card>

      <Row style={{ flexWrap: 'nowrap' }}>
        <Stat label="Último peso" value={data?.lastWeight ? `${data.lastWeight}kg` : '--'} />
        <Stat label="Cintura" value={data?.lastWaist ? `${data.lastWaist}cm` : '--'} />
      </Row>

      <Section
        title="Check-in semanal"
        description={data?.lastCheckInAt ? `Último envio em ${formatDate(data.lastCheckInAt)}` : 'Atualize seu feedback semanal'}
        right={<Button size="sm" title="Abrir" variant="outline" onPress={() => router.push('/student/checkin')} />}
      />

      <Section title="Semana">
        {weekDays.map((day, idx) => {
          const schedule = data?.weekSchedule?.find((item) => item.dayOfWeek === idx);
          return (
            <Pressable
              key={day}
              disabled={!schedule?.workoutId}
              onPress={() => router.push(`/treino/${schedule.workoutId}`)}
              style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}
            >
              <Txt variant={idx === today ? 'strong' : 'body'}>{idx === today ? `${day} · Hoje` : day}</Txt>
              <Txt variant={schedule ? 'link' : 'muted'}>{schedule ? schedule.workoutName : 'Descanso'}</Txt>
            </Pressable>
          );
        })}
      </Section>

      <Section
        title="Próximo compromisso"
        description={data?.nextAppointment ? formatDateTime(data.nextAppointment.startAt) : 'Sem compromissos futuros'}
        right={<Button size="sm" title="Ver todos" variant="outline" onPress={() => router.push('/compromissos')} />}
      >
        {data?.nextAppointment ? (
          <View>
            <Txt variant="strong">{data.nextAppointment.title}</Txt>
            <Txt variant="small">
              {appointmentTypeLabel[data.nextAppointment.type] || data.nextAppointment.type} · {appointmentStatusLabel[data.nextAppointment.status] || data.nextAppointment.status}
            </Txt>
            {data.nextAppointment.location ? <Txt variant="small">Local: {data.nextAppointment.location}</Txt> : null}
          </View>
        ) : null}
      </Section>

      <Section
        title="Hábitos de hoje"
        description={habitsToday?.totalHabits ? `${habitsToday.completedHabits} de ${habitsToday.totalHabits} concluídos` : 'Seu personal ainda não configurou hábitos diários.'}
      >
        {habitsToday?.items?.map((item) => {
          const Icon = item.isCompleted ? CheckCircle2 : Circle;
          return (
            <Pressable
              key={item.habitId}
              onPress={() => toggleHabit(item)}
              disabled={updatingHabitId === item.habitId}
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12,
                backgroundColor: item.isCompleted ? t.successBg : t.surfaceMuted,
                opacity: updatingHabitId === item.habitId ? 0.5 : 1,
              }}
            >
              <Icon size={20} color={item.isCompleted ? t.successText : t.textSecondary} />
              <View style={{ flex: 1 }}>
                <Txt variant="strong">{item.title}</Txt>
                <Txt variant="small">{item.targetValue ? `${item.targetValue} ${item.targetUnit || ''}` : item.category}</Txt>
              </View>
            </Pressable>
          );
        })}
      </Section>

      <Section
        title="Orientação alimentar"
        description={nutrition?.updatedAt ? `Atualizado em ${formatDate(nutrition.updatedAt)}` : 'Sem orientação cadastrada'}
      >
        {nutrition?.guidanceText ? <Txt>{nutrition.guidanceText}</Txt> : null}
        {nutrition?.strategicNotes ? <Notice>{nutrition.strategicNotes}</Notice> : null}
      </Section>

      {gamification ? (
        <Section title="Sua consistência" description="Sequências atuais">
          <Row style={{ flexWrap: 'nowrap' }}>
            {[
              ['Treino', gamification.trainingStreak?.current ?? 0, 'sem'],
              ['Hábitos', gamification.habitStreak?.current ?? 0, 'dias'],
              ['Check-in', gamification.checkInStreak?.current ?? 0, 'sem'],
            ].map(([label, value, unit]) => (
              <View key={label} style={{ flex: 1, alignItems: 'center', padding: 10, borderRadius: 12, backgroundColor: t.surfaceMuted }}>
                <Txt variant="small">{label}</Txt>
                <Txt style={{ fontSize: 20, fontWeight: '700' }}>{value}</Txt>
                <Txt variant="small">{unit}</Txt>
              </View>
            ))}
          </Row>
        </Section>
      ) : null}

      {goals ? (
        <Section title="Metas do mês">
          {[
            ['Treinos', goals.workoutsCompleted, goals.workoutTarget],
            ['Dias de hábitos', goals.habitDaysCompleted, goals.habitDaysTarget],
            ['Check-ins', goals.checkInsCompleted, goals.checkInTarget],
          ].map(([label, value, target]) => (
            <View key={label} style={{ gap: 4 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Txt variant="muted">{label}</Txt>
                <Txt variant="muted">{value}/{target}</Txt>
              </Row>
              <ProgressBar value={value} max={target} />
            </View>
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}
