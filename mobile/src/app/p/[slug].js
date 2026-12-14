import { useEffect, useMemo, useState } from 'react';
import { Image, Linking, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { AlertCircle, MessageCircle, Send, Star } from 'lucide-react-native';
import { Badge, Button, Card, EmptyState, Input, Loading, Row, Screen, Section, Txt } from '../../components/ui';
import { FormSheet } from '../../components/forms';
import { FeedCard } from '../../components/FeedCard';
import { publicPageService } from '../../services/publicPageService';
import { serviceSalesService } from '../../services/serviceSalesService';
import { apiErrorMessage, resolveMediaUrl } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { money } from '../../utils/options';
import { useTheme } from '../../theme/theme';
import { showAlert } from '../../utils/alert';

const digits = (v) => String(v || '').replace(/\D/g, '');
const emptyLead = { name: '', email: '', phone: '', goal: '', message: '' };

/** Página pública do personal (/p/slug), com interesse (lead) e contratação de serviços. */
export default function TrainerPublicScreen() {
  const { slug } = useLocalSearchParams();
  const { user } = useAuth();
  const t = useTheme();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [leadOpen, setLeadOpen] = useState(false);
  const [lead, setLead] = useState(emptyLead);
  const [offer, setOffer] = useState(null);
  const [buyer, setBuyer] = useState({ buyerName: '', buyerEmail: '', buyerPhone: '' });
  const [sending, setSending] = useState(false);

  useEffect(() => {
    publicPageService.getBySlug(slug).then((r) => setData(r.data.data)).catch(() => setData(null)).finally(() => setLoading(false));
  }, [slug]);

  useEffect(() => {
    if (!user) return;
    setLead((p) => ({ ...p, name: p.name || user.name || '', email: p.email || user.email || '' }));
    setBuyer((p) => ({ ...p, buyerName: p.buyerName || user.name || '', buyerEmail: p.buyerEmail || user.email || '' }));
  }, [user]);

  const specialties = useMemo(() => (data?.specialties ? String(data.specialties).split(',').map((s) => s.trim()).filter(Boolean) : []), [data]);

  if (loading) return <Loading />;
  if (!data) {
    return (
      <Screen edges={[]}>
        <Stack.Screen options={{ title: 'Página pública' }} />
        <EmptyState icon={AlertCircle} title="Página não encontrada" description="Este personal trainer não possui página pública ativa." />
      </Screen>
    );
  }

  const name = data.brandName || 'Personal Trainer';
  const whatsapp = digits(data.whatsappNumber);
  const avatar = resolveMediaUrl(data.profilePhotoUrl || data.logoUrl);
  const banner = resolveMediaUrl(data.bannerUrl || data.publicBannerUrl);
  const brand = data.primaryColor || t.primaryStrong;

  const sendLead = async () => {
    if (!lead.name.trim() || !lead.email.trim()) { showAlert('Interesse', 'Informe nome e e-mail.'); return; }
    setSending(true);
    try {
      await publicPageService.createLeadBySlug(slug, lead);
      setLeadOpen(false);
      setLead(emptyLead);
      showAlert('Interesse', 'Interesse enviado! O personal vai entrar em contato.');
    } catch (err) {
      showAlert('Interesse', apiErrorMessage(err, 'Falha ao enviar interesse.'));
    } finally {
      setSending(false);
    }
  };

  const buy = async () => {
    if (!buyer.buyerName.trim() || !buyer.buyerEmail.trim()) { showAlert('Contratar', 'Informe nome e e-mail.'); return; }
    setSending(true);
    try {
      const r = await serviceSalesService.createPublicOrder(slug, offer.id, { ...buyer, buyerPhone: buyer.buyerPhone || null });
      const url = r?.data?.data?.checkoutUrl;
      if (!url) throw new Error('Checkout indisponível.');
      setOffer(null);
      await WebBrowser.openBrowserAsync(url);
    } catch (err) {
      showAlert('Contratar', apiErrorMessage(err, err.message || 'Não foi possível iniciar a contratação.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: name }} />
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <View style={{ height: 130, backgroundColor: brand }}>
          {banner ? <Image source={{ uri: banner }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : null}
        </View>
        <View style={{ padding: 16, gap: 6, marginTop: -44 }}>
          <View style={{ width: 80, height: 80, borderRadius: 40, borderWidth: 4, borderColor: t.surface, backgroundColor: t.primarySoft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
            {avatar ? <Image source={{ uri: avatar }} style={{ width: '100%', height: '100%' }} /> : <Txt color={t.link} style={{ fontSize: 28, fontWeight: '700' }}>{name.charAt(0)}</Txt>}
          </View>
          <Txt style={{ fontSize: 22, fontWeight: '700' }}>{name}</Txt>
          <Txt variant="muted">{data.publicHeadline || 'Consultoria personalizada para performance e saúde.'}</Txt>
          {data.bio || data.publicDescription ? <Txt>{data.bio || data.publicDescription}</Txt> : null}
          {specialties.length ? <Row>{specialties.map((s) => <Badge key={s} variant="info">{s}</Badge>)}</Row> : null}
          <Row style={{ marginTop: 8 }}>
            {whatsapp ? <Button icon={MessageCircle} title="WhatsApp" onPress={() => Linking.openURL(`https://wa.me/${whatsapp}`)} /> : null}
            <Button icon={Send} variant={whatsapp ? 'outline' : 'primary'} title="Tenho interesse" onPress={() => setLeadOpen(true)} />
          </Row>
        </View>
      </Card>

      {data.posts?.length ? (
        <>
          <Txt variant="strong">Conteúdos</Txt>
          {data.posts.map((p) => <FeedCard key={p.id} post={p} authorName={name} />)}
        </>
      ) : null}

      {data.showTestimonials && data.testimonials?.length ? (
        <Section title="Depoimentos">
          {data.testimonials.map((tm, i) => (
            <Card key={tm.id || i} style={{ gap: 4 }}>
              {tm.rating ? <Row gap={2}>{Array.from({ length: Math.round(tm.rating) }).map((_, k) => <Star key={k} size={14} color={t.warningText} fill={t.warningText} />)}</Row> : null}
              <Txt>“{tm.text || 'Depoimento sem texto.'}”</Txt>
              <Txt variant="small">{tm.studentName}{(tm.result || tm.resultLabel || tm.outcome) ? ` · ${tm.result || tm.resultLabel || tm.outcome}` : ''}</Txt>
            </Card>
          ))}
        </Section>
      ) : null}

      {data.transformations?.length ? (
        <Section title="Transformações">
          {data.transformations.map((tr, i) => (
            <Card key={tr.id || i} style={{ gap: 6 }}>
              <Row style={{ flexWrap: 'nowrap' }}>
                {[tr.beforePhotoUrl, tr.afterPhotoUrl].map((u, k) => (u ? (
                  <Image key={k} source={{ uri: resolveMediaUrl(u) }} style={{ flex: 1, aspectRatio: 3 / 4, borderRadius: 10 }} resizeMode="cover" />
                ) : null))}
              </Row>
              <Txt variant="strong">{tr.studentName}</Txt>
              {(tr.resultLabel || tr.result || tr.outcome) ? <Txt variant="muted">{tr.resultLabel || tr.result || tr.outcome}</Txt> : null}
              {(tr.durationLabel || tr.duration || tr.period || tr.timeToResult) ? <Txt variant="small">{tr.durationLabel || tr.duration || tr.period || tr.timeToResult}</Txt> : null}
              {tr.description ? <Txt variant="small">{tr.description}</Txt> : null}
            </Card>
          ))}
        </Section>
      ) : null}

      {data.serviceOffers?.length ? (
        <Section title="Serviços" description="Contrate pelo checkout seguro.">
          {data.serviceOffers.map((o) => (
            <Card key={o.id} style={{ gap: 6 }}>
              <Txt variant="strong">{o.title}</Txt>
              <Txt variant="muted">{o.description || 'Serviço personalizado.'}</Txt>
              <Txt style={{ fontSize: 18, fontWeight: '700' }}>{money(o.price || 0)}</Txt>
              <Button title="Contratar" onPress={() => setOffer(o)} />
            </Card>
          ))}
        </Section>
      ) : null}

      <FormSheet visible={leadOpen} title="Tenho interesse" onClose={() => setLeadOpen(false)} onSubmit={sendLead} saving={sending} submitLabel="Enviar">
        <Input label="Nome" value={lead.name} onChangeText={(v) => setLead((p) => ({ ...p, name: v }))} />
        <Input label="E-mail" autoCapitalize="none" keyboardType="email-address" value={lead.email} onChangeText={(v) => setLead((p) => ({ ...p, email: v }))} />
        <Input label="Telefone" keyboardType="phone-pad" value={lead.phone} onChangeText={(v) => setLead((p) => ({ ...p, phone: v }))} />
        <Input label="Objetivo" value={lead.goal} onChangeText={(v) => setLead((p) => ({ ...p, goal: v }))} />
        <Input label="Mensagem" multiline value={lead.message} onChangeText={(v) => setLead((p) => ({ ...p, message: v }))} />
      </FormSheet>

      <FormSheet visible={!!offer} title={`Contratar ${offer?.title || 'serviço'}`} onClose={() => setOffer(null)} onSubmit={buy} saving={sending} submitLabel="Ir para pagamento">
        <Txt variant="strong">{offer ? money(offer.price || 0) : ''}</Txt>
        <Input label="Nome" value={buyer.buyerName} onChangeText={(v) => setBuyer((p) => ({ ...p, buyerName: v }))} />
        <Input label="E-mail" autoCapitalize="none" keyboardType="email-address" value={buyer.buyerEmail} onChangeText={(v) => setBuyer((p) => ({ ...p, buyerEmail: v }))} />
        <Input label="Telefone" keyboardType="phone-pad" value={buyer.buyerPhone} onChangeText={(v) => setBuyer((p) => ({ ...p, buyerPhone: v }))} />
        <Txt variant="small">O pagamento é concluído na página segura do provedor.</Txt>
      </FormSheet>
    </Screen>
  );
}
