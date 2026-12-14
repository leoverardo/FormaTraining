import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { MessageCircle, Send } from 'lucide-react-native';
import { Badge, Button, Card, Chips, EmptyState, Input, Loading, Row, Screen, Title, Txt } from './ui';
import { chatService } from '../services/chatService';
import { studentService } from '../services/studentService';
import { apiErrorMessage } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { formatDateTime } from '../utils/format';

/** Lista de conversas (aba Mensagens do personal e tela Mensagens do aluno). */
export function ConversationList({ showTitle = true, edges }) {
  const { user } = useAuth();
  const isTrainer = user?.role === 'Trainer';
  const [loading, setLoading] = useState(true);
  const [conversations, setConversations] = useState([]);
  const [students, setStudents] = useState([]);
  const [starterStudentId, setStarterStudentId] = useState('');
  const [starterMessage, setStarterMessage] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const response = await chatService.getConversations();
      setConversations(response.data.data || []);
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao carregar conversas.'));
    } finally {
      setLoading(false);
    }
  }, []);

  // Recarrega sempre que a tela volta ao foco (ex.: ao sair de uma conversa).
  useFocusEffect(useCallback(() => { load(); }, [load]));

  useFocusEffect(useCallback(() => {
    if (!isTrainer) return;
    studentService.getAll().then((response) => {
      const active = (response.data.data || []).filter((s) => s.status === 'Active');
      setStudents(active);
      setStarterStudentId((prev) => prev || active[0]?.id || '');
    }).catch(() => {});
  }, [isTrainer]));

  const startConversation = async () => {
    if (!starterStudentId || !starterMessage.trim()) return;
    setCreating(true);
    try {
      await chatService.sendMessage({ studentId: starterStudentId, content: starterMessage });
      setStarterMessage('');
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Não foi possível iniciar a conversa.'));
    } finally {
      setCreating(false);
    }
  };

  if (loading) return <Loading />;

  const withoutConversation = students.filter((s) => !conversations.some((c) => c.studentId === s.id || c.participantName === s.name));

  return (
    <Screen onRefresh={load} edges={edges}>
      {showTitle ? <Title>Mensagens</Title> : null}
      {error ? <Txt color="#b42318">{error}</Txt> : null}

      {conversations.length === 0 ? (
        <EmptyState
          icon={MessageCircle}
          title="Nenhuma conversa ainda"
          description={isTrainer ? 'Escolha um aluno ativo e envie a primeira mensagem.' : 'Sua conversa com seu personal aparecerá aqui.'}
        />
      ) : (
        conversations.map((c) => (
          <Card key={c.conversationId} onPress={() => router.push({ pathname: '/conversa/[id]', params: { id: c.conversationId, name: c.participantName } })}>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
              <Txt variant="strong" numberOfLines={1} style={{ flex: 1 }}>{c.participantName}</Txt>
              <Txt variant="small">{formatDateTime(c.lastMessageAt)}</Txt>
            </Row>
            <Row style={{ justifyContent: 'space-between', marginTop: 4, flexWrap: 'nowrap' }}>
              <Txt variant="muted" numberOfLines={1} style={{ flex: 1 }}>{c.lastMessagePreview || 'Sem mensagens ainda'}</Txt>
              {c.unreadCount > 0 ? <Badge variant="danger">{c.unreadCount > 99 ? '99+' : String(c.unreadCount)}</Badge> : null}
            </Row>
          </Card>
        ))
      )}

      {isTrainer && students.length > 0 && (conversations.length === 0 || withoutConversation.length > 0) ? (
        <Card style={{ gap: 12 }}>
          <Txt variant="strong">Nova conversa</Txt>
          <Chips
            options={(conversations.length === 0 ? students : withoutConversation).map((s) => ({ value: s.id, label: s.name }))}
            value={starterStudentId}
            onChange={setStarterStudentId}
          />
          <Input placeholder="Digite a primeira mensagem..." multiline value={starterMessage} onChangeText={setStarterMessage} />
          <View>
            <Button title="Iniciar conversa" icon={Send} loading={creating} disabled={!starterStudentId || !starterMessage.trim()} onPress={startConversation} />
          </View>
        </Card>
      ) : null}
    </Screen>
  );
}
