export const formatDate = (value) => (value ? new Date(value).toLocaleDateString('pt-BR') : '');

// Datas de medição são datas de calendário: não deixar meia-noite UTC virar o dia anterior.
export const formatCalendarDate = (value) => (value ? new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR') : '');

export const formatDateTime = (value) => (value
  ? new Date(value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  : '');

export const formatDuration = (seconds) => {
  if (!seconds || seconds < 0) return '00:00';
  const mm = Math.floor(seconds / 60).toString().padStart(2, '0');
  const ss = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${mm}:${ss}`;
};

export const toNumberOrNull = (v) => {
  if (v === '' || v == null) return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isNaN(n) ? null : n;
};

export const todayIso = () => new Date().toISOString().split('T')[0];

export const appointmentTypeLabel = {
  PhysicalAssessment: 'Avaliação física',
  Consultation: 'Consulta',
  FollowUp: 'Acompanhamento',
  OnlineSession: 'Sessão online',
  InPersonSession: 'Sessão presencial',
  Other: 'Outro',
};

export const appointmentStatusLabel = {
  Scheduled: 'Agendado',
  Confirmed: 'Confirmado',
  Cancelled: 'Cancelado',
  Completed: 'Concluído',
};

export const appointmentStatusVariant = {
  Scheduled: 'info',
  Confirmed: 'success',
  Cancelled: 'danger',
  Completed: 'gray',
};

export const levelLabel = { Beginner: 'Iniciante', Intermediate: 'Intermediário', Advanced: 'Avançado' };
export const levelVariant = { Beginner: 'success', Intermediate: 'warning', Advanced: 'danger' };
