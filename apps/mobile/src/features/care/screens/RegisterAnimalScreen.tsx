// Presentation: 새 길동물 등록 (PRD v2.1 §10.1)
//
// ★핵심은 "바로 프로필을 만들지 않는다"는 것이다. 사진·최소 정보를 받은 뒤 먼저
// 주변 기존 동물을 보여주고 같은 아이인지 물어본다 — 중복 프로필은 한 번 갈라지면
// 기록이 두 곳에 쌓이고 병합은 비가역이라, 만들기 전에 막는 것이 유일한 방어다.
// 서버도 후보 미검토 등록을 거부한다(DUPLICATE_REVIEW_REQUIRED) — UI가 유일한 게이트가 아니다.
import { useEffect, useState } from 'react';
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

import { careService } from '../care-singleton';
import type { Coords, DuplicateCandidate } from '../services/care-service';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pickPhoto as pickFromLibrary } from '@/lib/pick-photo';
import { formatCandidateDistance } from '@/domain/animal-distance';
import { track } from '@/services/analytics';

import { SwipeBack } from '@/components/SwipeBack';
import { colors, fonts, radius } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

type Step = 'form' | 'compare' | 'dog_notice';

interface Props {
  visible: boolean;
  coords: Coords | null;
  /** 발견 탭 하단 카드에서 미리 고른 종·사진 — 열릴 때 폼에 반영한다 */
  initialSpecies?: 'cat' | 'dog';
  initialPhoto?: string | null;
  onClose: () => void;
  onRegistered: (animalId: string) => void;
  /** "같은 동물이에요" — 등록 대신 그 아이의 목격 기록으로 분기한다 */
  onSameAnimal: (animalId: string) => void;
}

export function RegisterAnimalScreen({
  visible,
  coords,
  initialSpecies,
  initialPhoto,
  onClose,
  onRegistered,
  onSameAnimal,
}: Props) {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>('form');
  const [name, setName] = useState('');
  const [species, setSpecies] = useState<'cat' | 'dog'>('cat');
  const [features, setFeatures] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<DuplicateCandidate[]>([]);
  const [reviewed, setReviewed] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // 하단 카드에서 고른 종·사진을 열릴 때 채운다 (닫힌 뒤 reset이 비우므로 매번 다시)
  useEffect(() => {
    if (!visible) return;
    if (initialSpecies) setSpecies(initialSpecies);
    if (initialPhoto) setPhoto(initialPhoto);
  }, [visible]);

  // 아직 검토하지 않은 후보. 전부 검토하면 비교 화면은 등록 진행/재시도 화면이 된다 —
  // 빈 목록을 그대로 두면 제목과 취소만 남은 막다른 화면이 된다(실기 스크린샷으로 확인).
  const remaining = candidates.filter((c) => !reviewed.includes(c.animal_id));

  const reset = () => {
    setStep('form');
    setName('');
    setSpecies('cat');
    setFeatures('');
    setPhoto(null);
    setCandidates([]);
    setReviewed([]);
    setBusy(false);
  };

  const pickPhoto = async () => {
    const uri = await pickFromLibrary();
    if (uri) setPhoto(uri);
  };

  /** 1단계 → 사전 비교. 후보가 없으면 곧장 등록으로 넘어간다. */
  const toCompare = async () => {
    if (!coords) {
      Alert.alert('위치가 필요해요', '주변 아이와 비교하려면 현재 위치가 필요해요.');
      return;
    }
    if (!name.trim()) {
      Alert.alert('이름을 정해주세요', '모르면 특징으로 불러도 괜찮아요 (예: 삼색이).');
      return;
    }
    setBusy(true);
    const result = await careService.findCandidates(coords, species);
    setBusy(false);
    if (!result.ok) {
      Alert.alert('주변을 확인하지 못했어요', result.error.message);
      return;
    }
    setCandidates(result.value);
    if (result.value.length === 0) {
      // 후보가 없어도 강아지는 지자체 신고 안내가 필수다 — 서버가 ack 없이 거부한다
      // (register_community_animal: 'dog report acknowledgement required', 실기 재현).
      if (species === 'dog') setStep('dog_notice');
      else void submit([]);
      return;
    }
    setStep('compare');
  };

  /** 실패해도 지금까지의 입력·검토 결과를 잃지 않게 같은 자리에서 다시 시도한다 */
  const retryable = (title: string, message: string, retry: () => void) => {
    Alert.alert(title, message, [
      { text: '그만두기', style: 'cancel' },
      { text: '다시 시도', onPress: retry },
    ]);
  };

  const markDifferent = (id: string) => {
    // 사용자의 판단 자체가 신호다 — 서버는 등록 시점에 'different' 라벨을 한꺼번에
    // 쌓지만, 그 판단이 언제 몇 번 일어났는지는 여기서만 알 수 있다 (Design §5).
    track('animal_candidate_labeled', { same: false });
    const next = [...reviewed, id];
    setReviewed(next);
    if (next.length >= candidates.length) {
      // 전부 "다른 아이" — 강아지면 지자체 신고 안내를 거쳐야 한다 (건너뛰기 불가)
      if (species === 'dog') setStep('dog_notice');
      else void submit(next);
    }
  };

  const submit = async (reviewedIds: string[], dogAck = false) => {
    if (!coords) return;
    setBusy(true);
    let mediaPaths: string[] = [];
    if (photo) {
      // media-ingest EF가 EXIF·GPS를 물리적으로 소거한 뒤 저장한다 (PRD §12.2)
      const uploaded = await careService.uploadPhoto(photo);
      if (!uploaded.ok) {
        setBusy(false);
        // 여기서 그냥 돌려보내면 후보를 전부 검토한 빈 비교 화면에 갇힌다(실기로 확인).
        // 입력·검토 결과를 그대로 들고 재시도할 길을 준다.
        retryable('사진을 올리지 못했어요', uploaded.error.message, () =>
          void submit(reviewedIds, dogAck),
        );
        return;
      }
      mediaPaths = [uploaded.value];
    }
    const result = await careService.registerAnimal({
      name: name.trim(),
      species,
      coords,
      reviewedCandidateIds: reviewedIds,
      dogReportAcknowledged: dogAck,
      featuresText: features.trim() || null,
      mediaPaths,
    });
    setBusy(false);
    if (!result.ok) {
      retryable('등록하지 못했어요', result.error.message, () => void submit(reviewedIds, dogAck));
      return;
    }
    const id = result.value.id;
    reset();
    onRegistered(id);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SwipeBack onBack={onClose}>
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 48 },
        ]}
        testID="register-animal"
        // 기본값(never)이면 키보드가 떠 있을 때 첫 탭이 키보드 해제에 먹혀
        // 버튼이 눌리지 않는다 — 사용자는 두 번 눌러야 한다(실행으로 확인).
        keyboardShouldPersistTaps="handled"
      >
        {step === 'form' && (
          <>
            <Text style={styles.title}>새 동물 발견하기</Text>
            <Text style={styles.sub}>사진과 몇 가지만 알려주세요. 모르는 건 비워도 돼요.</Text>
            <Text style={styles.hint}>
              이름은 내 별명으로만 저장돼요. 공용 이름은 @animal_… ID로 시작하고, 발견자들의 제안으로 정해져요.
            </Text>

            <Pressable style={styles.photoBox} onPress={() => void pickPhoto()} testID="register-photo">
              {photo ? (
                <Image source={{ uri: photo }} style={styles.photo} />
              ) : (
                <Text style={styles.photoText}>📸 사진 추가</Text>
              )}
            </Pressable>

            <View style={styles.speciesRow}>
              {(['cat', 'dog'] as const).map((s) => (
                <Pressable
                  key={s}
                  testID={`register-species-${s}`}
                  style={[styles.species, species === s && styles.speciesOn]}
                  onPress={() => setSpecies(s)}
                >
                  <Text style={[styles.speciesText, species === s && styles.speciesTextOn]}>
                    {s === 'cat' ? '🐈 고양이' : '🐕 강아지'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              style={styles.input}
              placeholder="내가 부를 이름 (예: 삼색이) — 나만 보여요"
              value={name}
              onChangeText={setName}
              testID="register-name"
            />
            <TextInput
              style={[styles.input, styles.multiline]}
              placeholder="특징 (무늬, 귀 끝 잘림, 목줄 등)"
              value={features}
              onChangeText={setFeatures}
              multiline
              testID="register-features"
            />

            <Pressable
              style={[styles.primary, busy && styles.disabled]}
              onPress={() => void toCompare()}
              disabled={busy}
              testID="register-next"
            >
              <Text style={styles.primaryText}>{busy ? '주변 확인 중…' : '다음'}</Text>
            </Pressable>
          </>
        )}

        {step === 'compare' && remaining.length === 0 && (
          <>
            <Text style={styles.title}>모두 확인했어요</Text>
            {busy ? (
              <Text style={styles.sub}>새 프로필을 만드는 중…</Text>
            ) : (
              <>
                <Text style={styles.sub}>
                  등록이 아직 끝나지 않았어요. 입력한 내용과 확인 결과는 그대로예요.
                </Text>
                <Pressable
                  style={styles.primary}
                  testID="register-retry"
                  onPress={() => void submit(reviewed)}
                >
                  <Text style={styles.primaryText}>다시 등록하기</Text>
                </Pressable>
              </>
            )}
          </>
        )}
        {step === 'compare' && remaining.length > 0 && (
          <>
            <Text style={styles.title}>혹시 이 동물인가요?</Text>
            <Text style={styles.sub}>
              이미 기록된 아이라면 새로 만들지 않고 그 아이의 기록에 이어가요.
            </Text>
            {remaining.map((c) => (
                <View key={c.animal_id} style={styles.candidate} testID={`candidate-${c.handle}`}>
                  {c.media_path && (
                    <Image source={{ uri: MEDIA_BASE + c.media_path }} style={styles.candidatePhoto} />
                  )}
                  <Text style={styles.candidateName}>
                    {c.species === 'cat' ? '🐈' : '🐕'} {c.name}
                  </Text>
                  <Text style={styles.candidateMeta}>
                    {formatCandidateDistance(c.approx_distance_m)} · 기록 {c.sighting_count}개
                  </Text>
                  <Text style={styles.candidateMeta}>
                    마지막 목격:{' '}
                    {c.last_seen_at ? new Date(c.last_seen_at).toLocaleString('ko-KR') : '기록 없음'}
                  </Text>
                  <View style={styles.candidateActions}>
                    <Pressable
                      testID={`candidate-same-${c.handle}`}
                      style={styles.same}
                      onPress={() => {
                        track('animal_candidate_labeled', { same: true });
                        reset();
                        onSameAnimal(c.animal_id);
                      }}
                    >
                      <Text style={styles.sameText}>같은 동물이에요</Text>
                    </Pressable>
                    <Pressable
                      testID={`candidate-diff-${c.handle}`}
                      style={styles.diff}
                      onPress={() => markDifferent(c.animal_id)}
                    >
                      <Text style={styles.diffText}>다른 동물이에요</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
          </>
        )}

        {step === 'dog_notice' && (
          <>
            <Text style={styles.title}>잠깐, 강아지를 발견하셨네요</Text>
            <Text style={styles.sub}>
              주인을 잃은 개는 법적으로 유실물에 해당해요. 지자체(동물보호센터·구청)에
              신고하면 보호자를 찾을 가능성이 크게 올라가고, 보호 조치도 시작돼요.
              {'\n\n'}
              Pawcket 기록은 신고를 대신하지 않아요.
            </Text>
            <Pressable
              style={styles.primary}
              testID="register-dog-ack"
              onPress={() => void submit(reviewed, true)}
            >
              <Text style={styles.primaryText}>안내를 확인했어요 · 등록하기</Text>
            </Pressable>
          </>
        )}

        <Pressable
          style={styles.cancel}
          testID="register-cancel"
          onPress={() => {
            reset();
            onClose();
          }}
        >
          <Text style={styles.cancelText}>취소</Text>
        </Pressable>
      </ScrollView>
      </SwipeBack>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 48, gap: 10 },
  title: { fontSize: 20, fontFamily: fonts.bold, color: colors.textPrimary, marginTop: 8 },
  sub: { fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary, lineHeight: 20 },
  hint: { fontSize: 12, fontFamily: fonts.regular, color: colors.primaryDeep, lineHeight: 18 },
  photoBox: {
    height: 180,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.checkIdle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginTop: 8,
  },
  photo: { width: '100%', height: '100%' },
  photoText: { fontFamily: fonts.medium, fontSize: 14, color: colors.textSecondary },
  speciesRow: { flexDirection: 'row', gap: 8 },
  species: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    alignItems: 'center',
  },
  speciesOn: { backgroundColor: colors.surfaceGreen, borderColor: colors.primary },
  speciesText: { fontFamily: fonts.medium, fontSize: 14, color: colors.textSecondary },
  speciesTextOn: { color: colors.primary },
  input: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: radius.card,
    padding: 12,
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textPrimary,
    backgroundColor: colors.card,
  },
  multiline: { minHeight: 72, textAlignVertical: 'top' },
  primary: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryText: { color: '#ffffff', fontFamily: fonts.bold, fontSize: 15 },
  disabled: { opacity: 0.6 },
  candidate: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: radius.card,
    padding: 12,
    gap: 4,
    marginTop: 8,
  },
  candidatePhoto: { width: '100%', height: 160, borderRadius: radius.card },
  candidateName: { fontFamily: fonts.bold, fontSize: 16, color: colors.textPrimary },
  candidateMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.textSecondary },
  candidateActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  same: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceGreen,
    alignItems: 'center',
  },
  sameText: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  diff: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    alignItems: 'center',
  },
  diffText: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  cancel: { marginTop: 16, paddingVertical: 12, alignItems: 'center' },
  cancelText: { fontFamily: fonts.medium, fontSize: 15, color: colors.textSecondary },
});
