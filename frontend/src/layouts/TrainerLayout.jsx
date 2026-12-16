import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Users, Dumbbell, ClipboardList, CalendarDays,
  FileText, CreditCard, User, BarChart2, Globe, Library, Inbox, MessageCircle, ShoppingBag
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { AppShell } from './AppShell';
import { TrainerBillingNotices } from './TrainerBillingNotices';
import { billingService } from '../services/billingService';

const groups = [
  {
    label: 'Visao geral',
    items: [
      { to: '/trainer', icon: LayoutDashboard, label: 'Dashboard', end: true },
      { to: '/trainer/reports', icon: BarChart2, label: 'Relatorios' },
    ],
  },
  {
    label: 'Alunos',
    items: [{ to: '/trainer/students', icon: Users, label: 'Alunos' }],
  },
  {
    label: 'Conteudo',
    items: [
      { to: '/trainer/exercises', icon: Dumbbell, label: 'Meus Exercicios' },
      { to: '/trainer/workouts', icon: ClipboardList, label: 'Treinos' },
      { to: '/trainer/library', icon: Library, label: 'Biblioteca Base' },
      { to: '/trainer/schedule', icon: CalendarDays, label: 'Rotina Semanal' },
      { to: '/trainer/appointments', icon: CalendarDays, label: 'Compromissos' },
      { to: '/trainer/posts', icon: FileText, label: 'Conteudos' },
      { to: '/trainer/messages', icon: MessageCircle, label: 'Mensagens' },
    ],
  },
  {
    label: 'Conta',
    items: [
      { to: '/trainer/public-page', icon: Globe, label: 'Pagina Publica' },
      { to: '/trainer/leads', icon: Inbox, label: 'Leads' },
      { to: '/trainer/sales', icon: ShoppingBag, label: 'Servicos e Vendas', requiresServiceSales: true },
      { to: '/trainer/subscription', icon: CreditCard, label: 'Assinatura' },
      { to: '/trainer/profile', icon: User, label: 'Meu Perfil' },
      { to: '/trainer/privacy', icon: User, label: 'Privacidade e Dados' },
    ],
  },
];

export function TrainerLayout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const handleLogout = () => { logout(); navigate('/login'); };
  const [serviceSalesEnabled, setServiceSalesEnabled] = useState(false);

  useEffect(() => {
    billingService.getBillingConfig().then(r => setServiceSalesEnabled(!!r.data?.data?.serviceSalesEnabled)).catch(() => setServiceSalesEnabled(false));
  }, []);

  // Vendas B2C desligadas (ServiceSales:Enabled=false): o menu some.
  const visibleGroups = groups.map(g => ({ ...g, items: g.items.filter(i => !i.requiresServiceSales || serviceSalesEnabled) }));

  return (
    <AppShell
      user={user}
      groups={visibleGroups}
      onLogout={handleLogout}
      roleLabel="Trainer"
    >
      <TrainerBillingNotices />
      {children}
    </AppShell>
  );
}

