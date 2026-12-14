import { useCallback, useEffect, useState } from 'react';
import { Image, Linking, Share, View } from 'react-native';
import { ExternalLink, Share2 } from 'lucide-react-native';
import { Badge, Button, Card, Input, Loading, Row, Screen, Section, Txt } from '../../components/ui';
import { ImageField, SwitchField } from '../../components/forms';
import { publicPageService } from '../../services/publicPageService';
import { MediaCategory } from '../../services/uploadService';
import { apiErrorMessage, resolveMediaUrl } from '../../services/api';
import { useTheme } from '../../theme/theme';
import { showAlert } from '../../utils/alert';

const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL || 'http://localhost:5173').replace(/\/$/, '');

const initialForm = {
  publicSlug: '', publicPageEnabled: false, publicSearchEnabled: false, acceptingStudents: true,
  publicHeadline: '', publicDescription: '', whatsappNumber: '', showInstagram: true, showTestimonials: true,
  publicBannerUrl: '', publicBannerMediaId: null, welcomeMessage: '', primaryColor: '', secondaryColor: '',
};

function mapResponse(p) {
  if (!p) return initialForm;
  return {
    publicSlug: p.publicSlug || '', publicPageEnabled: p.publicPageEnabled === true, publicSearchEnabled: p.publicSearchEnabled === true,
    acceptingStudents: p.acceptingStudents !== false, publicHeadline: p.publicHeadline || '', publicDescription: p.publicDescription || '',
    whatsappNumber: p.whatsappNumber || '', showInstagram: p.showInstagram ?? true, showTestimonials: p.showTestimonials ?? true,
    publicBannerUrl: p.publicBannerUrl || p.bannerUrl || '', publicBannerMediaId: p.publicBannerMediaId ?? null,
    welcomeMessage: p.welcomeMessage || '', primaryColor: p.primaryColor || '', secondaryColor: p.secondaryColor || '',
  };
}

const confirmPublish = () => new Promise((resolve) => {
  showAlert(
    'Ativar página pública',
    'Ao ativar, seu perfil poderá ser exibido publicamente e listado na busca de trainers, conforme as informações selecionadas. Deseja continuar?',
    [{ text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) }, { text: 'Ativar', onPress: () => resolve(true) }],
  );
});

export default function PublicPageScreen() {
  const t = useTheme();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [initialEnabled, setInitialEnabled] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await publicPageService.getTrainerPageSettings();
      const mapped = mapResponse(r.data?.data);
      setForm(mapped);
      setInitialEnabled(mapped.publicPageEnabled);
      setDirty(false);
    } catch (err) {
      showAlert('Página pública', apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const patch = (next) => { setForm((p) => ({ ...p, ...next })); setDirty(true); };
  const pageUrl = form.publicSlug ? `${WEB_URL}/p/${form.publicSlug}` : '';
  const live = !!pageUrl && form.publicPageEnabled;

  const save = async () => {
    if (!initialEnabled && form.publicPageEnabled && !(await confirmPublish())) return;
    setSaving(true);
    try {
      const { publicSlug, ...rest } = form;
      const r = await publicPageService.updatePage({ ...rest, publicSlug });
      const mapped = mapResponse(r.data?.data);
      setForm(mapped);
      setInitialEnabled(mapped.publicPageEnabled);
      setDirty(false);
      showAlert('Página pública', 'Página pública atualizada!');
    } catch (err) {
      showAlert('Página pública', apiErrorMessage(err, 'Erro ao salvar página pública.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  const banner = resolveMediaUrl(form.publicBannerUrl);

  return (
    <Screen edges={[]}>
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <View style={{ height: 110, backgroundColor: form.primaryColor || t.primaryStrong }}>
          {banner ? <Image source={{ uri: banner }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : null}
        </View>
        <View style={{ padding: 14, gap: 4 }}>
          <Txt variant="strong">{form.publicSlug ? form.publicSlug.replace(/[-_]/g, ' ') : 'Seu perfil'}</Txt>
          <Txt variant="muted">{form.publicHeadline || 'Consultoria personalizada para sua evolução.'}</Txt>
          <Row style={{ marginTop: 4 }}>
            <Badge variant={form.publicPageEnabled ? 'info' : 'gray'}>{form.publicPageEnabled ? 'Pública' : 'Oculta'}</Badge>
            <Badge variant={form.whatsappNumber.replace(/\D/g, '') ? 'success' : 'gray'}>WhatsApp {form.whatsappNumber.replace(/\D/g, '') ? 'ativo' : 'inativo'}</Badge>
          </Row>
        </View>
      </Card>

      <Section title="Status da página">
        <SwitchField label={form.publicPageEnabled ? 'Página ativa' : 'Página inativa'} value={form.publicPageEnabled} onChange={(v) => patch({ publicPageEnabled: v })} />
        <SwitchField label="Aparecer no Explorar" value={form.publicSearchEnabled} onChange={(v) => patch({ publicSearchEnabled: v })} />
        <SwitchField label="Aceitando novos alunos" value={form.acceptingStudents} onChange={(v) => patch({ acceptingStudents: v })} />
      </Section>

      <Section title="URL pública">
        <Input label="Slug" autoCapitalize="none" placeholder="carlos-trainer" value={form.publicSlug} onChangeText={(v) => patch({ publicSlug: v })} />
        <Txt variant="small">{pageUrl || `${WEB_URL}/p/seu-slug`}</Txt>
        <Row>
          <Button size="sm" variant="outline" icon={Share2} title="Compartilhar link" disabled={!live} onPress={() => Share.share({ message: pageUrl })} />
          <Button size="sm" variant="outline" icon={ExternalLink} title="Abrir página" disabled={!live} onPress={() => Linking.openURL(pageUrl)} />
        </Row>
      </Section>

      <Section title="Headline e descrição">
        <Input label="Headline" placeholder="Consultoria online para evoluir com método" value={form.publicHeadline} onChangeText={(v) => patch({ publicHeadline: v })} />
        <Input label={`Descrição pública (${form.publicDescription.length}/220)`} multiline maxLength={220} value={form.publicDescription} onChangeText={(v) => patch({ publicDescription: v })} />
        <Input label="Mensagem de boas-vindas" value={form.welcomeMessage} onChangeText={(v) => patch({ welcomeMessage: v })} />
      </Section>

      <Section title="Contato e banner">
        <Input label="WhatsApp" keyboardType="phone-pad" placeholder="(11) 99999-9999" value={form.whatsappNumber} onChangeText={(v) => patch({ whatsappNumber: v })} />
        <ImageField
          label="Banner"
          category={MediaCategory.PublicBanner}
          isPublic
          url={form.publicBannerUrl}
          onUploaded={(m) => patch({ publicBannerUrl: m.url, publicBannerMediaId: m.id })}
          onRemoved={() => patch({ publicBannerUrl: '', publicBannerMediaId: null })}
        />
      </Section>

      <Section title="Conteúdos visíveis">
        <SwitchField label="Mostrar Instagram" value={form.showInstagram} onChange={(v) => patch({ showInstagram: v })} />
        <SwitchField label="Mostrar depoimentos" value={form.showTestimonials} onChange={(v) => patch({ showTestimonials: v })} />
      </Section>

      <Button title={dirty ? 'Salvar página pública' : 'Sem alterações'} disabled={!dirty} loading={saving} onPress={save} />
    </Screen>
  );
}
