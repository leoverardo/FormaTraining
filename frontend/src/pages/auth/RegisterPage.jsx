import { ThemeToggle } from '../../components/ui/ThemeToggle';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { onboardingService } from '../../services/onboardingService';
import { billingService, cycleLabels, cycleValues, formatCents as formatMoney, featureLabels } from '../../services/billingService';
import { useToast } from '../../components/ui/Toast';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { BrandLogo } from '../../components/brand/BrandLogo';
import { BRAND_ASSETS } from '../../components/brand/brandAssets';
import { CheckCircle, CreditCard, MapPin, User, Briefcase, Zap } from 'lucide-react';

const STEPS = [
  { id: 1, label: 'Dados pessoais', icon: User },
  { id: 2, label: 'Profissional', icon: Briefcase },
  { id: 3, label: 'Endereco', icon: MapPin },
  { id: 4, label: 'Plano', icon: CreditCard },
  { id: 5, label: 'Pagamento', icon: Zap }
];

const cycleBadges = { Monthly: '', Quarterly: '10% OFF', Semiannual: '15% OFF', Yearly: '20% OFF - Maior economia' };
const planTaglines = { ESSENCIAL: 'Para organizar alunos e treinos', PRO: 'Para crescer e captar alunos', PRO_FUNDADOR: 'Tudo do Pro, preço de fundador' };
const findOption = (plan, cycle) => plan?.options?.find(o => o.billingCycleName === cycle) || null;

export function RegisterPage() {
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const requestedPlan = (searchParams.get('plan') || '').toLowerCase();
  const [step, setStep] = useState(1);
  const [couponsEnabled, setCouponsEnabled] = useState(false);
  const [founder, setFounder] = useState(null);
  const [onboardingId, setOnboardingId] = useState(null);
  const [plans, setPlans] = useState([]);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [selectedPrice, setSelectedPrice] = useState(null);
  const [billingCycle, setBillingCycle] = useState('Monthly');
  const [loading, setLoading] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState(null);
  const [pricing, setPricing] = useState(null);

  const [personal, setPersonal] = useState({ fullName: '', email: '', phone: '', cpf: '', birthDate: '', acceptPrivacyPolicy: false, acceptTermsOfUse: false });
  const [professional, setProfessional] = useState({ brandName: '', cref: '', bio: '', specialties: '', instagram: '', profilePhotoUrl: '', logoUrl: '', primaryColor: '#6366f1', secondaryColor: '#a855f7' });
  const [address, setAddress] = useState({ zipCode: '', street: '', addressNumber: '', complement: '', neighborhood: '', city: '', state: '' });

  useEffect(() => {
    billingService.getBillingConfig().then(r => setCouponsEnabled(!!r.data?.data?.couponsEnabled)).catch(() => setCouponsEnabled(false));
    const loadPublic = billingService.getPublicPlans().then(r => r.data?.data || []);
    if (requestedPlan === 'fundador') {
      Promise.all([billingService.getFounderOffer().then(r => r.data?.data).catch(() => null), loadPublic.catch(() => [])])
        .then(([offer, publicPlans]) => {
          setFounder(offer || { available: false });
          if (offer?.available && offer.plan) {
            setPlans([offer.plan]);
            setSelectedPlan(offer.plan);
            setSelectedPrice(findOption(offer.plan, 'Monthly'));
          } else {
            setPlans(publicPlans);
            const pro = publicPlans.find(p => p.code === 'PRO');
            if (pro) { setSelectedPlan(pro); setSelectedPrice(findOption(pro, 'Monthly')); }
          }
        });
      return;
    }
    loadPublic.then(publicPlans => {
      setPlans(publicPlans);
      const wanted = publicPlans.find(p => p.code.toLowerCase() === requestedPlan);
      if (wanted) { setSelectedPlan(wanted); setSelectedPrice(findOption(wanted, 'Monthly')); }
    }).catch(() => toast('Não foi possível carregar os planos.', 'error'));
  }, [requestedPlan]); // eslint-disable-line react-hooks/exhaustive-deps

  const founderMode = founder?.available === true;

  useEffect(() => {
    const plan = plans.find(p => p.id === selectedPlan?.id) || null;
    const price = findOption(plan, billingCycle);
    setSelectedPlan(plan);
    setSelectedPrice(price);
    setPricing(null);
    setAppliedCouponCode(null);
    setCouponCode('');
  }, [billingCycle]); // eslint-disable-line react-hooks/exhaustive-deps

  // Valores vindos do backend (fonte da verdade); o front não calcula preço.
  const baseBreakdown = useMemo(() => {
    if (!selectedPrice) return null;
    return {
      cycleBaseAmountInCents: selectedPrice.baseAmountInCents,
      cycleDiscountAmountInCents: selectedPrice.baseAmountInCents - selectedPrice.finalAmountInCents,
      subtotalAfterCycleDiscountInCents: selectedPrice.finalAmountInCents,
      couponDiscountAmountInCents: 0,
      finalAmountInCents: selectedPrice.finalAmountInCents
    };
  }, [selectedPrice]);

  const effectivePricing = pricing || baseBreakdown;

  const handlePersonal = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await onboardingService.start({ fullName: personal.fullName, email: personal.email, phone: personal.phone, cpf: personal.cpf, birthDate: personal.birthDate || null, acceptPrivacyPolicy: personal.acceptPrivacyPolicy, acceptTermsOfUse: personal.acceptTermsOfUse });
      setOnboardingId(res.data.data.id);
      setStep(2);
    } catch (err) {
      toast(err.response?.data?.message || 'Erro ao iniciar cadastro', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleProfessional = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onboardingService.updateProfessional(onboardingId, professional);
      setStep(3);
    } catch (err) {
      toast(err.response?.data?.message || 'Erro ao salvar dados profissionais', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleAddress = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onboardingService.updateAddress(onboardingId, address);
      setStep(4);
    } catch (err) {
      toast(err.response?.data?.message || 'Erro ao salvar endereco', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectPlan = async () => {
    if (!selectedPlan || !selectedPrice) {
      toast('Selecione um plano disponivel para contratacao.', 'error');
      return;
    }
    setLoading(true);
    try {
      await onboardingService.selectPlan(onboardingId, {
        platformPlanId: selectedPlan.id,
        platformPlanPriceId: selectedPrice.platformPlanPriceId || null,
        billingCycle: cycleValues[billingCycle]
      });
      setStep(5);
    } catch (err) {
      toast(err.response?.data?.message || 'Erro ao selecionar plano', 'error');
    } finally {
      setLoading(false);
    }
  };

  const applyCoupon = async () => {
    if (!couponCode.trim()) {
      toast('Informe um cupom para aplicar.', 'error');
      return;
    }
    setLoading(true);
    try {
      const res = await onboardingService.validateCoupon(onboardingId, { couponCode: couponCode.trim() });
      const data = res.data?.data;
      if (data?.isValid) {
        setPricing(data);
        setAppliedCouponCode(data.couponCode || couponCode.trim().toUpperCase());
        toast('Cupom aplicado com sucesso.');
      } else {
        setPricing(baseBreakdown);
        setAppliedCouponCode(null);
        toast(data?.message || 'Cupom invalido.', 'error');
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Cupom invalido.';
      setAppliedCouponCode(null);
      setPricing(baseBreakdown);
      toast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const removeCoupon = () => {
    setCouponCode('');
    setAppliedCouponCode(null);
    setPricing(baseBreakdown);
    toast('Cupom removido.');
  };

  const handlePayment = async () => {
    setLoading(true);
    try {
      const res = await onboardingService.createCheckout(onboardingId, { couponCode: couponsEnabled ? appliedCouponCode || null : null });
      localStorage.setItem('onboarding_payment_pending_id', onboardingId);
      localStorage.setItem('onboarding_payment_checkout_url', res.data?.data?.checkoutUrl || '');
      const url = res.data?.data?.checkoutUrl;
      if (!url) throw new Error('Checkout sem URL.');
      toast('Redirecionando para pagamento seguro...');
      window.location.href = url;
    } catch (err) {
      toast(err.response?.data?.message || 'Erro ao gerar checkout', 'error');
    } finally {
      setLoading(false);
    }
  };

  const StepIndicator = () => (
    <div className="flex items-center justify-center gap-2 mb-8 flex-wrap">
      {STEPS.map((s, i) => {
        const Icon = s.icon;
        const active = s.id === step;
        const done = s.id < step;
        return (
          <div key={s.id} className="flex items-center gap-2">
            <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all ${active ? 'bg-[var(--primary-strong)] text-white' : done ? 'bg-[var(--status-success-bg)] text-[var(--status-success-text)]' : 'bg-[var(--surface-subtle)] text-gray-400'}`}>
              {done ? <CheckCircle size={12} /> : <Icon size={12} />}
              <span className="hidden sm:inline">{s.label}</span>
            </div>
            {i < STEPS.length - 1 && <div className={`w-4 h-0.5 ${done ? 'bg-emerald-400' : 'bg-[var(--surface-control)]'}`} />}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--surface-muted)] flex items-center justify-center p-4 pt-20 pb-12">
      <ThemeToggle className="fixed top-4 right-4 z-40 border border-[var(--border)] bg-[var(--surface)]" />
      <div className="w-full max-w-lg">
        <div className="text-center mb-6">
          <div className="flex justify-center">
            <BrandLogo size="md" />
          </div>
          <p className="text-gray-500 text-sm mt-2">Cadastro de personal trainer</p>
        </div>

        <div className="ds-card overflow-hidden">
          <img src={BRAND_ASSETS.secondaryCover} width={1672} height={941}
            alt="UpCoach — Mais alunos, melhores resultados. Capa secundária de boas-vindas ao cadastro."
            className="block h-auto w-full" />
          <div className="p-6 sm:p-8">
          <StepIndicator />

          {step === 1 && (
            <form onSubmit={handlePersonal} className="space-y-4">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Dados pessoais</h2>
              <Input label="Nome completo" value={personal.fullName} onChange={e => setPersonal(p => ({ ...p, fullName: e.target.value }))} required />
              <Input label="E-mail" type="email" value={personal.email} onChange={e => setPersonal(p => ({ ...p, email: e.target.value }))} required />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input label="Telefone" value={personal.phone} onChange={e => setPersonal(p => ({ ...p, phone: e.target.value }))} />
                <Input label="CPF" value={personal.cpf} onChange={e => setPersonal(p => ({ ...p, cpf: e.target.value }))} />
              </div>
              <Input label="Data de nascimento (opcional)" type="date" value={personal.birthDate} onChange={e => setPersonal(p => ({ ...p, birthDate: e.target.value }))} />
              <label className="block text-xs"><input type="checkbox" checked={personal.acceptTermsOfUse} onChange={e => setPersonal(p => ({ ...p, acceptTermsOfUse: e.target.checked }))} /> Li e concordo com os <Link to="/terms-of-use" className="text-[var(--link)]">Termos de Uso</Link>.</label>
              <label className="block text-xs"><input type="checkbox" checked={personal.acceptPrivacyPolicy} onChange={e => setPersonal(p => ({ ...p, acceptPrivacyPolicy: e.target.checked }))} /> Li e concordo com a <Link to="/privacy-policy" className="text-[var(--link)]">Politica de Privacidade</Link>.</label>
              <Button type="submit" loading={loading} className="w-full">Continuar</Button>
              <p className="text-center text-sm text-gray-500">Ja tem conta? <Link to="/login" className="text-[var(--link)] font-medium">Entrar</Link></p>
            </form>
          )}

          {step === 2 && (
            <form onSubmit={handleProfessional} className="space-y-4">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Dados profissionais</h2>
              <Input label="Nome da marca / consultoria" value={professional.brandName} onChange={e => setProfessional(p => ({ ...p, brandName: e.target.value }))} required />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input label="CREF (opcional)" value={professional.cref} onChange={e => setProfessional(p => ({ ...p, cref: e.target.value }))} />
                <Input label="Instagram (opcional)" value={professional.instagram} onChange={e => setProfessional(p => ({ ...p, instagram: e.target.value }))} />
              </div>
              <div className="flex gap-3">
                <Button variant="secondary" type="button" onClick={() => setStep(1)} className="flex-1">Voltar</Button>
                <Button type="submit" loading={loading} className="flex-1">Continuar</Button>
              </div>
            </form>
          )}

          {step === 3 && (
            <form onSubmit={handleAddress} className="space-y-4">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Endereco (opcional)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input label="CEP" value={address.zipCode} onChange={e => setAddress(p => ({ ...p, zipCode: e.target.value }))} />
                <Input label="Estado" value={address.state} onChange={e => setAddress(p => ({ ...p, state: e.target.value }))} maxLength={2} />
              </div>
              <Input label="Cidade" value={address.city} onChange={e => setAddress(p => ({ ...p, city: e.target.value }))} />
              <Input label="Rua / Logradouro" value={address.street} onChange={e => setAddress(p => ({ ...p, street: e.target.value }))} />
              <div className="flex gap-3">
                <Button variant="secondary" type="button" onClick={() => setStep(2)} className="flex-1">Voltar</Button>
                <Button type="submit" loading={loading} className="flex-1">Continuar</Button>
              </div>
            </form>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-gray-900 mb-2">{founderMode ? 'Oferta Fundador' : 'Escolha seu plano'}</h2>
              {founder && !founderMode && (
                <div className="rounded-2xl border border-[var(--status-warning-text)] bg-[var(--status-warning-bg)] p-3 text-sm text-[var(--status-warning-text)]">
                  As vagas da oferta Fundador foram encerradas. Você ainda pode assinar o Pro.
                </div>
              )}
              {founderMode && (
                <p className="text-sm text-gray-600">Restam <strong>{founder.remainingSlots}</strong> de {founder.totalSlots} vagas. Cobrança mensal.</p>
              )}
              {!founderMode && (
                <div className="grid grid-cols-2 gap-2">
                  {Object.keys(cycleLabels).map(c => (
                    <button key={c} type="button" onClick={() => setBillingCycle(c)} className={`py-2 text-xs font-medium rounded-lg border ${billingCycle === c ? 'bg-[var(--primary-strong)] text-white border-[var(--primary)]' : 'text-gray-600 border-gray-300'}`}>
                      {cycleLabels[c]} {cycleBadges[c] ? `- ${cycleBadges[c]}` : ''}
                    </button>
                  ))}
                </div>
              )}

              <div className="space-y-3">
                {plans.length === 0 && <p className="text-sm text-gray-500">Nenhum plano disponível no momento.</p>}
                {plans.map(plan => {
                  const option = findOption(plan, billingCycle);
                  const isSelected = selectedPlan?.id === plan.id;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      disabled={!option}
                      onClick={() => { setSelectedPlan(plan); setSelectedPrice(option); setPricing(null); setAppliedCouponCode(null); setCouponCode(''); }}
                      className={`w-full text-left border-2 rounded-2xl p-4 transition-all ${isSelected ? 'border-[var(--primary)] bg-[var(--primary-soft)]' : 'border-gray-200 hover:border-[var(--primary)]'} ${!option ? 'opacity-60 cursor-not-allowed' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-semibold text-gray-900">{plan.name}</p>
                            {plan.isRecommended ? <span className="text-[10px] font-semibold text-[var(--link)] bg-[var(--primary-soft)] px-2 py-0.5 rounded-full">Recomendado</span> : null}
                          </div>
                          <p className="text-xs text-gray-500 mt-0.5">{planTaglines[plan.code] || plan.description}</p>
                          <p className="text-xs text-gray-500 mt-1">{plan.hasUnlimitedStudents ? 'Alunos ilimitados' : `Até ${plan.maxActiveStudents} alunos ativos`}</p>
                          {plan.code === 'ESSENCIAL' && <p className="text-xs text-gray-400 mt-1">Sem página pública, Explore, leads, chat, agenda e gamificação.</p>}
                          {plan.code !== 'ESSENCIAL' && plan.features?.length > 0 && <p className="text-xs text-gray-400 mt-1">{plan.features.filter(f => ['PUBLIC_PAGE', 'LEADS', 'CHAT', 'SCHEDULE'].includes(f)).map(f => featureLabels[f]).join(' · ')}</p>}
                        </div>
                        <div className="text-right shrink-0">
                          {option ? (
                            <>
                              <p className="text-xl font-semibold text-[var(--link)]">{formatMoney(option.finalAmountInCents)}</p>
                              <p className="text-xs text-gray-400">/{cycleLabels[billingCycle].toLowerCase()}</p>
                              {billingCycle !== 'Monthly' && <p className="text-xs text-[var(--status-success-text)]">equivale a {formatMoney(option.monthlyEquivalentInCents)}/mês</p>}
                            </>
                          ) : <p className="text-sm text-gray-400">Indisponível neste ciclo</p>}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-3">
                <Button variant="secondary" type="button" onClick={() => setStep(3)} className="flex-1">Voltar</Button>
                <Button onClick={handleSelectPlan} loading={loading} disabled={!selectedPlan || !selectedPrice} className="flex-1">Continuar</Button>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-5">
              <h2 className="text-lg font-semibold text-gray-900">Finalizar contratacao</h2>

              <div className="bg-[var(--primary-soft)] border border-[var(--primary-soft)] rounded-2xl p-4 text-sm space-y-2">
                <div className="flex justify-between"><span>Preco cheio do ciclo</span><span>{formatMoney(effectivePricing?.cycleBaseAmountInCents || 0)}</span></div>
                <div className="flex justify-between text-[var(--status-success-text)]"><span>Desconto do ciclo</span><span>- {formatMoney(effectivePricing?.cycleDiscountAmountInCents || 0)}</span></div>
                <div className="flex justify-between"><span>Subtotal</span><span>{formatMoney(effectivePricing?.subtotalAfterCycleDiscountInCents || 0)}</span></div>
                {couponsEnabled && <div className="flex justify-between text-[var(--status-success-text)]"><span>Desconto do cupom</span><span>- {formatMoney(effectivePricing?.couponDiscountAmountInCents || 0)}</span></div>}
                <div className="flex justify-between font-semibold text-base"><span>Total final</span><span>{formatMoney(effectivePricing?.finalAmountInCents || 0)}</span></div>
              </div>

              {couponsEnabled && <div className="space-y-2">
                <Input label="Cupom de desconto (opcional)" value={couponCode} onChange={e => setCouponCode(e.target.value)} />
                <div className="flex gap-2">
                  <Button type="button" size="sm" onClick={applyCoupon} loading={loading}>Aplicar</Button>
                  {appliedCouponCode && <Button type="button" size="sm" variant="secondary" onClick={removeCoupon}>Remover</Button>}
                </div>
                {appliedCouponCode && <p className="text-xs text-[var(--status-success-text)]">Cupom aplicado com sucesso.</p>}
              </div>}

              <p className="text-xs text-gray-500">Voce sera redirecionado para pagamento seguro. A conta sera liberada apos confirmacao do pagamento.</p>

              <div className="flex gap-3">
                <Button variant="secondary" type="button" onClick={() => setStep(4)} className="flex-1">Voltar</Button>
                <Button onClick={handlePayment} loading={loading} disabled={loading} className="flex-1">Continuar para pagamento</Button>
              </div>
            </div>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}
