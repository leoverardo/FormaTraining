import { Redirect } from 'expo-router';
import { useAuth } from '../contexts/AuthContext';

// Equivalente ao HomeRedirect do web: manda cada perfil para sua área.
export default function Index() {
  const { user, isTrainer, isOwner, isLinkedStudent } = useAuth();
  if (!user) return <Redirect href="/login" />;
  if (isOwner) return <Redirect href="/owner" />;
  if (isTrainer) return <Redirect href="/trainer" />;
  if (isLinkedStudent) return <Redirect href="/student" />;
  return <Redirect href="/explore" />;
}
