// Presentation: 프로필 게시물 그리드 셀 — 내 프로필과 공개 프로필 모달이 함께 쓴다
//
// 두 화면에 같은 셀이 복제돼 있던 것을 합쳤다(2026-08-21 — 숏폼을 그리드에 포함하며
// 영상 처리를 한 곳에서 하기 위해). mp4를 <Image>에 넣으면 회색 사각형이 되므로
// (실기로 확인) 영상은 재생 표식 셀로 그린다.
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

/** 셀이 실제로 읽는 최소 형태 — 펫 Post와 길동물 AnimalPost가 모두 구조적으로 맞는다 */
export interface GridPost {
  body: string | null;
  post_media: { storage_path: string; media_type: 'image' | 'video'; poster_path?: string | null }[];
}

export function PostGridCell({
  post,
  columns,
  onPress,
  testID,
}: {
  post: GridPost;
  columns: number;
  /** 탭 → 큰 화면(게시물 상세) */
  onPress?: () => void;
  testID?: string;
}) {
  const media = post.post_media[0];
  return (
    <Pressable
      style={[styles.gridCell, { flex: 1 / columns }]}
      onPress={onPress}
      disabled={!onPress}
      testID={testID}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? '게시물 크게 보기' : undefined}
    >
      {media?.media_type === 'video' && media.poster_path ? (
        <View style={styles.gridVideoCell}>
          <Image source={{ uri: MEDIA_BASE + media.poster_path }} style={styles.gridImage} />
          <View style={styles.gridPosterBadge}>
            <Text style={styles.gridVideoPlay}>▶</Text>
          </View>
        </View>
      ) : media?.media_type === 'video' ? (
        <View style={styles.gridVideoCell}>
          <Text style={styles.gridVideoPlay}>▶</Text>
          <Text style={styles.gridVideoLabel}>숏폼</Text>
        </View>
      ) : media ? (
        <Image source={{ uri: MEDIA_BASE + media.storage_path }} style={styles.gridImage} />
      ) : (
        <View style={styles.gridTextCell}>
          <Text style={styles.gridText} numberOfLines={4}>
            {post.body}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gridCell: { aspectRatio: 1, padding: 1 },
  gridImage: { width: '100%', height: '100%', backgroundColor: colors.checkIdle },
  gridVideoCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: colors.darkCard,
  },
  gridVideoPlay: { color: '#ffffff', fontSize: 22 },
  gridPosterBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridVideoLabel: { color: colors.darkTextSub, fontSize: 11, fontFamily: fonts.regular },
  gridTextCell: {
    flex: 1,
    padding: 6,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.cardBorder,
  },
  gridText: { fontSize: 11, fontFamily: fonts.regular, color: colors.textSecondary },
});
