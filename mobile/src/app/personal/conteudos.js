import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { FileText, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { Badge, Button, EmptyState, Input, Loading, Row, Screen, Txt } from '../../components/ui';
import { FormSheet, ImageField, SelectField } from '../../components/forms';
import { FeedCard } from '../../components/FeedCard';
import { postService } from '../../services/postService';
import { MediaCategory } from '../../services/uploadService';
import { apiErrorMessage } from '../../services/api';
import { confirmAction } from '../../utils/confirm';
import { useAuth } from '../../contexts/AuthContext';
import { showAlert } from '../../utils/alert';

const empty = { title: '', description: '', imageUrl: '', videoUrl: '', status: 2 };
const emptyMedia = { coverMediaId: null, videoMediaId: null };
const statusConfig = {
  Published: { label: 'Publicado', badge: 'success', value: 1 },
  Draft: { label: 'Rascunho', badge: 'warning', value: 2 },
  Inactive: { label: 'Inativo', badge: 'gray', value: 3 },
};
const statusOptions = [{ value: 1, label: 'Publicado' }, { value: 2, label: 'Rascunho' }, { value: 3, label: 'Inativo' }];

export default function PostsScreen() {
  const { user } = useAuth();
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(empty);
  const [mediaIds, setMediaIds] = useState(emptyMedia);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await postService.getAll();
      setPosts(r.data.data || []);
    } catch (err) {
      showAlert('Conteúdos', apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openCreate = () => { setForm(empty); setMediaIds(emptyMedia); setEditing('new'); };
  const openEdit = (p) => {
    setForm({ title: p.title, description: p.description || '', imageUrl: p.imageUrl || '', videoUrl: p.videoUrl || '', status: statusConfig[p.status]?.value || 2 });
    setMediaIds({ coverMediaId: p.coverMediaId || null, videoMediaId: p.videoMediaId || null });
    setEditing(p);
  };

  const save = async () => {
    if (!form.title.trim()) { showAlert('Post', 'Informe o título.'); return; }
    setSaving(true);
    try {
      const payload = { ...form, ...mediaIds };
      if (editing === 'new') await postService.create(payload);
      else await postService.update(editing.id, payload);
      setEditing(null);
      await load();
    } catch (err) {
      showAlert('Post', apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = (p) => confirmAction('Excluir post', `Deseja excluir "${p.title}"?`, async () => {
    try { await postService.delete(p.id); await load(); } catch (err) { showAlert('Post', apiErrorMessage(err)); }
  }, 'Excluir');

  const set = (field) => (v) => setForm((p) => ({ ...p, [field]: v }));

  if (loading) return <Loading />;

  return (
    <Screen edges={[]} onRefresh={load}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt variant="muted">{posts.length} publicações</Txt>
        <Button size="sm" icon={Plus} title="Novo post" onPress={openCreate} />
      </Row>
      {posts.length === 0 ? (
        <EmptyState icon={FileText} title="Nenhum conteúdo" description="Crie posts e conteúdos para seus alunos." />
      ) : posts.map((post) => {
        const cfg = statusConfig[post.status] || statusConfig.Draft;
        return (
          <View key={post.id} style={{ gap: 8 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Badge variant={cfg.badge}>{cfg.label}</Badge>
              <Row>
                <Button size="sm" variant="secondary" icon={Pencil} title="Editar" onPress={() => openEdit(post)} />
                <Button size="sm" variant="danger" icon={Trash2} title="Excluir" onPress={() => remove(post)} />
              </Row>
            </Row>
            <FeedCard post={post} authorName={user?.name} />
          </View>
        );
      })}

      <FormSheet visible={!!editing} title={editing === 'new' ? 'Novo post' : 'Editar post'} onClose={() => setEditing(null)} onSubmit={save} saving={saving}>
        <Input label="Título" value={form.title} onChangeText={set('title')} />
        <Input label="Descrição" multiline value={form.description} onChangeText={set('description')} />
        <ImageField
          label="Imagem de capa"
          category={MediaCategory.PostImage}
          url={form.imageUrl}
          onUploaded={(m) => { setMediaIds((p) => ({ ...p, coverMediaId: m.id })); set('imageUrl')(m.url); }}
          onRemoved={() => { setMediaIds((p) => ({ ...p, coverMediaId: null })); set('imageUrl')(''); }}
        />
        <ImageField
          label="Vídeo da aula"
          video
          category={MediaCategory.PostVideo}
          url={form.videoUrl}
          onUploaded={(m) => { setMediaIds((p) => ({ ...p, videoMediaId: m.id })); set('videoUrl')(m.url); }}
          onRemoved={() => { setMediaIds((p) => ({ ...p, videoMediaId: null })); set('videoUrl')(''); }}
        />
        <SelectField label="Status" options={statusOptions} value={form.status} onChange={set('status')} />
      </FormSheet>
    </Screen>
  );
}
