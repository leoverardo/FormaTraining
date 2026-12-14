import { StackLayout } from '../../components/StackLayout';

export default function StudentAreaLayout() {
  return (
    <StackLayout
      titles={{
        anamnese: 'Perfil de treino',
        conteudos: 'Conteúdos',
        'conteudo/[id]': 'Conteúdo',
        fotos: 'Fotos de progresso',
        acesso: 'Meu acesso',
      }}
    />
  );
}
