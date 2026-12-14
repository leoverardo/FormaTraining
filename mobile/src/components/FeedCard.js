import { Image, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { PlayCircle } from 'lucide-react-native';
import { Button, Card, Txt } from './ui';
import { resolveMediaUrl } from '../services/api';
import { formatDate } from '../utils/format';
import { useTheme } from '../theme/theme';

/** Post do feed (conteúdo publicado pelo personal). */
export function FeedCard({ post, authorName, onPress }) {
  const t = useTheme();
  const image = resolveMediaUrl(post.imageUrl);
  const name = post.authorName || authorName || 'Personal Trainer';
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }} onPress={onPress}>
      <View style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <Txt color={t.link} style={{ fontWeight: '700' }}>{name.charAt(0).toUpperCase()}</Txt>
        </View>
        <View style={{ flex: 1 }}>
          <Txt variant="strong" numberOfLines={1}>{name}</Txt>
          <Txt variant="small">{formatDate(post.createdAt)}</Txt>
        </View>
      </View>
      {image ? <Image source={{ uri: image }} style={{ width: '100%', aspectRatio: 4 / 3 }} resizeMode="cover" /> : null}
      <View style={{ padding: 14, gap: 4 }}>
        {post.title ? <Txt variant="strong">{post.title}</Txt> : null}
        {post.description ? <Txt variant="muted">{post.description}</Txt> : null}
        {post.videoUrl ? (
          <Button size="sm" variant="outline" icon={PlayCircle} title="Assistir vídeo" style={{ alignSelf: 'flex-start', marginTop: 6 }} onPress={() => WebBrowser.openBrowserAsync(resolveMediaUrl(post.videoUrl))} />
        ) : null}
      </View>
    </Card>
  );
}
