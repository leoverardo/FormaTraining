import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { PlayCircle } from 'lucide-react-native';
import { Button, Card, Loading, Screen, Txt } from '../../../components/ui';
import { studentAreaService } from '../../../services/studentAreaService';
import { apiErrorMessage, resolveMediaUrl } from '../../../services/api';
import { formatDate } from '../../../utils/format';
import { showAlert } from '../../../utils/alert';

export default function StudentPostDetail() {
  const { id } = useLocalSearchParams();
  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    studentAreaService.getPostById(id)
      .then((r) => setPost(r.data.data))
      .catch((err) => { showAlert('Conteúdo', apiErrorMessage(err)); router.back(); })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <Loading />;
  if (!post) return null;
  const image = resolveMediaUrl(post.imageUrl);

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: post.title }} />
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        {image ? <Image source={{ uri: image }} style={{ width: '100%', aspectRatio: 16 / 10 }} resizeMode="cover" /> : null}
        <View style={{ padding: 16, gap: 8 }}>
          <Txt style={{ fontSize: 20, fontWeight: '700' }}>{post.title}</Txt>
          <Txt variant="small">{formatDate(post.createdAt)}</Txt>
          {post.description ? <Txt style={{ lineHeight: 22 }}>{post.description}</Txt> : null}
          {post.videoUrl ? (
            <Button icon={PlayCircle} variant="outline" title="Assistir vídeo" onPress={() => WebBrowser.openBrowserAsync(resolveMediaUrl(post.videoUrl))} />
          ) : null}
        </View>
      </Card>
    </Screen>
  );
}
