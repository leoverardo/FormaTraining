import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Badge, Button, Card, Chips, Divider, Input, Notice, Row, Screen, Section, Txt } from '../components/ui';
import { LegalConsents } from '../components/LegalConsents';
import { onboardingService } from '../services/onboardingService';
import { platformPlanService } from '../services/platformPlanService';
import { apiErrorMessage } from '../services/api';
import { ONBOARDING_KEY, storage } from '../services/storage';
import { useTheme } from '../theme/theme';
import { showAlert } from '../utils/alert';
import { DateField } from '../components/DateField';
import { canPurchasePlatformPlan, SITE_ONLY_MESSAGE } from '../utils/billing';

const STEPS = ['Dados', 'Profissional', 'Endereço', 'Plano', 'Pagamento'];
const cycles = [
  { value: 'Monthly', label: 'Mensal', code: 1, months: 1, off: 0 },
  { value: 'Quarterly', label: 'Trimestral -10%', code: 2, months: 3, off: 10 },
  { value: 'Semiannual', label: 'Semestral -15%', code: 3, months: 6, off: 15 },
  { value: 'Yearly', label: 'Anual -20%', code: 4, months: 12, off: 20 },
];
const brl = (cents) => `R$ ${((cents || 0) / 100).toFixed(2).replace('.', ',')}`;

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
  const [step, setStep] = useState(1);
  const [onboardingId, setOnboardingId] = useState(null);
  const [plans, setPlans] = useState([]);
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
    platformPlanService.getAll().then((r) => setPlans((r.data.data || []).filter((p) => p.active && p.isPublic))).catch(() => {});
  }, []);

  const plan = plans.find((p) => p.id === planId) || null;
  const price = plan?.prices?.find((p) => p.billingCycle === cycle) || null;
  const cycleCfg = cycles.find((c) => c.value === cycle);

  const base = useMemo(() => {
    if (!price) return null;
    const total = Math.round(price.price * 100);
    const monthly = cycleCfg.months > 1 ? Math.round((total / (1 - cycleCfg.off / 100)) / cycleCfg.months) : total;
    const full = monthly * cycleCfg.months;
    return { cycleBaseAmountInCents: full, cycleDiscountAmountInCents: full - total, subtotalAfterCycleDiscountInCents: total, couponDiscountAmountInCents: 0, finalAmountInCents: total };
  }, [price, cycleCfg]);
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
    if (!plan || !price || !plan.isAvailableForPurchase) { showAlert('Cadastro', 'Selecione um plano disponível.'); return; }
    run(async () => {
      await onboardingService.selectPlan(onboardingId, { platformPlanId: plan.id, platformPlanPriceId: price.id, billingCycle: cycleCfg.code });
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
    const r = await onboardingService.createCheckout(onboardingId, { couponCode: appliedCoupon || null });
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
        <Section title="Escolha seu plano">
          <Chips options={cycles} value={cycle} onChange={setCycle} />
          {plans.length === 0 ? <Txt variant="muted">Carregando planos...</Txt> : plans.map((p) => {
            const pc = p.prices?.find((x) => x.billingCycle === cycle);
            const selected = planId === p.id;
            return (
              <Card
                key={p.id}
                onPress={p.isAvailableForPurchase ? () => setPlanId(p.id) : undefined}
                style={{ gap: 4, borderWidth: 2, borderColor: selected ? t.primary : t.border, opacity: p.isAvailableForPurchase ? 1 : 0.6 }}
              >
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="strong">{p.name}</Txt>
                  {p.isComingSoon ? <Badge variant="warning">Em breve</Badge> : p.code === 'BASIC' ? <Badge variant="info">Ideal para começar</Badge> : null}
                </Row>
                <Txt variant="small">{p.hasUnlimitedStudents ? 'Alunos ilimitados' : `Até ${p.maxActiveStudents} alunos ativos`}</Txt>
                {pc ? <Txt variant="strong">{brl(Math.round(pc.price * 100))}</Txt> : <Txt variant="small">Indisponível neste ciclo</Txt>}
              </Card>
            );
          })}
          <StepNav {...navProps} onNext={submitPlan} disabled={!plan || !price || !plan?.isAvailableForPurchase} />
        </Section>
      ) : null}

      {step === 5 ? (
        <Section title="Finalizar contratação">
          <Txt variant="muted">{plan?.name} · {cycleCfg.label}</Txt>
          {[
            ['Preço cheio do ciclo', summary?.cycleBaseAmountInCents],
            ['Desconto do ciclo', -(summary?.cycleDiscountAmountInCents || 0)],
            ['Subtotal', summary?.subtotalAfterCycleDiscountInCents],
            ['Desconto do cupom', -(summary?.couponDiscountAmountInCents || 0)],
          ].map(([label, v]) => (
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
          <Input label="Cupom de desconto (opcional)" autoCapitalize="characters" value={coupon} onChangeText={setCoupon} />
          <Row>
            <Button size="sm" title="Aplicar" loading={loading} onPress={applyCoupon} />
            {appliedCoupon ? <Button size="sm" variant="secondary" title="Remover" onPress={() => { setCoupon(''); setAppliedCoupon(null); setPricing(null); }} /> : null}
          </Row>
          {appliedCoupon ? <Notice variant="success">{`Cupom ${appliedCoupon} aplicado.`}</Notice> : null}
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
