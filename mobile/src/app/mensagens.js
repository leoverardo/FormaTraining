import { ConversationList } from '../components/ConversationList';

// Tela aberta pelo menu "Mais" do aluno (o cabeçalho já mostra o título).
export default function StudentMessages() {
  return <ConversationList showTitle={false} edges={[]} />;
}
