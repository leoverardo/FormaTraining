import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Badge, Button, Card, Chips, Divider, Input, Notice, Row, Screen, Section, Txt } from '../components/ui';
import { LegalConsents } from '../components/LegalConsents';
import { onboardingService } from '../services/onboardingService';
import {
  billingService, cycleLabels, cycleOptions, cycleValues, featureLabels, findOption, formatCents as brl, planTaglines,
} from '../services/billingService';
import { apiErrorMessage } from '../services/api';
import { ONBOARDING_KEY, storage } from '../services/storage';
import { useTheme } from '../theme/theme';
import { showAlert } from '../utils/alert';
import { DateField } from '../components/DateField';
import { canPurchasePlatformPlan, SITE_ONLY_MESSAGE } from '../utils/billing';

const STEPS = ['Dados', 'Profissional', 'Endereço', 'Plano', 'Pagamento'];
const PRO_HIGHLIGHTS = ['PUBLIC_PAGE', 'LEADS', 'CHAT', 'SCHEDULE'];

/** Cadastro de personal trainer (onboarding em 5 etapas, igual ao site). */
function StepNav({ step, loading, onBack, onNext, nextLabel = 'Continuar', disabled }) {
  return (
    <Row style={{ flexWrap: 'nowrap' }}>
      {step > 1 ? <Button title="Voltar" variant="secondary" style={{ flex: 1 }} onPress={onBack} /> : null}
      <Button title={nextLabel} style={{ flex: 1 }} loading={loading} disabled={disabled} onPress={onNext} />
    </Row>
  );
}

function TrainerRegisterScreenFlow() {
  const t = useTheme();
  // ?plan=essencial|pro|fundador (links do site e da página /fundador).
  const params = useLocalSearchParams();
  const requestedPlan = String(params.plan || '').toLowerCase();
  const [step, setStep] = useState(1);
  const [onboardingId, setOnboardingId] = useState(null);
  const [plans, setPlans] = useState([]);
  const [plansLoaded, setPlansLoaded] = useState(false);
  const [founder, setFounder] = useState(null);
  const [couponsEnabled, setCouponsEnabled] = useState(false);
  const [planId, setPlanId] = useState(null);
  const [cycle, setCycle] = useState('Monthly');
  const [coupon, setCoupon] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [pricing, setPricing] = useState(null);
  const [loading, setLoading] = useState(false);

  const [personal, setPersonal] = useState({ fullName: '', email: '', phone: '', cpf: '', birthDate: '', acceptPrivacyPolicy: false, acceptTermsOfUse: false });
  const [professional, setProfessional] = useState({ brandName: '', cref: '', bio: '', specialties: '', instagram: '', profilePhotoUrl: '', logoUrl: '', primaryColor: '#6366f1', secondaryColor: '#a855f7' });
  const [address, setAddress] = useState({ zipCode: '', street: '', addressNumber: '', complement: '', neighborhood: '', city: '', state: '' });

  useEffect(() => {
    let alive = true;
    billingService.getBillingConfig()
      .then((r) => { if (alive) setCouponsEnabled(!!r.data?.data?.couponsEnabled); })
      .catch(() => { if (alive) setCouponsEnabled(false); });
    const loadPublic = billingService.getPublicPlans().then((r) => r.data?.data || []);

    const done = (list, preselect) => {
      if (!alive) return;
      setPlans(list);
      setPlanId(preselect?.id || null);
      setCycle('Monthly');
      setPlansLoaded(true);
    };

    if (requestedPlan === 'fundador') {
      // Oferta Fundador: só o plano fundador, mensal. Sem vagas, cai para os planos públicos com o Pro pré-selecionado.
      Promise.all([billingService.getFounderOffer().then((r) => r.data?.data).catch(() => null), loadPublic.catch(() => [])])
        .then(([offer, publicPlans]) => {
          if (!alive) return;
          setFounder(offer || { available: false });
          if (offer?.available && offer.plan) done([offer.plan], offer.plan);
          else done(publicPlans, publicPlans.find((p) => p.code === 'PRO'));
        });
    } else {
      loadPublic
        .then((publicPlans) => done(publicPlans, publicPlans.find((p) => p.code.toLowerCase() === requestedPlan)))
        .catch(() => {
          if (!alive) return;
          setPlansLoaded(true);
          showAlert('Cadastro', 'Não foi possível carregar os planos.');
        });
    }
    return () => { alive = false; };
  }, [requestedPlan]);

  const founderMode = founder?.available === true;
  const plan = plans.find((p) => p.id === planId) || null;
  const price = findOption(plan, cycle);

  // Valores vindos do backend (fonte da verdade); o app não calcula preço.
  const base = useMemo(() => {
    if (!price) return null;
    return {
      cycleBaseAmountInCents: price.baseAmountInCents,
      cycleDiscountAmountInCents: price.baseAmountInCents - price.finalAmountInCents,
      subtotalAfterCycleDiscountInCents: price.finalAmountInCents,
      couponDiscountAmountInCents: 0,
      finalAmountInCents: price.finalAmountInCents,
    };
  }, [price]);
  const summary = pricing || base;

  useEffect(() => { setPricing(null); setAppliedCoupon(null); setCoupon(''); }, [cycle, planId]);

  const run = async (fn, fallback) => {
    setLoading(true);
    try { await fn(); } catch (err) { showAlert('Cadastro', apiErrorMessage(err, err.message || fallback)); } finally { setLoading(false); }
  };

  const submitPersonal = () => {
    if (!personal.fullName.trim() || !personal.email.trim()) { showAlert('Cadastro', 'Informe nome e e-mail.'); return; }
    if (!personal.acceptTermsOfUse || !personal.acceptPrivacyPolicy) { showAlert('Cadastro', 'Aceite os Termos de Uso e a Política de Privacidade.'); return; }
    if (personal.birthDate && !/^\d{4}-\d{2}-\d{2}$/.test(personal.birthDate)) { showAlert('Cadastro', 'Data de nascimento inválida.'); return; }
    run(async () => {
      const r = await onboardingService.start({ ...personal, email: personal.email.trim(), birthDate: personal.birthDate || null });
      setOnboardingId(r.data.data.id);
      setStep(2);
    }, 'Erro ao iniciar cadastro.');
  };

  const submitProfessional = () => {
    if (!professional.brandName.trim()) { showAlert('Cadastro', 'Informe o nome da marca/consultoria.'); return; }
    run(async () => { await onboardingService.updateProfessional(onboardingId, professional); setStep(3); }, 'Erro ao salvar dados profissionais.');
  };

  const submitAddress = () => run(async () => { await onboardingService.updateAddress(onboardingId, address); setStep(4); }, 'Erro ao salvar endereço.');

  const submitPlan = () => {
    if (!plan || !price) { showAlert('Cadastro', 'Selecione um plano disponível.'); return; }
    run(async () => {
      await onboardingService.selectPlan(onboardingId, {
        platformPlanId: plan.id,
        platformPlanPriceId: price.platformPlanPriceId || null,
        billingCycle: cycleValues[cycle],
      });
      setStep(5);
    }, 'Erro ao selecionar plano.');
  };

  const applyCoupon = () => {
    if (!coupon.trim()) { showAlert('Cupom', 'Informe um cupom.'); return; }
    run(async () => {
      try {
        const r = await onboardingService.validateCoupon(onboardingId, { couponCode: coupon.trim() });
        const d = r.data?.data;
        if (d?.isValid) { setPricing(d); setAppliedCoupon(d.couponCode || coupon.trim().toUpperCase()); return; }
        setPricing(null); setAppliedCoupon(null);
        showAlert('Cupom', d?.message || 'Cupom inválido.');
      } catch (err) {
        setPricing(null); setAppliedCoupon(null);
        throw err;
      }
    }, 'Cupom inválido.');
  };

  const pay = () => run(async () => {
    const r = await onboardingService.createCheckout(onboardingId, { couponCode: couponsEnabled ? appliedCoupon || null : null });
    const url = r.data?.data?.checkoutUrl;
    if (!url) throw new Error('Checkout sem URL.');
    await storage.set(ONBOARDING_KEY, onboardingId);
    await WebBrowser.openBrowserAsync(url);
    router.replace({ pathname: '/pagamento', params: { onboardingId } });
  }, 'Erro ao gerar checkout.');

  const P = (setter, obj) => (field) => ({ value: obj[field], onChangeText: (v) => setter((p) => ({ ...p, [field]: v })) });
  const pp = P(setPersonal, personal);
  const pr = P(setProfessional, professional);
  const pa = P(setAddress, address);

  const navProps = { step, loading, onBack: () => setStep(step - 1) };

  const summaryRows = [
    ['Preço cheio do ciclo', summary?.cycleBaseAmountInCents],
    ['Desconto do ciclo', -(summary?.cycleDiscountAmountInCents || 0)],
    ['Subtotal', summary?.subtotalAfterCycleDiscountInCents],
  ];
  if (couponsEnabled) summaryRows.push(['Desconto do cupom', -(summary?.couponDiscountAmountInCents || 0)]);

  return (
    <Screen edges={[]}>
      <Row gap={4}>
        {STEPS.map((label, i) => (
          <Badge key={label} variant={i + 1 === step ? 'info' : i + 1 < step ? 'success' : 'gray'}>{`${i + 1}. ${label}`}</Badge>
        ))}
      </Row>

      {step === 1 ? (
        <Section title="Dados pessoais">
          <Input label="Nome completo" {...pp('fullName')} />
          <Input label="E-mail" autoCapitalize="none" keyboardType="email-address" {...pp('email')} />
          <Input label="Telefone" keyboardType="phone-pad" {...pp('phone')} />
          <Input label="CPF" keyboardType="number-pad" {...pp('cpf')} />
          <DateField label="Data de nascimento (opcional)" optional maximumDate={new Date()} value={personal.birthDate} onChange={(v) => setPersonal((p) => ({ ...p, birthDate: v }))} />
          <LegalConsents
            terms={personal.acceptTermsOfUse}
            privacy={personal.acceptPrivacyPolicy}
            onTerms={(v) => setPersonal((p) => ({ ...p, acceptTermsOfUse: v }))}
            onPrivacy={(v) => setPersonal((p) => ({ ...p, acceptPrivacyPolicy: v }))}
          />
          <StepNav {...navProps} onNext={submitPersonal} />
        </Section>
      ) : null}

      {step === 2 ? (
        <Section title="Dados profissionais">
          <Input label="Nome da marca / consultoria" {...pr('brandName')} />
          <Input label="Especialidades" placeholder="Hipertrofia, emagrecimento..." {...pr('specialties')} />
          <Input label="Bio" multiline {...pr('bio')} />
          <Input label="CREF (opcional)" {...pr('cref')} />
          <Input label="Instagram (opcional)" autoCapitalize="none" {...pr('instagram')} />
          <StepNav {...navProps} onNext={submitProfessional} />
        </Section>
      ) : null}

      {step === 3 ? (
        <Section title="Endereço (opcional)">
          <Row style={{ flexWrap: 'nowrap' }}>
            <View style={{ flex: 2 }}><Input label="CEP" keyboardType="number-pad" {...pa('zipCode')} /></View>
            <View style={{ flex: 1 }}><Input label="UF" maxLength={2} autoCapitalize="characters" {...pa('state')} /></View>
          </Row>
          <Input label="Cidade" {...pa('city')} />
          <Input label="Rua / Logradouro" {...pa('street')} />
          <StepNav {...navProps} onNext={submitAddress} />
        </Section>
      ) : null}

      {step === 4 ? (
        <Section title={founderMode ? 'Oferta Fundador' : 'Escolha seu plano'}>
          {founder && !founderMode ? <Notice>As vagas da oferta Fundador foram encerradas. Você ainda pode assinar o Pro.</Notice> : null}
          {founderMode ? <Txt variant="muted">{`Restam ${founder.remainingSlots} de ${founder.totalSlots} vagas. Cobrança mensal.`}</Txt> : null}
          {!founderMode ? <Chips options={cycleOptions} value={cycle} onChange={setCycle} /> : null}
          {!plansLoaded ? <Txt variant="muted">Carregando planos...</Txt> : null}
          {plansLoaded && plans.length === 0 ? <Txt variant="muted">Nenhum plano disponível no momento.</Txt> : null}
          {plans.map((p) => {
            const option = findOption(p, cycle);
            const selected = planId === p.id;
            const highlights = (p.features || []).filter((f) => PRO_HIGHLIGHTS.includes(f)).map((f) => featureLabels[f]);
            return (
              <Card
                key={p.id}
                onPress={option ? () => setPlanId(p.id) : undefined}
                style={{ gap: 4, borderWidth: 2, borderColor: selected ? t.primary : t.border, opacity: option ? 1 : 0.6 }}
              >
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="strong">{p.name}</Txt>
                  {p.isRecommended ? <Badge variant="info">Recomendado</Badge> : null}
                </Row>
                <Txt variant="small">{planTaglines[p.code] || p.description}</Txt>
                <Txt variant="small">{p.hasUnlimitedStudents ? 'Alunos ilimitados' : `Até ${p.maxActiveStudents} alunos ativos`}</Txt>
                {p.code === 'ESSENCIAL' ? <Txt variant="small">Sem página pública, Explore, leads, chat, agenda e gamificação.</Txt> : null}
                {p.code !== 'ESSENCIAL' && highlights.length ? <Txt variant="small">{highlights.join(' · ')}</Txt> : null}
                {option ? (
                  <>
                    <Txt variant="strong">{`${brl(option.finalAmountInCents)}/${cycleLabels[cycle].toLowerCase()}`}</Txt>
                    {cycle !== 'Monthly' ? <Txt variant="small">{`equivale a ${brl(option.monthlyEquivalentInCents)}/mês`}</Txt> : null}
                  </>
                ) : <Txt variant="small">Indisponível neste ciclo</Txt>}
              </Card>
            );
          })}
          <StepNav {...navProps} onNext={submitPlan} disabled={!plan || !price} />
        </Section>
      ) : null}

      {step === 5 ? (
        <Section title="Finalizar contratação">
          <Txt variant="muted">{plan?.name} · {cycleLabels[cycle]}</Txt>
          {summaryRows.map(([label, v]) => (
            <Row key={label} style={{ justifyContent: 'space-between' }}>
              <Txt variant="muted">{label}</Txt>
              <Txt>{v < 0 ? `- ${brl(-v)}` : brl(v)}</Txt>
            </Row>
          ))}
          <Divider />
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt variant="strong">Total</Txt>
            <Txt variant="strong">{brl(summary?.finalAmountInCents)}</Txt>
          </Row>
          {couponsEnabled ? (
            <>
              <Input label="Cupom de desconto (opcional)" autoCapitalize="characters" value={coupon} onChangeText={setCoupon} />
              <Row>
                <Button size="sm" title="Aplicar" loading={loading} onPress={applyCoupon} />
                {appliedCoupon ? <Button size="sm" variant="secondary" title="Remover" onPress={() => { setCoupon(''); setAppliedCoupon(null); setPricing(null); }} /> : null}
              </Row>
              {appliedCoupon ? <Notice variant="success">{`Cupom ${appliedCoupon} aplicado.`}</Notice> : null}
            </>
          ) : null}
          <Txt variant="small">Você será levado ao pagamento seguro. A conta é liberada após a confirmação.</Txt>
          <StepNav {...navProps} onNext={pay} nextLabel="Ir para pagamento" />
        </Section>
      ) : null}
    </Screen>
  );
}

/** Nos apps das lojas o cadastro pago de personal fica no site (ver utils/billing.js). */
export default function TrainerRegisterScreen() {
  if (canPurchasePlatformPlan) return <TrainerRegisterScreenFlow />;
  return (
    <Screen>
      <Notice variant="info">{`Cadastro de personal: ${SITE_ONLY_MESSAGE} Depois é só entrar no app com seu e-mail e senha.`}</Notice>
    </Screen>
  );
}
