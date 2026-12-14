import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Input, Loading, Row, Screen, Section, Txt } from '../../components/ui';
import { ImageField } from '../../components/forms';
import { trainerService } from '../../services/trainerService';
import { MediaCategory } from '../../services/uploadService';
import { apiErrorMessage } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { showAlert } from '../../utils/alert';
import { DateField } from '../../components/DateField';

const initialForm = {
  name: '', brandName: '', phone: '', cpf: '', birthDate: '', cref: '', bio: '', specialties: '', instagram: '',
  profilePhotoUrl: '', logoUrl: '', primaryColor: '#0f766e', secondaryColor: '#0891b2',
  zipCode: '', street: '', addressNumber: '', complement: '', neighborhood: '', city: '', state: '',
};
const HEX = /^#[0-9a-f]{6}$/i;

function Swatch({ color }) {
  return <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: HEX.test(color) ? color : '#ccc', marginTop: 22 }} />;
}

export default function ProfileScreen() {
  const { refreshMe } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [photoId, setPhotoId] = useState(null);
  const [logoId, setLogoId] = useState(null);

  useEffect(() => {
    trainerService.getProfile().then((r) => {
      const p = r.data.data || {};
      const next = { ...initialForm };
      Object.keys(initialForm).forEach((k) => { if (p[k] != null) next[k] = String(p[k]); });
      next.birthDate = p.birthDate ? p.birthDate.split('T')[0] : '';
      setForm(next);
      setPhotoId(p.profilePhotoMediaId || null);
      setLogoId(p.logoMediaId || null);
    }).catch((err) => showAlert('Perfil', apiErrorMessage(err))).finally(() => setLoading(false));
  }, []);

  const f = (field, extra) => ({ value: form[field], onChangeText: (v) => setForm((p) => ({ ...p, [field]: v })), ...extra });

  const save = async () => {
    if (!form.name.trim() || !form.brandName.trim()) { showAlert('Perfil', 'Nome e nome da marca são obrigatórios.'); return; }
    if (form.birthDate && !/^\d{4}-\d{2}-\d{2}$/.test(form.birthDate)) { showAlert('Perfil', 'Data de nascimento inválida.'); return; }
    setSaving(true);
    try {
      await trainerService.updateProfile({
        ...form,
        primaryColor: HEX.test(form.primaryColor) ? form.primaryColor : '#0f766e',
        secondaryColor: HEX.test(form.secondaryColor) ? form.secondaryColor : '#0891b2',
        birthDate: form.birthDate || null,
        profilePhotoMediaId: photoId,
        logoMediaId: logoId,
      });
      await refreshMe?.();
      showAlert('Perfil', 'Perfil atualizado com sucesso!');
    } catch (err) {
      showAlert('Perfil', apiErrorMessage(err, 'Erro ao salvar perfil.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;


  return (
    <Screen edges={[]}>
      <Section title="Dados pessoais">
        <Input label="Nome completo" {...f('name')} />
        <Input label="Telefone" keyboardType="phone-pad" placeholder="(11) 99999-9999" {...f('phone')} />
        <Input label="CPF" keyboardType="number-pad" placeholder="000.000.000-00" {...f('cpf')} />
        <DateField label="Data de nascimento" optional maximumDate={new Date()} value={form.birthDate} onChange={(v) => setForm((p) => ({ ...p, birthDate: v }))} />
      </Section>

      <Section title="Dados profissionais">
        <Input label="Nome da marca" {...f('brandName')} />
        <Input label="CREF" placeholder="000000-G/SP" {...f('cref')} />
        <Input label="Instagram (sem @)" autoCapitalize="none" {...f('instagram')} />
        <Input label="Especialidades" placeholder="Hipertrofia, emagrecimento..." {...f('specialties')} />
        <Input label={`Bio (${form.bio.length}/280)`} multiline maxLength={280} {...f('bio')} />
      </Section>

      <Section title="Endereço">
        <Row style={{ flexWrap: 'nowrap' }}>
          <View style={{ flex: 2 }}><Input label="CEP" keyboardType="number-pad" {...f('zipCode')} /></View>
          <View style={{ flex: 1 }}><Input label="UF" maxLength={2} autoCapitalize="characters" {...f('state')} /></View>
        </Row>
        <Input label="Cidade" {...f('city')} />
        <Input label="Rua" {...f('street')} />
        <Row style={{ flexWrap: 'nowrap' }}>
          <View style={{ flex: 1 }}><Input label="Número" {...f('addressNumber')} /></View>
          <View style={{ flex: 2 }}><Input label="Bairro" {...f('neighborhood')} /></View>
        </Row>
        <Input label="Complemento" {...f('complement')} />
      </Section>

      <Section title="Identidade visual">
        <Txt variant="small">Cores em hexadecimal, ex.: #0f766e</Txt>
        <Row style={{ flexWrap: 'nowrap' }}>
          <View style={{ flex: 1 }}><Input label="Cor primária" autoCapitalize="none" {...f('primaryColor')} /></View>
          <Swatch color={form.primaryColor} />
        </Row>
        <Row style={{ flexWrap: 'nowrap' }}>
          <View style={{ flex: 1 }}><Input label="Cor secundária" autoCapitalize="none" {...f('secondaryColor')} /></View>
          <Swatch color={form.secondaryColor} />
        </Row>
      </Section>

      <Section title="Mídias da marca">
        <ImageField
          label="Foto de perfil"
          aspectRatio={1}
          category={MediaCategory.TrainerProfile}
          isPublic
          url={form.profilePhotoUrl}
          onUploaded={(m) => { setPhotoId(m.id); setForm((p) => ({ ...p, profilePhotoUrl: m.url })); }}
          onRemoved={() => { setPhotoId(null); setForm((p) => ({ ...p, profilePhotoUrl: '' })); }}
        />
        <ImageField
          label="Logo da marca"
          aspectRatio={2}
          category={MediaCategory.TrainerLogo}
          isPublic
          url={form.logoUrl}
          onUploaded={(m) => { setLogoId(m.id); setForm((p) => ({ ...p, logoUrl: m.url })); }}
          onRemoved={() => { setLogoId(null); setForm((p) => ({ ...p, logoUrl: '' })); }}
        />
      </Section>

      <Button title="Salvar perfil" loading={saving} onPress={save} />
    </Screen>
  );
}
