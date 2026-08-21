// Presentation: 게시물 작성창 — 오늘 탭 "오늘의 미션" 위에 산다 (2026-08-21 사용자 결정)
//
// 홈 피드 헤더에서 옮겨왔다: 홈은 "보는 곳", 오늘 탭은 "기록하는 곳"이라 작성이
// 미션 옆에 서는 편이 동선에 맞다. 어디서든 쓸 수 있게 자급자족한다 — 활성 펫과
// 챌린지 참가 목록을 내부에서 조회하고(쿼리 키가 홈 캐러셀과 같아 캐시를 공유한다),
// 부모는 게시 완료 통지(onPosted)만 받는다.
import { useState } from 'react';
import { Alert, Button, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { feedService } from '../services/feed-service';
import { challengeService } from '@/features/challenges/services/challenge-service';
import { useActivePet } from '@/features/pets/active-pet-context';
import { pickPhoto as pickFromLibrary } from '@/lib/pick-photo';
import { colors, fonts, radius } from '@/theme';

export function Composer({ onPosted }: { onPosted?: () => void }) {
  const queryClient = useQueryClient();
  const { activePetId } = useActivePet();
  const [body, setBody] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);

  const challengesQuery = useQuery({
    queryKey: ['challenges-active'],
    queryFn: async () => {
      const result = await challengeService.listActive();
      return result.ok ? result.value : [];
    },
  });
  const participationsQuery = useQuery({
    queryKey: ['challenge-participations', activePetId],
    enabled: activePetId != null,
    queryFn: async () => {
      const result = await challengeService.myParticipations(activePetId!);
      return result.ok ? result.value : new Set<string>();
    },
  });
  const joinedChallenges = (challengesQuery.data ?? []).filter((c) =>
    participationsQuery.data?.has(c.id),
  );

  const pickPhoto = async () => {
    // 사진 권한은 미디어 선택 시점에 요청 (PRD 8.4)
    const uri = await pickFromLibrary();
    if (uri) setPhotoUri(uri);
  };

  const submit = async () => {
    if (!activePetId) {
      Alert.alert('반려동물을 먼저 등록해 주세요', '프로필 탭에서 등록하면 활동할 수 있어요.');
      return;
    }
    if (!body.trim() && !photoUri) {
      Alert.alert('내용이나 사진을 추가해 주세요');
      return;
    }
    setPosting(true);
    const result = await feedService.createPost({
      body: body.trim() || null,
      petId: activePetId,
      photo: photoUri ? { uri: photoUri } : null,
      challengeId,
    });
    setPosting(false);
    if (result.ok) {
      setBody('');
      setPhotoUri(null);
      setChallengeId(null);
      queryClient.invalidateQueries({ queryKey: ['feed'] });
      queryClient.invalidateQueries({ queryKey: ['pet-posts'] });
      onPosted?.();
    } else {
      Alert.alert('게시 실패', result.error.message);
    }
  };

  return (
    <View style={styles.composer}>
      <TextInput
        style={styles.composerInput}
        placeholder={
          activePetId ? '오늘의 순간을 공유해 보세요' : '반려동물 등록 후 게시할 수 있어요'
        }
        value={body}
        onChangeText={setBody}
        multiline
        testID="composer-body-input"
        accessibilityLabel="게시물 내용"
      />
      {photoUri && <Image source={{ uri: photoUri }} style={styles.composerPreview} />}
      {joinedChallenges.length > 0 && (
        <View style={styles.challengeTagRow}>
          {joinedChallenges.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => setChallengeId((prev) => (prev === c.id ? null : c.id))}
              testID={`composer-challenge-${c.slug}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: challengeId === c.id }}
              style={[styles.challengeTag, challengeId === c.id && styles.challengeTagActive]}
            >
              <Text
                style={[
                  styles.challengeTagText,
                  challengeId === c.id && styles.challengeTagTextActive,
                ]}
              >
                🏆 {c.title}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={styles.composerActions}>
        <Button title={photoUri ? '사진 변경' : '사진 추가'} onPress={pickPhoto} />
        <Button title={posting ? '게시 중…' : '게시'} disabled={posting} onPress={submit} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  composer: {
    marginVertical: 16,
    padding: 12,
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    gap: 8,
  },
  composerInput: {
    minHeight: 44,
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
  },
  composerPreview: { width: '100%', aspectRatio: 1, borderRadius: 12 },
  composerActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  challengeTagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  challengeTag: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.bg,
  },
  challengeTagActive: { borderColor: colors.primary, backgroundColor: colors.surfaceGreen },
  challengeTagText: { fontSize: 12, fontFamily: fonts.medium, color: colors.textSecondary },
  challengeTagTextActive: { color: colors.primaryDeep },
});
