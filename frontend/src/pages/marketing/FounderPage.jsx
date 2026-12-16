import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { BrandLogo } from '../../components/brand/BrandLogo';
import { ThemeToggle } from '../../components/ui/ThemeToggle';
import { billingService, formatCents } from '../../services/billingService';
import './marketing.css';

const perks = ['Alunos ilimitados', 'Página pública, Explore e leads', 'Chat, agenda e gamificação', 'Treinos, check-in, evolução e hábitos'];

/** Oferta Fundador: rota não listada (/fundador). As vagas são controladas pelo backend. */
export function FounderPage() {
  const [offer, setOffer] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    billingService.getFounderOffer().then(r => setOffer(r.data?.data || null)).catch(() => setFailed(true));
  }, []);

  const monthly = offer?.plan?.options?.find(o => o.billingCycleName === 'Monthly');
  const proMonthly = offer?.fallback?.options?.find(o => o.billingCycleName === 'Monthly');

  return (
    <div className="gallery-landing" data-motion="reduced">
      <header className="gallery-nav"><div className="gallery-shell">
        <Link to="/landing" aria-label="UpCoach — início"><BrandLogo size="sm" /></Link>
        <div className="gallery-nav-actions"><Link to="/login">Entrar</Link><ThemeToggle /></div>
      </div></header>
      <main>
        <section className="gallery-section gallery-center"><div className="gallery-shell">
          <p className="gallery-eyebrow">Oferta Fundador</p>
          {!offer && !failed && <p className="gallery-copy">Carregando oferta…</p>}
          {failed && <p className="gallery-copy">Não foi possível carregar a oferta agora. Tente novamente em instantes.</p>}
          {offer?.available && monthly && (
            <>
              <h1>Tudo do Pro.<br /><span>Por {formatCents(monthly.finalAmountInCents)}/mês.</span></h1>
              <p className="gallery-copy">Preço de fundador para os primeiros {offer.totalSlots} personais. Restam <strong>{offer.remainingSlots}</strong> vagas.</p>
              <ul className="gallery-checks" style={{ justifyContent: 'center' }}>{perks.map(p => <li key={p}><Check size={18} />{p}</li>)}</ul>
              <div className="gallery-actions" style={{ justifyContent: 'center' }}><Link to="/register?plan=fundador" className="gallery-button">Garantir minha vaga <ArrowRight size={15} /></Link></div>
              <p className="gallery-footnote">Cobrança mensal recorrente. Cancele quando quiser; o acesso continua até o fim do período pago.</p>
            </>
          )}
          {offer && !offer.available && (
            <>
              <h1>Vagas encerradas.</h1>
              <p className="gallery-copy">As vagas da oferta Fundador acabaram. Você pode assinar o Pro{proMonthly ? ` por ${formatCents(proMonthly.finalAmountInCents)}/mês` : ''}, com todos os recursos.</p>
              <div className="gallery-actions" style={{ justifyContent: 'center' }}><Link to="/register?plan=pro" className="gallery-button">Assinar o Pro <ArrowRight size={15} /></Link></div>
            </>
          )}
        </div></section>
      </main>
    </div>
  );
}
