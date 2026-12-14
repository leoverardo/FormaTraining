import { useState } from 'react';
import {
  ActivityIndicator, Alert, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Switch, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Camera, ImagePlus, Trash2, X } from 'lucide-react-native';
import { Button, Chips, Row, Txt } from './ui';
import { uploadService } from '../services/uploadService';
import { apiErrorMessage, resolveMediaUrl } from '../services/api';
import { radius, useTheme } from '../theme/theme';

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

const guessName = (asset) => asset.fileName || `foto-${Date.now()}.${(asset.mimeType || 'image/jpeg').split('/')[1] || 'jpg'}`;

/** Escolhe uma imagem (galeria ou câmera) e envia para /media/upload. */
export async function pickAndUpload(category, { studentId, isPublic, camera = false, mediaTypes = ['images'] } = {}) {
  const perm = camera
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Permissão necessária', 'Libere o acesso nas configurações do aparelho para enviar fotos.');
    return null;
  }
  const options = { mediaTypes, quality: 0.8, allowsEditing: false };
  const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  let file;
  if (Platform.OS === 'web') {
    // No navegador o FormData precisa de um Blob de verdade.
    const blob = await (await fetch(asset.uri)).blob();
    file = new File([blob], guessName(asset), { type: asset.mimeType || blob.type });
  } else {
    file = { uri: asset.uri, name: guessName(asset), type: asset.mimeType || 'image/jpeg' };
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
      Alert.alert('Upload', apiErrorMessage(err, 'Erro ao enviar arquivo.'));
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
