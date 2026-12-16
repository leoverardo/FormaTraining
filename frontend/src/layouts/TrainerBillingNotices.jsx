import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { trainerService } from '../services/trainerService';
import { PLAN_FEATURE_REQUIRED_EVENT, formatDate } from '../services/billingService';
import { Modal } from '../components/ui/Modal';
import { Button } from '../components/ui/Button';

/** Banner fixo de pagamento pendente (carência) e modal de upgrade quando a API responde PLAN_FEATURE_REQUIRED. */
export function TrainerBillingNotices() {
  const navigate = useNavigate();
  const [sub, setSub] = useState(null);
  const [upgrade, setUpgrade] = useState(null);

  useEffect(() => {
    trainerService.getSubscription().then(r => setSub(r.data?.data || null)).catch(() => setSub(null));
  }, []);

  useEffect(() => {
    const onRequired = (event) => setUpgrade(event.detail || { message: 'Este recurso está disponível no plano Pro.' });
    window.addEventListener(PLAN_FEATURE_REQUIRED_EVENT, onRequired);
    return () => window.removeEventListener(PLAN_FEATURE_REQUIRED_EVENT, onRequired);
  }, []);

  const pastDue = sub?.effectiveStatus === 'PastDue';

  return (
    <>
      {pastDue && (
        <div role="alert" className="mb-4 flex items-center gap-2 rounded-xl border border-[var(--status-warning-text)] bg-[var(--status-warning-bg)] px-4 py-3 text-sm text-[var(--status-warning-text)]">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>Pagamento pendente — regularize até {formatDate(sub.graceEndsAt)}.</span>
          <Link to="/trainer/subscription" className="ml-auto font-semibold underline">Ver assinatura</Link>
        </div>
      )}
      <Modal open={!!upgrade} onClose={() => setUpgrade(null)} title="Recurso do plano Pro" size="sm">
        <p className="text-sm text-gray-600 mb-6">{upgrade?.message || 'Este recurso está disponível no plano Pro.'} Com o Pro você tem alunos ilimitados, página pública, Explore, leads, chat, agenda e gamificação.</p>
        <div className="flex gap-3 justify-end">
          <Button variant="secondary" onClick={() => setUpgrade(null)}>Agora não</Button>
          <Button onClick={() => { setUpgrade(null); navigate('/trainer/subscription'); }}>Ver planos</Button>
        </div>
      </Modal>
    </>
  );
}
