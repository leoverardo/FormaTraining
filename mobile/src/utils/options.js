// Opções compartilhadas entre telas (mesmos valores do backend/web).
export const levelOptions = [
  { value: 1, label: 'Iniciante', apiValue: 'Beginner', badge: 'success' },
  { value: 2, label: 'Intermediário', apiValue: 'Intermediate', badge: 'warning' },
  { value: 3, label: 'Avançado', apiValue: 'Advanced', badge: 'danger' },
];

export const levelFromApi = (level) => levelOptions.find((o) => o.apiValue === level || o.value === level) || levelOptions[0];

export const muscleOptions = ['Peito', 'Costas', 'Ombros', 'Bracos', 'Pernas', 'Core', 'Gluteos', 'Panturrilhas'];

export const weekDays = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export const normalized = (v) => String(v || '').toLowerCase().trim();

export const money = (v) => (v == null ? '-' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
