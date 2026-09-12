// Presentation: 게시물 카드 안의 영상 — <Image>에 mp4를 넣으면 회색 사각형이 된다 (외부 점검 #25)
// 탭으로 재생/정지, 준비 전·정지 중엔 커버(poster)를 깔고 ▶ 배지를 얹는다. 소리는 기본 끔.
import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';

import { colors, fonts } from '@/theme';

export function PostVideo({
  uri,
  poster,
  style,
}: {
  uri: string;
  poster: string | null;
  style?: StyleProp<ViewStyle>;
}) {
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
  });
  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => setReady(status === 'readyToPlay'));
    return () => sub.remove();
  }, [player]);

  const toggle = () => {
    if (playing) player.pause();
    else player.play();
    setPlaying(!playing);
  };

  return (
    <Pressable
      onPress={toggle}
      style={[styles.wrap, style]}
      accessibilityRole="button"
      accessibilityLabel={playing ? '영상 일시정지' : '영상 재생'}
      testID="post-video"
    >
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
      {(!ready || !playing) && poster ? (
        <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : null}
      {!playing ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>▶</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden', backgroundColor: colors.dark },
  badge: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: fonts.bold, fontSize: 28, color: '#ffffff', textShadowColor: 'rgba(0,0,0,0.4)', textShadowRadius: 6 },
});
