import { useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Camera, ImagePlus, Trash2, X } from 'lucide-react-native';
import { Button, Chips, Row, Txt } from './ui';
import { uploadService } from '../services/uploadService';
import { apiErrorMessage, resolveMediaUrl } from '../services/api';
import { radius, useTheme } from '../theme/theme';
import { showAlert } from '../utils/alert';

/** Formulário em tela cheia (substitui os <Modal> de formulário do web). */
export function FormSheet({ visible, title, onClose, onSubmit, submitLabel = 'Salvar', saving, children, submitVariant }) {
  const t = useTheme();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: t.bg }}>
        <Row style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: t.border, flexWrap: 'nowrap' }}>
          <Txt style={{ flex: 1, fontSize: 18, fontWeight: '700' }}>{title}</Txt>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Fechar"><X size={22} color={t.textSecondary} /></Pressable>
        </Row>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {onSubmit ? (
            <Row style={{ padding: 16, borderTopWidth: 1, borderTopColor: t.border, flexWrap: 'nowrap' }}>
              <Button title="Cancelar" variant="secondary" style={{ flex: 1 }} onPress={onClose} />
              <Button title={submitLabel} variant={submitVariant} style={{ flex: 1 }} loading={saving} onPress={onSubmit} />
            </Row>
          ) : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

/** Rótulo + pílulas de opção (substitui <select>). */
export function SelectField({ label, options, value, onChange }) {
  return (
    <View style={{ gap: 6 }}>
      {label ? <Txt variant="strong" style={{ fontSize: 13 }}>{label}</Txt> : null}
      <Chips options={options} value={value} onChange={onChange} />
    </View>
  );
}

export function SwitchField({ label, value, onChange, hint }) {
  const t = useTheme();
  return (
    <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
      <View style={{ flex: 1 }}>
        <Txt>{label}</Txt>
        {hint ? <Txt variant="small">{hint}</Txt> : null}
      </View>
      <Switch value={!!value} onValueChange={onChange} trackColor={{ true: t.primary }} />
    </Row>
  );
}

const MAX_VIDEO_MB = 100; // mesmo limite do backend (Storage:MaxVideoSizeMB)
const MAX_IMAGE_SIDE = 1600;

const extFromMime = (mime) => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/quicktime': 'mov', 'video/mp4': 'mp4', 'video/webm': 'webm' }[mime] || mime.split('/')[1] || 'bin');

/** Reduz fotos grandes da câmera (o backend aceita até 5 MB) e converte para JPEG. */
async function compressImage(asset) {
  const longest = Math.max(asset.width || 0, asset.height || 0);
  const resize = longest > MAX_IMAGE_SIDE
    ? [{ resize: (asset.width || 0) >= (asset.height || 0) ? { width: MAX_IMAGE_SIDE } : { height: MAX_IMAGE_SIDE } }]
    : [];
  const out = await ImageManipulator.manipulateAsync(asset.uri, resize, { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG });
  return { uri: out.uri, mimeType: 'image/jpeg' };
}

/** Escolhe uma imagem ou vídeo (galeria ou câmera) e envia para /media/upload. */
export async function pickAndUpload(category, { studentId, isPublic, camera = false, mediaTypes = ['images'] } = {}) {
  const isVideo = mediaTypes.includes('videos') && !mediaTypes.includes('images');
  // A galeria usa o seletor do sistema (não pede permissão); só a câmera precisa.
  if (camera) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      showAlert('Permissão necessária', 'Libere o acesso à câmera nas configurações do aparelho.');
      return null;
    }
  }
  const options = { mediaTypes, quality: 1, allowsEditing: false, videoMaxDuration: 180 };
  const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const assetIsVideo = asset.type === 'video' || isVideo;

  if (assetIsVideo && asset.fileSize && asset.fileSize > MAX_VIDEO_MB * 1024 * 1024) {
    showAlert('Vídeo muito grande', `O limite é de ${MAX_VIDEO_MB} MB. Escolha um vídeo menor ou mais curto.`);
    return null;
  }

  let { uri, mimeType } = asset;
  if (!assetIsVideo && Platform.OS !== 'web') ({ uri, mimeType } = await compressImage(asset));
  mimeType = mimeType || (assetIsVideo ? 'video/mp4' : 'image/jpeg');
  const baseName = (asset.fileName || `${assetIsVideo ? 'video' : 'foto'}-${Date.now()}`).replace(/\.[^.]+$/, '');
  const name = `${baseName}.${extFromMime(mimeType)}`;

  let file;
  if (Platform.OS === 'web') {
    // No navegador o FormData precisa de um Blob de verdade.
    const blob = await (await fetch(uri)).blob();
    file = new File([blob], name, { type: mimeType || blob.type });
  } else {
    file = { uri, name, type: mimeType };
  }
  const res = await uploadService.upload(file, category, { studentId, isPublic });
  return res.data.data; // { id, url, ... }
}

/** Campo de imagem com pré-visualização, trocar e remover. */
export function ImageField({ label, url, category, studentId, isPublic, onUploaded, onRemoved, aspectRatio = 16 / 9, video = false }) {
  const t = useTheme();
  const [uploading, setUploading] = useState(false);
  const src = resolveMediaUrl(url);

  const pick = async (camera) => {
    setUploading(true);
    try {
      const media = await pickAndUpload(category, { studentId, isPublic, camera, mediaTypes: video ? ['videos'] : ['images'] });
      if (media) onUploaded?.(media);
    } catch (err) {
      showAlert('Upload', apiErrorMessage(err, 'Erro ao enviar arquivo.'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <View style={{ gap: 6 }}>
      {label ? <Txt variant="strong" style={{ fontSize: 13 }}>{label}</Txt> : null}
      {src && !video ? (
        <Image source={{ uri: src }} style={{ width: '100%', aspectRatio, borderRadius: radius.md, backgroundColor: t.surfaceSubtle }} resizeMode="cover" />
      ) : src && video ? (
        <View style={{ padding: 12, borderRadius: radius.md, backgroundColor: t.successBg }}>
          <Txt color={t.successText}>Vídeo enviado ✓</Txt>
        </View>
      ) : (
        <View style={{ height: 90, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: t.borderStrong, alignItems: 'center', justifyContent: 'center' }}>
          {uploading ? <ActivityIndicator color={t.primary} /> : <Txt variant="small">{video ? 'Nenhum vídeo' : 'Nenhuma imagem'}</Txt>}
        </View>
      )}
      <Row>
        <Button size="sm" variant="outline" icon={ImagePlus} title={src ? 'Trocar' : video ? 'Escolher vídeo' : 'Galeria'} disabled={uploading} onPress={() => pick(false)} />
        {Platform.OS !== 'web' && !video ? <Button size="sm" variant="outline" icon={Camera} title="Câmera" disabled={uploading} onPress={() => pick(true)} /> : null}
        {src && onRemoved ? <Button size="sm" variant="danger" icon={Trash2} title="Remover" disabled={uploading} onPress={onRemoved} /> : null}
      </Row>
    </View>
  );
}
