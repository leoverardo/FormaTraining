import { Loading } from '../components/ui';

// O redirecionamento de "/" para a área de cada perfil (equivalente ao HomeRedirect do web)
// fica no _layout.js, junto com o das telas de login e cadastro.
export default function Index() {
  return <Loading />;
}
