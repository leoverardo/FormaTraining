import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Mail, MessageCircle, Pencil, Plus, Trash2, UserCheck, UserX } from 'lucide-react-native';
import {
  Badge, Button, Card, Chips, Divider, EmptyState, Input, Loading, Notice, Row, Screen, Txt,
} from '../../components/ui';
import { ProgressForm, ProgressRecord } from '../../components/Progress';
import { FormSheet } from '../../components/forms';
import { WeeklySchedule } from '../../components/WeeklySchedule';
import { StudentHabits } from '../../components/StudentHabits';
import { PhotoGallery } from '../../components/PhotoGallery';
import { studentService } from '../../services/studentService';
import { progressService } from '../../services/progressService';
import { checkInService } from '../../services/checkInService';
import { chatService } from '../../services/chatService';
import { apiErrorMessage } from '../../services/api';
import { confirmAction } from '../../utils/confirm';
import { formatDate } from '../../utils/format';
import { useTheme } from '../../theme/theme';
import { showAlert } from '../../utils/alert';

const TABS = [
  { value: 'dados', label: 'Dados' },
  { value: 'rotina', label: 'Rotina' },
  { value: 'progresso', label: 'Progresso' },
  { value: 'checkins', label: 'Check-ins' },
  { value: 'fotos', label: 'Fotos' },
  { value: 'habitos', label: 'Hábitos' },
];

function InfoRow({ label, value }) {
  if (!value) return null;
  return (
    <View style={{ paddingVertical: 6 }}>
      <Txt variant="small">{label}</Txt>
      <Txt>{value}</Txt>
    </View>
  );
}

function CheckInItem({ studentId, checkIn, onCommented }) {
  const t = useTheme();
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (!comment.trim()) return;
    setSending(true);
    try {
      await checkInService.addComment(studentId, checkIn.id, { comment });
      setComment('');
      onCommented();
    } catch (err) {
      showAlert('Comentário', apiErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <Card style={{ gap: 8 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt variant="strong">Semana de {formatDate(checkIn.weekStartDate)}</Txt>
        {checkIn.weight ? <Txt variant="muted">{checkIn.weight} kg</Txt> : null}
      </Row>
      <Row>
        {[['Humor', checkIn.moodLevel], ['Energia', checkIn.energyLevel], ['Sono', checkIn.sleepQuality], ['Dieta', checkIn.dietAdherence], ['Treino', checkIn.trainingAdherence]]
          .filter(([, v]) => v != null)
          .map(([label, value]) => <Badge key={label}>{`${label} ${value}/5`}</Badge>)}
      </Row>
      {checkIn.hasPain ? <Notice variant="danger">{`Dor/desconforto: ${checkIn.painDescription || 'sim'}`}</Notice> : null}
      {checkIn.notes ? <Txt variant="muted">{checkIn.notes}</Txt> : null}
      {checkIn.comments?.map((cm) => (
        <Notice key={cm.id} variant="info">
          <Txt color={t.link} variant="small" style={{ fontWeight: '600' }}>{cm.authorName}</Txt>
          <Txt color={t.link} variant="small">{cm.comment}</Txt>
        </Notice>
      ))}
      <Row style={{ flexWrap: 'nowrap' }}>
        <View style={{ flex: 1 }}><Input placeholder="Comentar este check-in..." value={comment} onChangeText={setComment} /></View>
        <Button size="sm" title="Enviar" loading={sending} disabled={!comment.trim()} onPress={send} />
      </Row>
    </Card>
  );
}

export default function TrainerStudentDetail() {
  const { id } = useLocalSearchParams();
  const [tab, setTab] = useState('dados');
  const [student, setStudent] = useState(null);
  const [progress, setProgress] = useState([]);
  const [photos, setPhotos] = useState([]);
  const [checkIns, setCheckIns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', phone: '', goal: '', notes: '' });
  const [savingEdit, setSavingEdit] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, pr, ph, ci] = await Promise.allSettled([
        studentService.getById(id),
        progressService.getByStudent(id),
        progressService.getPhotosByStudent(id),
        checkInService.getByStudent(id),
      ]);
      if (s.status === 'rejected') throw s.reason;
      setStudent(s.value.data.data);
      setProgress(pr.status === 'fulfilled' ? pr.value.data.data || [] : []);
      setPhotos(ph.status === 'fulfilled' ? ph.value.data.data || [] : []);
      setCheckIns(ci.status === 'fulfilled' ? ci.value.data.data || [] : []);
    } catch (err) {
      showAlert('Aluno', apiErrorMessage(err, 'Não foi possível abrir este aluno.'));
      router.back();
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const toggleStatus = async () => {
    setBusy(true);
    try {
      if (student.status === 'Active') await studentService.deactivate(id);
      else await studentService.activate(id);
      await load();
    } catch (err) {
      showAlert('Aluno', apiErrorMessage(err, 'Erro ao atualizar status.'));
    } finally {
      setBusy(false);
    }
  };

  const removeStudent = () => confirmAction('Remover aluno', `Deseja remover "${student.name}"? Esta ação não pode ser desfeita.`, async () => {
    try {
      await studentService.delete(id);
      router.back();
    } catch (err) {
      showAlert('Aluno', apiErrorMessage(err, 'Erro ao remover aluno.'));
    }
  });

  const openChat = async () => {
    try {
      const r = await chatService.getConversations();
      const existing = (r.data.data || []).find((c) => c.studentId === id || c.participantName === student.name);
      if (existing) {
        router.push({ pathname: '/conversa/[id]', params: { id: existing.conversationId, name: existing.participantName } });
      } else {
        router.push('/trainer/messages');
      }
    } catch (err) {
      showAlert('Mensagens', apiErrorMessage(err));
    }
  };

  const addProgress = async (payload) => {
    try {
      await progressService.createForStudent(id, payload);
      setAdding(false);
      const r = await progressService.getByStudent(id);
      setProgress(r.data.data || []);
    } catch (err) {
      showAlert('Progresso', apiErrorMessage(err));
    }
  };

  const deleteProgress = (pid) => confirmAction('Remover registro', 'Deseja remover este registro?', async () => {
    try {
      await progressService.deleteForStudent(id, pid);
      setProgress((prev) => prev.filter((p) => p.id !== pid));
    } catch (err) {
      showAlert('Progresso', apiErrorMessage(err));
    }
  });

  const addPhoto = async (form) => {
    await progressService.addPhotoForStudent(id, form);
    const r = await progressService.getPhotosByStudent(id);
    setPhotos(r.data.data || []);
  };

  const deletePhoto = async (pid) => {
    await progressService.deletePhotoForStudent(id, pid);
    setPhotos((prev) => prev.filter((p) => p.id !== pid));
  };

  const openEdit = () => {
    setEditForm({ name: student.name || '', phone: student.phone || '', goal: student.goal || '', notes: student.notes || '' });
    setEditOpen(true);
  };

  const saveEdit = async () => {
    if (!editForm.name.trim()) { showAlert('Aluno', 'Informe o nome.'); return; }
    setSavingEdit(true);
    try {
      await studentService.update(id, editForm);
      setEditOpen(false);
      await load();
    } catch (err) {
      showAlert('Aluno', apiErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const resendAccess = async () => {
    try {
      await studentService.resendAccessEmail(id);
      showAlert('Acesso', 'E-mail de acesso reenviado!');
    } catch (err) {
      showAlert('Acesso', apiErrorMessage(err));
    }
  };

  if (loading) return <Loading />;
  if (!student) return null;

  const isActive = student.status === 'Active';

  return (
    <Screen edges={[]} onRefresh={load}>
      <Stack.Screen options={{ title: student.name }} />

      <Card>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <Txt style={{ fontSize: 20, fontWeight: '700', flex: 1 }}>{student.name}</Txt>
          <Badge variant={isActive ? 'success' : 'gray'}>{isActive ? 'Ativo' : 'Inativo'}</Badge>
        </Row>
        <Txt variant="muted">{student.email}</Txt>
        <Row style={{ marginTop: 12 }}>
          <Button size="sm" icon={MessageCircle} title="Mensagem" onPress={openChat} />
          <Button size="sm" variant="outline" icon={isActive ? UserX : UserCheck} title={isActive ? 'Desativar' : 'Ativar'} loading={busy} onPress={toggleStatus} />
        </Row>
      </Card>

      <Chips options={TABS} value={tab} onChange={setTab} />

      {tab === 'dados' ? (
        <Card>
          <InfoRow label="Telefone" value={student.phone} />
          <InfoRow label="Objetivo" value={student.goal} />
          <InfoRow label="Data de nascimento" value={student.birthDate ? formatDate(student.birthDate) : null} />
          <InfoRow label="Observações" value={student.notes} />
          <InfoRow label="Cadastrado em" value={formatDate(student.createdAt)} />
          <Divider />
          <Row>
            <Button size="sm" variant="secondary" icon={Pencil} title="Editar dados" onPress={openEdit} />
            <Button size="sm" variant="secondary" icon={Mail} title="Reenviar acesso" onPress={resendAccess} />
          </Row>
          <Divider />
          <Button variant="danger" icon={Trash2} title="Remover aluno" onPress={removeStudent} />
        </Card>
      ) : null}

      {tab === 'rotina' ? <WeeklySchedule studentId={id} /> : null}

      {tab === 'progresso' ? (
        <>
          {adding ? <ProgressForm onSubmit={addProgress} onCancel={() => setAdding(false)} /> : (
            <Button icon={Plus} title="Registrar medidas" onPress={() => setAdding(true)} />
          )}
          {progress.length === 0 && !adding ? <EmptyState title="Nenhum registro de progresso" /> : null}
          {progress.map((p) => (
            <ProgressRecord key={p.id} record={p} label={p.createdByRole ? `Por: ${p.createdByRole}` : null} onDelete={() => deleteProgress(p.id)} />
          ))}
        </>
      ) : null}

      {tab === 'checkins' ? (
        checkIns.length === 0 ? <EmptyState title="Nenhum check-in enviado" /> : checkIns.map((c) => (
          <CheckInItem key={c.id} studentId={id} checkIn={c} onCommented={load} />
        ))
      ) : null}

      {tab === 'fotos' ? <PhotoGallery photos={photos} studentId={id} onAdd={addPhoto} onDelete={deletePhoto} /> : null}

      {tab === 'habitos' ? <StudentHabits studentId={id} /> : null}

      <FormSheet visible={editOpen} title="Editar aluno" onClose={() => setEditOpen(false)} onSubmit={saveEdit} saving={savingEdit}>
        <Input label="Nome" value={editForm.name} onChangeText={(v) => setEditForm((p) => ({ ...p, name: v }))} />
        <Input label="Telefone" keyboardType="phone-pad" value={editForm.phone} onChangeText={(v) => setEditForm((p) => ({ ...p, phone: v }))} />
        <Input label="Objetivo" value={editForm.goal} onChangeText={(v) => setEditForm((p) => ({ ...p, goal: v }))} />
        <Input label="Observações" multiline value={editForm.notes} onChangeText={(v) => setEditForm((p) => ({ ...p, notes: v }))} />
      </FormSheet>
    </Screen>
  );
}
