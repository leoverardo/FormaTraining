import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { CheckCircle2, Circle, Clock, TimerReset } from 'lucide-react-native';
import {
  Badge, Button, Card, Loading, Notice, ProgressBar, Row, Screen, Txt,
} from '../../components/ui';
import { studentAreaService } from '../../services/studentAreaService';
import { workoutSessionService } from '../../services/workoutSessionService';
import { apiErrorMessage, resolveMediaUrl } from '../../services/api';
import { formatDuration } from '../../utils/format';
import { radius, useTheme } from '../../theme/theme';
import { showAlert } from '../../utils/alert';

const formatShortDate = (value) => (value ? new Date(value).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '');

export default function WorkoutDetail() {
  const { id } = useLocalSearchParams();
  const t = useTheme();
  const [workout, setWorkout] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [execution, setExecution] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [savingSetId, setSavingSetId] = useState(null);
  const [completingExerciseId, setCompletingExerciseId] = useState(null);
  const [restRemaining, setRestRemaining] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  const activeSession = useMemo(
    () => sessions.find((s) => s.workoutId === id && s.status === 'Started') || null,
    [sessions, id],
  );

  const loadData = useCallback(async () => {
    try {
      const [w, s] = await Promise.all([studentAreaService.getWorkoutById(id), workoutSessionService.getOwn()]);
      setWorkout(w.data.data);
      setSessions(s.data.data || []);
    } catch (err) {
      showAlert('Treino', apiErrorMessage(err, 'Não foi possível abrir este treino.'));
      router.back();
    } finally {
      setLoading(false);
    }
  }, [id]);

  const loadExecution = useCallback(async (sessionId) => {
    try {
      const response = await workoutSessionService.getExecution(sessionId);
      setExecution(response.data.data);
      setElapsed(response.data.data?.durationSeconds || 0);
    } catch (err) {
      showAlert('Treino', apiErrorMessage(err, 'Não foi possível carregar a execução.'));
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    if (activeSession) loadExecution(activeSession.id);
    else setExecution(null);
  }, [activeSession, loadExecution]);

  // Cronômetro da sessão e do descanso.
  useEffect(() => {
    if (!execution) return undefined;
    const timer = setInterval(() => {
      setElapsed((v) => v + 1);
      setRestRemaining((v) => Math.max(0, v - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [execution]);

  const recompute = (prev, exercises) => ({
    ...prev,
    exercises,
    totalSets: exercises.reduce((acc, ex) => acc + ex.sets.length, 0),
    completedSets: exercises.reduce((acc, ex) => acc + ex.sets.filter((s) => s.isCompleted).length, 0),
    completedExercises: exercises.filter((ex) => ex.isCompleted).length,
  });

  const setLocalField = (setId, field, value) => {
    setExecution((prev) => prev && ({
      ...prev,
      exercises: prev.exercises.map((x) => ({ ...x, sets: x.sets.map((s) => (s.id === setId ? { ...s, [field]: value } : s)) })),
    }));
  };

  const updateSet = async (setId, patch, restSeconds) => {
    setSavingSetId(setId);
    try {
      const response = await workoutSessionService.updateSet(activeSession.id, setId, patch);
      const updated = response.data.data;
      setExecution((prev) => {
        if (!prev) return prev;
        const exercises = prev.exercises.map((ex) => {
          if (!ex.sets.some((s) => s.id === setId)) return ex;
          const sets = ex.sets.map((s) => (s.id === setId ? { ...s, ...updated } : s));
          return { ...ex, sets, isCompleted: sets.every((s) => s.isCompleted) };
        });
        return recompute(prev, exercises);
      });
      if (patch.isCompleted && restSeconds) setRestRemaining(restSeconds);
    } catch (err) {
      showAlert('Série', apiErrorMessage(err, 'Falha ao salvar a série.'));
    } finally {
      setSavingSetId(null);
    }
  };

  const toggleExercise = async (exercise) => {
    setCompletingExerciseId(exercise.workoutSessionExerciseId);
    try {
      await workoutSessionService.completeExercise(activeSession.id, exercise.workoutSessionExerciseId, { isCompleted: !exercise.isCompleted });
      await loadExecution(activeSession.id);
    } catch (err) {
      showAlert('Exercício', apiErrorMessage(err, 'Falha ao atualizar o exercício.'));
    } finally {
      setCompletingExerciseId(null);
    }
  };

  const start = async () => {
    setBusy(true);
    try {
      await workoutSessionService.start({ workoutId: workout.id });
      const s = await workoutSessionService.getOwn();
      setSessions(s.data.data || []);
    } catch (err) {
      showAlert('Treino', apiErrorMessage(err, 'Não foi possível iniciar o treino.'));
    } finally {
      setBusy(false);
    }
  };

  const finish = async (kind) => {
    setBusy(true);
    try {
      if (kind === 'complete') await workoutSessionService.complete(activeSession.id, { notes: null, exercises: [] });
      else await workoutSessionService.skip(activeSession.id);
      showAlert(kind === 'complete' ? 'Treino concluído! 💪' : 'Sessão marcada como pulada.');
      await loadData();
    } catch (err) {
      showAlert('Treino', apiErrorMessage(err, 'Não foi possível finalizar a sessão.'));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Loading />;
  if (!workout) return null;

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: workout.name }} />

      <Card>
        <Txt style={{ fontSize: 22, fontWeight: '700' }}>{workout.name}</Txt>
        {workout.goal ? <Txt variant="muted" style={{ marginTop: 4 }}>{workout.goal}</Txt> : null}
        {workout.description ? <Txt variant="small" style={{ marginTop: 4 }}>{workout.description}</Txt> : null}
      </Card>

      {!activeSession ? (
        <>
          {(workout.exercises || []).slice().sort((a, b) => a.orderIndex - b.orderIndex).map((we, idx) => (
            <Card key={we.id}>
              <Txt variant="small" color={t.link} style={{ fontWeight: '600' }}>Exercício {idx + 1}</Txt>
              <Txt variant="strong">{we.exercise?.name || 'Exercício'}</Txt>
              <Txt variant="muted">
                {we.sets} séries · {we.reps || '-'} reps{we.suggestedLoad ? ` · ${we.suggestedLoad}` : ''}{we.restSeconds ? ` · ${we.restSeconds}s descanso` : ''}
              </Txt>
              {we.notes ? <Notice>{`Orientação: ${we.notes}`}</Notice> : null}
            </Card>
          ))}
          <Button title="Iniciar treino agora" loading={busy} onPress={start} />
        </>
      ) : !execution ? <Loading full={false} /> : (
        <>
          <Card style={{ backgroundColor: t.primaryStrong, borderColor: t.primaryStrong, gap: 8 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt color="#e0e7ff" variant="small">Sessão em andamento</Txt>
              <Badge>{`${execution.completedExercises}/${execution.totalExercises} exercícios`}</Badge>
            </Row>
            <ProgressBar value={execution.completedSets} max={execution.totalSets} />
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt color="#e0e7ff" variant="small">{execution.completedSets}/{execution.totalSets} séries</Txt>
              <Txt color="#fff" style={{ fontWeight: '700' }}>{formatDuration(elapsed)}</Txt>
            </Row>
          </Card>

          {restRemaining > 0 ? (
            <Notice variant="success">
              <Row style={{ justifyContent: 'space-between' }}>
                <Row>
                  <TimerReset size={16} color={t.successText} />
                  <Txt color={t.successText} style={{ fontWeight: '600' }}>Descanso: {formatDuration(restRemaining)}</Txt>
                </Row>
                <Pressable onPress={() => setRestRemaining(0)}><Txt color={t.successText} variant="small">Encerrar</Txt></Pressable>
              </Row>
            </Notice>
          ) : null}

          {execution.exercises.map((exercise, index) => {
            const imageUrl = resolveMediaUrl(exercise.exerciseImageUrl);
            return (
              <Card key={exercise.workoutSessionExerciseId} style={{ padding: 0, overflow: 'hidden' }}>
                {imageUrl ? <Image source={{ uri: imageUrl }} style={{ width: '100%', height: 150 }} resizeMode="cover" /> : null}
                <View style={{ padding: 16, gap: 10 }}>
                  <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                    <View style={{ flex: 1 }}>
                      <Txt variant="small" color={t.link} style={{ fontWeight: '600' }}>Exercício {index + 1}</Txt>
                      <Txt variant="strong">{exercise.exerciseName}</Txt>
                      {exercise.exerciseInstructions ? <Txt variant="small">{exercise.exerciseInstructions}</Txt> : null}
                    </View>
                    <Button
                      size="sm"
                      variant={exercise.isCompleted ? 'success' : 'secondary'}
                      title={exercise.isCompleted ? 'Concluído' : 'Concluir'}
                      loading={completingExerciseId === exercise.workoutSessionExerciseId}
                      onPress={() => toggleExercise(exercise)}
                    />
                  </Row>

                  {exercise.lastExecutionSummary ? (
                    <Notice>{`Última vez (${formatShortDate(exercise.lastExecutionDate)}): ${exercise.lastExecutionSummary}`}</Notice>
                  ) : null}
                  {exercise.prescribedNotes ? <Notice>{`Orientação do personal: ${exercise.prescribedNotes}`}</Notice> : null}

                  {exercise.sets.map((set) => {
                    const Icon = set.isCompleted ? CheckCircle2 : Circle;
                    return (
                      <View key={set.id} style={[styles.set, { backgroundColor: set.isCompleted ? t.successBg : t.surfaceMuted }]}>
                        <Row style={{ justifyContent: 'space-between' }}>
                          <Txt variant="strong">Série {set.setNumber}</Txt>
                          <Pressable
                            disabled={savingSetId === set.id}
                            onPress={() => updateSet(set.id, { isCompleted: !set.isCompleted }, set.prescribedRestSeconds)}
                            hitSlop={8}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, opacity: savingSetId === set.id ? 0.5 : 1 }}
                          >
                            <Icon size={20} color={set.isCompleted ? t.successText : t.textSecondary} />
                            <Txt variant="small" color={set.isCompleted ? t.successText : t.textSecondary}>{set.isCompleted ? 'Feita' : 'Marcar'}</Txt>
                          </Pressable>
                        </Row>
                        <Row style={{ flexWrap: 'nowrap' }}>
                          <TextInput
                            value={set.actualLoad || ''}
                            onChangeText={(v) => setLocalField(set.id, 'actualLoad', v)}
                            onEndEditing={(e) => updateSet(set.id, { actualLoad: e.nativeEvent.text })}
                            placeholder={`Carga (${set.prescribedLoad || '-'})`}
                            placeholderTextColor={t.textSecondary}
                            style={[styles.setInput, { borderColor: t.border, color: t.text, backgroundColor: t.surface }]}
                          />
                          <TextInput
                            value={set.actualReps || ''}
                            onChangeText={(v) => setLocalField(set.id, 'actualReps', v)}
                            onEndEditing={(e) => updateSet(set.id, { actualReps: e.nativeEvent.text })}
                            placeholder={`Reps (${set.prescribedReps || '-'})`}
                            placeholderTextColor={t.textSecondary}
                            keyboardType="numbers-and-punctuation"
                            style={[styles.setInput, { borderColor: t.border, color: t.text, backgroundColor: t.surface }]}
                          />
                        </Row>
                        <Row>
                          <Clock size={12} color={t.textSecondary} />
                          <Txt variant="small">Descanso: {set.prescribedRestSeconds || '-'}s</Txt>
                        </Row>
                      </View>
                    );
                  })}
                </View>
              </Card>
            );
          })}

          <Row style={{ flexWrap: 'nowrap' }}>
            <Button title="Pular sessão" variant="secondary" style={{ flex: 1 }} disabled={busy} onPress={() => finish('skip')} />
            <Button title="Concluir treino" style={{ flex: 1 }} loading={busy} onPress={() => finish('complete')} />
          </Row>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  set: { borderRadius: radius.sm, padding: 12, gap: 8 },
  setInput: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9, fontSize: 15 },
});
