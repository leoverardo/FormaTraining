import { useState } from 'react';

import { router } from 'expo-router';
import { Button, Input, Screen, Section, Txt } from '../components/ui';
import { SelectField, SwitchField } from '../components/forms';
import { LegalConsents } from '../components/LegalConsents';
import { authService } from '../services/authService';
import { apiErrorMessage } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { showAlert } from '../utils/alert';

const empty = {
  fullName: '', email: '', password: '', phone: '', city: '', state: '', goal: '', interests: '', trainingLevel: '',
  preferredTrainingMode: 'online', acceptPrivacyPolicy: false, acceptTermsOfUse: false, marketingEmail: false,
  marketingWhatsapp: false, healthRelatedDataProcessingAcknowledged: false,
};

export default function StudentRegisterScreen() {
  const { login } = useAuth();
  const [form, setForm] = useState(empty);
  const [loading, setLoading] = useState(false);
  const set = (field) => (v) => setForm((p) => ({ ...p, [field]: v }));

  const submit = async () => {
    if (!form.fullName.trim() || !form.email.trim() || !form.password) { showAlert('Cadastro', 'Preencha nome, e-mail e senha.'); return; }
    if (!form.acceptTermsOfUse || !form.acceptPrivacyPolicy) { showAlert('Cadastro', 'Aceite os Termos de Uso e a Política de Privacidade.'); return; }
    setLoading(true);
    try {
      await authService.registerStudent({ ...form, email: form.email.trim() });
      await login(form.email.trim(), form.password);
      router.replace('/');
    } catch (err) {
      showAlert('Cadastro', apiErrorMessage(err, 'Falha ao criar conta.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen edges={[]}>
      <Txt variant="muted">Entre como explorador para descobrir personais e conteúdos públicos.</Txt>
      <Section title="Seus dados">
        <Input label="Nome completo" value={form.fullName} onChangeText={set('fullName')} />
        <Input label="E-mail" autoCapitalize="none" keyboardType="email-address" value={form.email} onChangeText={set('email')} />
        <Input label="Senha" secureTextEntry value={form.password} onChangeText={set('password')} />
        <Input label="Telefone" keyboardType="phone-pad" value={form.phone} onChangeText={set('phone')} />
        <Input label="Cidade" value={form.city} onChangeText={set('city')} />
        <Input label="Estado (UF)" maxLength={2} autoCapitalize="characters" value={form.state} onChangeText={set('state')} />
      </Section>
      <Section title="Treino">
        <Input label="Objetivo" value={form.goal} onChangeText={set('goal')} />
        <Input label="Interesses" value={form.interests} onChangeText={set('interests')} />
        <Input label="Nível de treino" value={form.trainingLevel} onChangeText={set('trainingLevel')} />
        <SelectField label="Modalidade preferida" options={[{ value: 'online', label: 'Online' }, { value: 'presencial', label: 'Presencial' }, { value: 'hibrido', label: 'Híbrido' }]} value={form.preferredTrainingMode} onChange={set('preferredTrainingMode')} />
      </Section>
      <Section title="Consentimentos">
        <LegalConsents terms={form.acceptTermsOfUse} privacy={form.acceptPrivacyPolicy} onTerms={set('acceptTermsOfUse')} onPrivacy={set('acceptPrivacyPolicy')} />
        <SwitchField label="Ciente do tratamento de dados de treino, hábitos e evolução" value={form.healthRelatedDataProcessingAcknowledged} onChange={set('healthRelatedDataProcessingAcknowledged')} />
        <SwitchField label="Aceito marketing por e-mail (opcional)" value={form.marketingEmail} onChange={set('marketingEmail')} />
        <SwitchField label="Aceito marketing por WhatsApp (opcional)" value={form.marketingWhatsapp} onChange={set('marketingWhatsapp')} />
      </Section>
      <Button title="Criar conta" loading={loading} onPress={submit} />
    </Screen>
  );
}
