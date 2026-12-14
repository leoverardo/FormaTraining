import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Send } from 'lucide-react-native';
import { Loading, Txt } from '../../components/ui';
import { chatService } from '../../services/chatService';
import { apiErrorMessage } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { formatDateTime } from '../../utils/format';
import { radius, useTheme } from '../../theme/theme';

const POLL_MS = 10000;

export default function ConversationScreen() {
  const { id, name } = useLocalSearchParams();
  const { user } = useAuth();
  const t = useTheme();
  const [messages, setMessages] = useState([]);
  const [participant, setParticipant] = useState(name || '');
  const [loading, setLoading] = useState(true);
  const [composer, setComposer] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const response = await chatService.getConversation(id);
      const data = response.data.data;
      setMessages(data?.messages || []);
      if (data?.participantName) setParticipant(data.participantName);
      setError('');
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao carregar mensagens.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  // Sem push/websocket por enquanto: atualiza a conversa periodicamente.
  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const send = async () => {
    if (!composer.trim() || sending) return;
    setSending(true);
    try {
      const response = await chatService.sendMessage({ conversationId: id, content: composer });
      setMessages((prev) => [...prev, response.data.data]);
      setComposer('');
    } catch (err) {
      setError(apiErrorMessage(err, 'Não foi possível enviar a mensagem.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ title: participant || 'Conversa' }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        {loading ? <Loading /> : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(m) => String(m.id)}
            contentContainerStyle={{ padding: 16, gap: 8, flexGrow: 1 }}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={<Txt variant="muted" style={{ textAlign: 'center', marginTop: 40 }}>Envie a primeira mensagem para iniciar.</Txt>}
            renderItem={({ item }) => {
              const mine = item.senderUserId === user?.id;
              return (
                <View style={[styles.bubble, mine
                  ? { alignSelf: 'flex-end', backgroundColor: t.primaryStrong }
                  : { alignSelf: 'flex-start', backgroundColor: t.surface, borderColor: t.border, borderWidth: StyleSheet.hairlineWidth }]}
                >
                  <Txt color={mine ? '#fff' : t.text}>{item.content}</Txt>
                  <Txt variant="small" color={mine ? '#e0e7ff' : t.textSecondary} style={{ marginTop: 4, fontSize: 11 }}>{formatDateTime(item.createdAt)}</Txt>
                </View>
              );
            }}
          />
        )}
        {error ? <Txt color={t.dangerText} style={{ paddingHorizontal: 16 }}>{error}</Txt> : null}
        <View style={[styles.composer, { backgroundColor: t.surface, borderTopColor: t.border }]}>
          <TextInput
            value={composer}
            onChangeText={setComposer}
            placeholder="Digite sua mensagem..."
            placeholderTextColor={t.textSecondary}
            multiline
            style={[styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.bg }]}
          />
          <Pressable
            onPress={send}
            disabled={sending || !composer.trim()}
            accessibilityLabel="Enviar"
            style={[styles.send, { backgroundColor: t.primaryStrong, opacity: sending || !composer.trim() ? 0.5 : 1 }]}
          >
            <Send size={18} color="#fff" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bubble: { maxWidth: '82%', borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, maxHeight: 120, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
