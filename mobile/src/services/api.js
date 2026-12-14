import axios from 'axios';
import { storage, TOKEN_KEY } from './storage';

// Endereço do backend .NET. No celular "localhost" é o próprio aparelho,
// então defina EXPO_PUBLIC_API_URL com o IP da sua máquina na rede
// (ex.: http://192.168.0.10:5000). Veja mobile/.env.example.
export const API_ORIGIN = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

const api = axios.create({
  baseURL: `${API_ORIGIN}/api`,
  headers: { 'Content-Type': 'application/json' },
  timeout: 20000,
});

let unauthorizedHandler = null;
let subscriptionBlockedHandler = null;

export const setUnauthorizedHandler = (handler) => { unauthorizedHandler = handler; };
export const setSubscriptionBlockedHandler = (handler) => { subscriptionBlockedHandler = handler; };

api.interceptors.request.use(async (config) => {
  const token = await storage.get(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err.response?.status;
    if (status === 403 && err.response?.data?.errors?.[0] === 'ACTIVE_SUBSCRIPTION_REQUIRED') {
      subscriptionBlockedHandler?.(err.response?.data?.message || 'Este recurso exige assinatura ativa.');
    }
    if (status === 401) unauthorizedHandler?.();
    return Promise.reject(err);
  }
);

// Imagens enviadas pelo backend podem vir com caminho relativo (/uploads/...).
export function resolveMediaUrl(url) {
  if (!url) return null;
  if (/^(https?:|data:|file:)/i.test(url)) return url;
  return `${API_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function apiErrorMessage(err, fallback = 'Algo deu errado. Tente novamente.') {
  if (!err?.response) return 'Não foi possível conectar ao servidor. Verifique sua conexão.';
  return err.response?.data?.message || fallback;
}

export default api;
