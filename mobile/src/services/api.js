import axios from 'axios';
import { storage, TOKEN_KEY } from './storage';

// Endereço do backend .NET. No celular "localhost" é o próprio aparelho,
// então defina EXPO_PUBLIC_API_URL com o IP da sua máquina na rede
// (ex.: http://192.168.0.10:5000). Veja mobile/.env.example.
export const API_ORIGIN = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

const api = axios.create({ // eslint-disable-line import/no-named-as-default-member
  baseURL: `${API_ORIGIN}/api`,
  headers: { 'Content-Type': 'application/json' },
  timeout: 20000,
});

let unauthorizedHandler = null;
let subscriptionBlockedHandler = null;
let planFeatureRequiredHandler = null;

export const setUnauthorizedHandler = (handler) => { unauthorizedHandler = handler; };
export const setSubscriptionBlockedHandler = (handler) => { subscriptionBlockedHandler = handler; };
export const setPlanFeatureRequiredHandler = (handler) => { planFeatureRequiredHandler = handler; };

api.interceptors.request.use(async (config) => {
  const token = await storage.get(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err.response?.status;
    const errorCode = err.response?.data?.errors?.[0];
    if (status === 403 && errorCode === 'ACTIVE_SUBSCRIPTION_REQUIRED') {
      subscriptionBlockedHandler?.(err.response?.data?.message || 'Este recurso exige assinatura ativa.');
    }
    // Recurso fora do plano atual (ex.: chat no Essencial): oferece upgrade para o Pro.
    if (status === 403 && errorCode === 'PLAN_FEATURE_REQUIRED') {
      planFeatureRequiredHandler?.({ message: err.response?.data?.message, feature: err.response?.data?.errors?.[1] });
    }
    if (status === 401) unauthorizedHandler?.();
    return Promise.reject(err);
  }
);

// Imagens enviadas pelo backend podem vir com caminho relativo (/uploads/...).
export function resolveMediaUrl(url) {
  if (!url) return null;
  // Em desenvolvimento o armazenamento local devolve "https://localhost:5001/uploads/...",
  // que o celular não alcança: usa o mesmo endereço da API, mantendo o caminho.
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)$/i.exec(url);
  if (local) return `${API_ORIGIN}${local[3]}`;
  if (/^(https?:|data:|file:|blob:)/i.test(url)) return url;
  return `${API_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function apiErrorMessage(err, fallback = 'Algo deu errado. Tente novamente.') {
  if (!err?.response) return 'Não foi possível conectar ao servidor. Verifique sua conexão.';
  return err.response?.data?.message || fallback;
}

export default api;
