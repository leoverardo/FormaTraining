import api from './api';

export const billingService = {
  getPublicPlans: () => api.get('/public/plans'),
  getFounderOffer: () => api.get('/public/plans/founder'),
  getBillingConfig: () => api.get('/public/billing-config'),
  cancelSubscription: () => api.post('/trainer/subscription/cancel'),
  undoCancel: () => api.post('/trainer/subscription/undo-cancel'),
  schedulePlanChange: (platformPlanId) => api.post('/trainer/subscription/change-plan', { platformPlanId }),
  cancelPlanChange: () => api.delete('/trainer/subscription/change-plan'),
};

export const PLAN_FEATURE_REQUIRED_EVENT = 'upcoach:plan-feature-required';

export const cycleLabels = { Monthly: 'Mensal', Quarterly: 'Trimestral', Semiannual: 'Semestral', Yearly: 'Anual' };
export const cycleValues = { Monthly: 1, Quarterly: 2, Semiannual: 3, Yearly: 4 };

export const formatCents = (cents) => `R$ ${((cents || 0) / 100).toFixed(2).replace('.', ',')}`;

export const formatDate = (value) => (value ? new Date(value).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '');

export const featureLabels = {
  STUDENTS: 'Gestão de alunos',
  EXERCISES: 'Biblioteca de exercícios',
  WORKOUTS: 'Treinos',
  WORKOUT_EXECUTION: 'Execução de treino pelo aluno',
  PROGRESS: 'Progresso e evolução',
  CHECKIN: 'Check-in',
  HABITS_NUTRITION: 'Hábitos e nutrição',
  PUBLIC_PAGE: 'Página pública',
  EXPLORE_LISTING: 'Listagem no Explore',
  LEADS: 'Captação de leads',
  CHAT: 'Chat com alunos',
  SCHEDULE: 'Agenda de atendimentos',
  GAMIFICATION: 'Gamificação',
  POSTS_FEED: 'Posts e feed',
};
