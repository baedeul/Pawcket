// Presentation: 숏폼 업로드 시트 (시안) — "영상에 한 줄을 더해보세요" · 챌린지 칩 · 공개 설정 · 공유하기
// 편집 화면(ShortEditorScreen)에서 넘어온 초안(ShortDraft)에 한 줄과 챌린지를 받는다. 업로드는 shortsService.upload.
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';

import { shortsService } from '../services/shorts-service';
import { editSummary, formatClock, rangeLengthMs, type ShortDraft } from '@/domain/video-trim';
import { challengeService } from '@/features/challenges/services/challenge-service';
import { useActivePet } from '@/features/pets/active-pet-context';
import { BottomSheet, Chip, PillButton } from '@/components/ui';
import { IcChevronDown } from '@/components/icons';
import { colors, fonts, radius } from '@/theme';

interface Props {
  /** 편집 초안 — null이면 닫힘 */
  draft: ShortDraft | null;
  onClose: () => void;
  onUploaded: () => void;
}

export function ShortUploadSheet({ draft, onClose, onUploaded }: Props) {
  const { activePetId } = useActivePet();
  const [body, setBody] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (draft) {
      setBody('');
      setChallengeId(null);
      setUploading(false);
    }
  }, [draft]);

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
  const joined = (challengesQuery.data ?? []).filter((c) => participationsQuery.data?.has(c.id));

  const submit = async () => {
    if (!draft || !activePetId) return;
    setUploading(true);
    const result = await shortsService.upload({ draft, petId: activePetId, body: body.trim() || null, challengeId });
    setUploading(false);
    if (!result.ok) {
      Alert.alert('업로드 실패', result.error.message);
      return;
    }
    onUploaded();
  };

  return (
    <BottomSheet visible={draft != null} onClose={uploading ? () => {} : onClose} testID="short-upload-sheet">
      {draft && (
        <Text style={styles.summary} testID="short-upload-summary">
          {formatClock(rangeLengthMs(draft.range))}
          {editSummary(draft).trimmed ? ' · 잘라냄' : ''}
          {draft.mute ? ' · 소리 끔' : ''}
        </Text>
      )}
      <TextInput
        style={styles.input}
        placeholder="영상에 한 줄을 더해보세요"
        placeholderTextColor={colors.coralText}
        value={body}
        onChangeText={setBody}
        multiline
        testID="short-upload-body"
        accessibilityLabel="영상 설명"
      />
      <View style={styles.row}>
        <View style={styles.chips}>
          {joined.length === 0 ? (
            <Text style={styles.hint}>참가 중인 챌린지가 없어요</Text>
          ) : (
            joined.map((c) => (
              <Chip
                key={c.id}
                label={c.title}
                tone="green"
                selected={challengeId === c.id}
                onPress={() => setChallengeId((prev) => (prev === c.id ? null : c.id))}
                testID={`short-upload-challenge-${c.slug}`}
              />
            ))
          )}
        </View>
        <View style={styles.visibility}>
          <Text style={styles.visibilityText}>공개 설정</Text>
          <IcChevronDown width={16} height={16} color={colors.textSecondary} />
        </View>
      </View>
      <PillButton
        title={uploading ? '업로드 중…' : '공유하기'}
        onPress={() => void submit()}
        disabled={uploading}
        testID="short-upload-submit"
        style={styles.submit}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  summary: { fontSize: 13, fontFamily: fonts.medium, color: colors.textSecondary, marginBottom: 10 },
  input: {
    backgroundColor: colors.coralSoft,
    borderRadius: radius.card,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 56,
    fontSize: 15,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
  },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 14, gap: 10 },
  chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary },
  visibility: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  visibilityText: { fontSize: 13, fontFamily: fonts.medium, color: colors.textSecondary },
  submit: { marginTop: 18 },
});
