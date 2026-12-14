import { useMemo, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Camera, Plus, Trash2 } from 'lucide-react-native';
import { Button, Chips, EmptyState, Input, Row, Section, Txt } from './ui';
import { FormSheet, ImageField } from './forms';
import { MediaCategory } from '../services/uploadService';
import { apiErrorMessage, resolveMediaUrl } from '../services/api';
import { confirmAction } from '../utils/confirm';
import { formatDate, todayIso } from '../utils/format';
import { useTheme } from '../theme/theme';
import { showAlert } from '../utils/alert';
import { DateField } from './DateField';

const emptyForm = () => ({ imageUrl: '', description: '', photoDate: todayIso() });

/**
 * Galeria de fotos de progresso com upload, comparação antes/depois e exclusão.
 * Usada pelo aluno (suas fotos) e pelo personal (fotos do aluno).
 */
export function PhotoGallery({ photos, onAdd, onDelete, studentId }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [aId, setAId] = useState(null);
  const [bId, setBId] = useState(null);

  const sorted = useMemo(() => [...photos].sort((a, b) => new Date(a.photoDate) - new Date(b.photoDate)), [photos]);
  const before = sorted.find((p) => p.id === aId) || sorted[0];
  const after = sorted.find((p) => p.id === bId) || sorted[sorted.length - 1];
  const dateOptions = sorted.map((p) => ({ value: p.id, label: formatDate(p.photoDate) }));

  const save = async () => {
    if (!form.imageUrl) { showAlert('Foto', 'Selecione uma foto antes de salvar.'); return; }
    if (form.photoDate && !/^\d{4}-\d{2}-\d{2}$/.test(form.photoDate)) { showAlert('Foto', 'Data inválida.'); return; }
    setSaving(true);
    try {
      await onAdd(form);
      setOpen(false);
      setForm(emptyForm());
    } catch (err) {
      showAlert('Foto', apiErrorMessage(err, 'Erro ao adicionar foto.'));
    } finally {
      setSaving(false);
    }
  };

  const remove = (p) => confirmAction('Remover foto', 'Deseja remover esta foto?', async () => {
    try { await onDelete(p.id); } catch (err) { showAlert('Foto', apiErrorMessage(err)); }
  });

  return (
    <View style={{ gap: 14 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt variant="muted">{photos.length} fotos · conteúdo privado</Txt>
        <Button size="sm" icon={Plus} title="Adicionar" onPress={() => { setForm(emptyForm()); setOpen(true); }} />
      </Row>

      {sorted.length >= 2 ? (
        <Section title="Antes e depois">
          <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
            {[['Antes', before, setAId], ['Depois', after, setBId]].map(([label, photo, setter]) => (
              <View key={label} style={{ flex: 1, gap: 6 }}>
                <Txt variant="small">{label}</Txt>
                {photo ? <Image source={{ uri: resolveMediaUrl(photo.imageUrl) }} style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: 12 }} resizeMode="cover" /> : null}
                <Chips options={dateOptions} value={photo?.id} onChange={setter} />
              </View>
            ))}
          </Row>
        </Section>
      ) : null}

      {photos.length === 0 ? <EmptyState icon={Camera} title="Nenhuma foto" description="Adicione fotos para acompanhar a evolução." /> : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {[...sorted].reverse().map((p) => (
            <View key={p.id} style={{ width: '48%', borderRadius: 14, overflow: 'hidden', backgroundColor: t.surface }}>
              <Image source={{ uri: resolveMediaUrl(p.imageUrl) }} style={{ width: '100%', aspectRatio: 3 / 4 }} resizeMode="cover" />
              <Row style={{ justifyContent: 'space-between', padding: 8, flexWrap: 'nowrap' }}>
                <View style={{ flex: 1 }}>
                  <Txt variant="small">{formatDate(p.photoDate)}</Txt>
                  {p.description ? <Txt variant="small" numberOfLines={1}>{p.description}</Txt> : null}
                </View>
                <Pressable onPress={() => remove(p)} hitSlop={8} accessibilityLabel="Remover foto"><Trash2 size={16} color={t.dangerText} /></Pressable>
              </Row>
            </View>
          ))}
        </View>
      )}

      <FormSheet visible={open} title="Adicionar foto de progresso" onClose={() => setOpen(false)} onSubmit={save} saving={saving} submitLabel="Adicionar">
        <ImageField
          label="Foto"
          aspectRatio={3 / 4}
          category={MediaCategory.ProgressPhoto}
          studentId={studentId}
          isPublic={false}
          url={form.imageUrl}
          onUploaded={(m) => setForm((p) => ({ ...p, imageUrl: m.url }))}
          onRemoved={() => setForm((p) => ({ ...p, imageUrl: '' }))}
        />
        <DateField label="Data da foto" optional maximumDate={new Date()} value={form.photoDate} onChange={(v) => setForm((p) => ({ ...p, photoDate: v }))} />
        <Input label="Descrição (opcional)" value={form.description} onChangeText={(v) => setForm((p) => ({ ...p, description: v }))} />
        <Txt variant="small">Fotos são privadas e visíveis apenas para o aluno e seu personal trainer.</Txt>
      </FormSheet>
    </View>
  );
}
