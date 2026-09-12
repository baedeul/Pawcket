// Presentation: 게시물 편집 화면 (시안 08) — 미리보기 · 한 줄 · #해시태그 · 챌린지 연결 · 장소 표시 안 함 · 게시
//
// 홈 + FAB(소스 선택 시트)와 오늘 탭 미션 완료 시트("오늘 기록하기")가 같은 화면을 연다.
// 미션 인증 모드(kind='routine_proof')는 본문이 미리 채워지고, 사진을 더하면 자동 릴스의
// 재료가 된다. 게시 주체는 활성 펫이다(INSERT 정책이 강제).
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';

import { feedService } from '../services/feed-service';
import { ChallengeSelectSheet } from './ChallengeSelectSheet';
import { challengeService } from '@/features/challenges/services/challenge-service';
import { useActivePet } from '@/features/pets/active-pet-context';
import { pickPhoto } from '@/lib/pick-photo';
import { Screen } from '@/components/Screen';
import { SwipeBack } from '@/components/SwipeBack';
import { PillButton, ScreenHeader } from '@/components/ui';
import {
  IcCamera,
  IcChevronDown,
  IcChevronRight,
  IcHash,
  IcPinOff,
  IcTrophy,
} from '@/components/icons';
import { colors, fonts, radius, shadow } from '@/theme';

export interface ComposeInitial {
  kind?: 'photo' | 'routine_proof';
  /** 게시 주체 펫 — 없으면 활성 펫. 미션 인증샷은 미션을 완료한 펫으로 고정한다 */
  petId?: string | null;
  photoUri?: string | null;
  body?: string;
  challengeId?: string | null;
}

export interface PostedInfo {
  postId: string;
  kind: 'photo' | 'routine_proof';
  challengeTitle: string | null;
}

interface Props {
  /** null이면 닫힘. 객체면 그 값으로 초기화해 연다. */
  initial: ComposeInitial | null;
  onClose: () => void;
  onPosted: (info: PostedInfo) => void;
}

export function PostEditorScreen({ initial, onClose, onPosted }: Props) {
  const { activePetId } = useActivePet();
  const [body, setBody] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [posting, setPosting] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const kind = initial?.kind ?? 'photo';

  // 열릴 때마다 초기값으로 — 이전 편집이 다음 게시물에 새면 안 된다
  useEffect(() => {
    if (initial) {
      setBody(initial.body ?? '');
      setPhotoUri(initial.photoUri ?? null);
      setChallengeId(initial.challengeId ?? null);
      setPosting(false);
    }
  }, [initial]);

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
  const challenges = challengesQuery.data ?? [];
  const selected = challenges.find((c) => c.id === challengeId) ?? null;

  const submit = async () => {
    const postPetId = initial?.petId ?? activePetId;
    if (!postPetId) {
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
      petId: postPetId,
      photo: photoUri ? { uri: photoUri } : null,
      challengeId,
      kind,
    });
    setPosting(false);
    if (!result.ok) {
      Alert.alert('게시 실패', result.error.message);
      return;
    }
    onPosted({ postId: result.value, kind, challengeTitle: selected?.title ?? null });
  };

  const changePhoto = async () => {
    const uri = await pickPhoto();
    if (uri) setPhotoUri(uri);
  };

  return (
    <Modal visible={initial != null} animationType="slide" onRequestClose={onClose}>
      <SwipeBack onBack={onClose}>
      <Screen withBottom testID="post-editor">
        <ScreenHeader
          title={kind === 'routine_proof' ? '미션 인증하기' : '게시물 만들기'}
          onBack={onClose}
          backTestID="composer-back"
          right={
            <PillButton
              title={posting ? '게시 중…' : '게시'}
              small
              onPress={() => void submit()}
              disabled={posting}
              testID="composer-submit"
            />
          }
        />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* 미디어 미리보기 */}
          {photoUri ? (
            <View style={styles.previewWrap}>
              <Image source={{ uri: photoUri }} style={styles.preview} />
              <View style={styles.countBadge}>
                <Text style={styles.countText}>1 / 1</Text>
              </View>
              <Pressable style={styles.changePhoto} onPress={() => void changePhoto()} accessibilityRole="button" accessibilityLabel="사진 변경">
                <IcCamera width={18} height={18} color={colors.textPrimary} />
                <Text style={styles.changePhotoText}>변경</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              style={styles.addPhoto}
              onPress={() => void changePhoto()}
              testID="composer-add-photo"
              accessibilityRole="button"
              accessibilityLabel="사진 추가"
            >
              <IcCamera width={34} height={34} color={colors.coral} />
              <Text style={styles.addPhotoText}>
                {kind === 'routine_proof' ? '인증샷을 추가해 주세요' : '사진 추가 (선택)'}
              </Text>
            </Pressable>
          )}

          {/* 본문 */}
          <View style={styles.bodyCard}>
            <TextInput
              ref={inputRef}
              style={styles.bodyInput}
              placeholder={kind === 'routine_proof' ? '오늘의 미션을 한 줄로 남겨보세요' : '오늘의 순간을 공유해 보세요'}
              placeholderTextColor={colors.textDisabled}
              value={body}
              onChangeText={setBody}
              multiline
              testID="composer-body-input"
              accessibilityLabel="게시물 내용"
            />
          </View>

          {/* 옵션 행 */}
          <Pressable
            style={styles.optionRow}
            onPress={() => {
              setBody((b) => (b.endsWith('#') ? b : `${b}${b && !b.endsWith(' ') ? ' ' : ''}#`));
              inputRef.current?.focus();
            }}
            accessibilityRole="button"
            accessibilityLabel="해시태그 추가"
          >
            <View style={styles.optionIcon}><IcHash width={20} height={20} color={colors.coral} /></View>
            <Text style={styles.optionLabel}>#해시태그 추가</Text>
            <IcChevronRight width={20} height={20} color={colors.coral} />
          </Pressable>
          <Pressable
            style={styles.optionRow}
            onPress={() => setSelecting(true)}
            testID="composer-challenge-open"
            accessibilityRole="button"
            accessibilityLabel={selected ? `챌린지 연결: ${selected.title}` : '챌린지 연결'}
          >
            <View style={styles.optionIcon}><IcTrophy width={20} height={20} color={colors.coral} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.optionLabel}>챌린지 연결</Text>
              {selected && <Text style={styles.optionSub}>{selected.title}</Text>}
            </View>
            <IcChevronRight width={20} height={20} color={colors.coral} />
          </Pressable>
          <Pressable
            style={styles.optionRow}
            onPress={() => Alert.alert('장소 표시 안 함', '사진의 위치 정보(EXIF·GPS)는 올릴 때 지워지고, 게시물에 장소가 표시되지 않아요.')}
            accessibilityRole="button"
            accessibilityLabel="장소 표시 안 함"
          >
            <View style={styles.optionIcon}><IcPinOff width={20} height={20} color={colors.coral} /></View>
            <Text style={styles.optionLabel}>장소 표시 안 함</Text>
            <IcChevronRight width={20} height={20} color={colors.coral} />
          </Pressable>

          <View style={styles.visibilityPill}>
            <Text style={styles.visibilityText}>공개 · 모두에게 보임</Text>
            <IcChevronDown width={16} height={16} color="#ffffff" />
          </View>
        </ScrollView>
      </Screen>
      </SwipeBack>
      <ChallengeSelectSheet
        visible={selecting}
        challenges={challenges}
        joinedIds={participationsQuery.data ?? new Set<string>()}
        selectedId={challengeId}
        onSelect={setChallengeId}
        onClose={() => setSelecting(false)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48, gap: 14 },
  previewWrap: { borderRadius: radius.cardLg, overflow: 'hidden', ...shadow.card },
  preview: { width: '100%', aspectRatio: 1, backgroundColor: colors.checkIdle },
  countBadge: { position: 'absolute', top: 14, left: 14, backgroundColor: colors.coral, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5 },
  countText: { color: '#ffffff', fontSize: 13, fontFamily: fonts.bold },
  changePhoto: { position: 'absolute', right: 14, bottom: 14, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.creamOverlay, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 7 },
  changePhotoText: { fontSize: 13, fontFamily: fonts.medium, color: colors.textPrimary },
  addPhoto: { height: 180, borderRadius: radius.cardLg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.coral, backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center', gap: 10 },
  addPhotoText: { fontSize: 14, fontFamily: fonts.medium, color: colors.coralText },
  bodyCard: { backgroundColor: colors.card, borderRadius: radius.cardLg, padding: 16, minHeight: 150, ...shadow.card },
  bodyInput: { fontSize: 16, lineHeight: 24, fontFamily: fonts.regular, color: colors.textPrimary, minHeight: 110, textAlignVertical: 'top' },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.cardLg, backgroundColor: colors.surfaceGreen },
  optionIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center' },
  optionLabel: { flex: 1, fontSize: 16, fontFamily: fonts.medium, color: colors.textPrimary },
  optionSub: { fontSize: 12, fontFamily: fonts.regular, color: colors.primaryDeep, marginTop: 2 },
  visibilityPill: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 10, marginTop: 6 },
  visibilityText: { color: '#ffffff', fontSize: 14, fontFamily: fonts.bold },
});
