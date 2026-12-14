import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authService } from '../services/authService';
import { setUnauthorizedHandler } from '../services/api';
import { storage, TOKEN_KEY, USER_KEY } from '../services/storage';

const AuthContext = createContext(null);

const normalizeUser = (rawUser) => {
  if (!rawUser) return null;
  return {
    ...rawUser,
    id: rawUser.id ?? rawUser.userId ?? null,
    role: rawUser.role ?? '',
    isExplorer: rawUser.isExplorer === true,
    hasActiveTrainerLink: rawUser.hasActiveTrainerLink === true,
    studentProfileId: rawUser.studentProfileId ?? null,
    studentId: rawUser.studentId ?? null,
    trainerId: rawUser.trainerId ?? null,
  };
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const persistUser = useCallback(async (nextUser) => {
    setUser(nextUser);
    if (nextUser) await storage.set(USER_KEY, JSON.stringify(nextUser));
    else await storage.remove(USER_KEY);
  }, []);

  const logout = useCallback(async () => {
    await storage.remove(TOKEN_KEY);
    await persistUser(null);
  }, [persistUser]);

  const login = async (email, password) => {
    const res = await authService.login({ email, password });
    const { token, user: payloadUser } = res.data.data;
    await storage.set(TOKEN_KEY, token);
    const nextUser = normalizeUser(payloadUser);
    await persistUser(nextUser);
    return nextUser;
  };

  const refreshMe = useCallback(async () => {
    const token = await storage.get(TOKEN_KEY);
    if (!token) {
      await persistUser(null);
      return null;
    }
    const res = await authService.me();
    const meUser = normalizeUser(res.data?.data);
    await persistUser(meUser);
    return meUser;
  }, [persistUser]);

  useEffect(() => {
    setUnauthorizedHandler(() => { logout(); });
    let mounted = true;
    (async () => {
      // Mostra o usuário salvo na hora e confirma com o servidor em seguida.
      try {
        const cached = await storage.get(USER_KEY);
        if (cached && mounted) setUser(JSON.parse(cached));
      } catch { /* cache inválido: ignora */ }
      try {
        await refreshMe();
      } catch (err) {
        // Sem rede: mantém a sessão em cache. Token recusado: o interceptor já fez logout.
        if (err?.response) await logout();
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; setUnauthorizedHandler(null); };
  }, [logout, refreshMe]);

  const flags = useMemo(() => {
    const isStudent = user?.role === 'Student';
    return {
      isTrainer: user?.role === 'Trainer',
      isOwner: user?.role === 'Owner',
      isStudent,
      isExplorerStudent: isStudent && user?.hasActiveTrainerLink !== true,
      isLinkedStudent: isStudent && user?.hasActiveTrainerLink === true,
    };
  }, [user]);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshMe, ...flags }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
