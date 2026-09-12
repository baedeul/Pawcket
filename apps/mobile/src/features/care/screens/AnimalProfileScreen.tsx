// Presentation: 길동물 공동 프로필 (PRD v2.1 §9.2 — 일상 | 돌봄 | 정보)
//
// 프로필의 주체는 동물 자체다. 소유자가 없으므로 "내 펫" 화면과 달리 편집 버튼이 없고,
// 정보는 Wiki식 제안으로만 바뀐다. XP·배지는 부르지 않는다 — 돌봄 신뢰도는 별도 축이다.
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
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { careService } from '../care-singleton';
import type { CareLogEntry, SightingKind } from '../services/care-service';
import { InfoEditSheet } from '../components/InfoEditSheet';
import { ReportSheet } from '@/features/feed/components/ReportSheet';
import { feedService } from '@/features/feed/services/feed-service';
import { pickPhoto as pickFromLibrary } from '@/lib/pick-photo';
import { track } from '@/services/analytics';
import { currentUserId } from '@/services/session';
import { Center } from '@/components/Center';
import { TimeInputSheet } from '@/components/TimeInputSheet';
import { SwipeBack } from '@/components/SwipeBack';
import { IcArrowLeft } from '@/components/icons';
import { colors, fonts, radius } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

const CARE_KINDS: { kind: SightingKind; label: string; icon: string }[] = [
  { kind: 'fed', label: '밥', icon: '🍚' },
  { kind: 'watered', label: '물', icon: '💧' },
  { kind: 'sighted', label: '목격', icon: '👀' },
  { kind: 'med', label: '약', icon: '💊' },
];

const FIELD_LABELS: Record<string, string> = {
  name: '공용 이름',
  sex: '성별',
  neutered: '중성화',
  features_text: '특징',
  area_label: '활동 지역',
};

interface Props {
  animalId: string | null;
  onClose: () => void;
}

export function AnimalProfileScreen({ animalId, onClose }: Props) {
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const [editing, setEditing] = useState<{ field: string; current: string | null } | null>(null);
  const [tab, setTab] = useState<'daily' | 'care' | 'info'>('daily');
  const [reporting, setReporting] = useState(false);

  const animalQuery = useQuery({
    queryKey: ['care-animal', animalId],
    enabled: animalId != null,
    queryFn: async () => {
      const r = await careService.getAnimal(animalId!);
      return r.ok ? r.value : null;
    },
  });
  const careLogQuery = useQuery({
    queryKey: ['care-log', animalId],
    enabled: animalId != null,
    queryFn: async () => {
      const r = await careService.listCareLog(animalId!);
      return r.ok ? r.value : ([] as CareLogEntry[]);
    },
  });
  const postsQuery = useQuery({
    queryKey: ['care-posts', animalId],
    enabled: animalId != null,
    queryFn: async () => {
      const r = await careService.listAnimalPosts(animalId!);
      return r.ok ? r.value : [];
    },
  });
  // 내 별명 (V1.1) — 나에게만 보인다. 공용 이름(Wiki)과 다른 축.
  const aliasQuery = useQuery({
    queryKey: ['animal-alias', animalId],
    // 헤더에도 쓰므로 항상 읽는다 — 발견자는 어디서나 별명으로 본다 (0032)
    enabled: animalId != null,
    queryFn: async () => {
      const r = await careService.getAlias(animalId!);
      return r.ok ? r.value : null;
    },
  });
  const [editingAlias, setEditingAlias] = useState(false);

  const reminderQuery = useQuery({
    queryKey: ['care-reminder', animalId],
    enabled: animalId != null && tab === 'care',
    queryFn: async () => {
      const r = await careService.getCareReminder(animalId!);
      return r.ok ? r.value : null;
    },
  });
  // 자기 제안에는 승인 버튼을 띄우지 않는다 — 서버가 반드시 거절하는 버튼이다
  // (proposed_by <> resolved_by, DB check). 누구인지 알아야 가릴 수 있다.
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const r = await currentUserId();
      return r.ok ? r.value : null;
    },
  });
  const editsQuery = useQuery({
    queryKey: ['care-edits', animalId],
    enabled: animalId != null && tab === 'info',
    queryFn: async () => {
      const r = await careService.listPendingEdits(animalId!);
      return r.ok ? r.value : [];
    },
  });

  const animal = animalQuery.data;

  // 발견 → 프로필 진입은 이 기능의 핵심 퍼널이다. 모달이 열릴 때 한 번만 발행한다
  // (탭 전환·재렌더로 중복 발화하지 않게 animalId만 의존한다).
  useEffect(() => {
    if (animalId) track('animal_profile_viewed', { animal_id: animalId });
  }, [animalId]);

  /** 돌봄 기록 — 최근 기록이 있으면 확인을 받고 force로 다시 부른다 (PRD §10.5) */
  const record = async (kind: SightingKind, force = false) => {
    if (!animalId) return;
    const result = await careService.logCare({ type: 'community_animal', id: animalId }, kind, null, {
      force,
    });
    if (!result.ok) {
      Alert.alert('기록하지 못했어요', result.error.message);
      return;
    }
    if (!result.value.logged) {
      const who = result.value.recentRecorder ? `@${result.value.recentRecorder}님이` : '누군가';
      const mins = result.value.recentMinutesAgo ?? 0;
      Alert.alert(
        '최근 기록이 있어요',
        `${mins}분 전 ${who} 기록했어요.\n추가로 하지 않아도 괜찮을 수 있어요.`,
        [
          { text: '괜찮아요', style: 'cancel' },
          { text: '그래도 기록', onPress: () => void record(kind, true) },
        ],
      );
      return;
    }
    queryClient.invalidateQueries({ queryKey: ['care-log', animalId] });
    // 돌봄 기록으로 contributor가 된다 — 스위처·프로필 탭 "돌보는 길동물" 반영
    queryClient.invalidateQueries({ queryKey: ['my-cared-animals'] });
    queryClient.invalidateQueries({ queryKey: ['care-animal', animalId] });
    queryClient.invalidateQueries({ queryKey: ['care-nearby'] });
  };

  /** 돌봄 알림 — 이 아이에게 갈 시간을 자기 자신에게 건다 (0029).
   *  Alert.prompt는 iOS 전용이라 Android에선 아무것도 뜨지 않았다 → 공용 시트 (#19) */
  const [reminderSheet, setReminderSheet] = useState(false);
  const editReminder = () => {
    if (!animalId) return;
    setReminderSheet(true);
  };
  const submitReminder = async (value: string | null) => {
    setReminderSheet(false);
    if (!animalId) return;
    const result = value
      ? await careService.setCareReminder({ type: 'community_animal', id: animalId }, `${value}:00`)
      : await careService.clearCareReminder(animalId);
    if (!result.ok) {
      // 기록 전이면 Contributor가 아니라 RLS가 막는다 — 그 사정을 그대로 알려준다
      Alert.alert(
        '알림을 설정하지 못했어요',
        `${result.error.message}\n\n이 아이를 한 번이라도 기록하면 알림을 걸 수 있어요.`,
      );
      return;
    }
    queryClient.invalidateQueries({ queryKey: ['care-reminder', animalId] });
  };

  const propose = async (field: string, value: string) => {
    if (!animalId) return;
    setEditing(null);
    const r = await careService.proposeInfoEdit(
      { type: 'community_animal', id: animalId },
      field as 'name',
      value,
    );
    if (!r.ok) {
      Alert.alert('제안하지 못했어요', r.error.message);
      return;
    }
    queryClient.invalidateQueries({ queryKey: ['care-edits', animalId] });
  };

  const resolve = async (editId: string, approve: boolean) => {
    const r = await careService.resolveInfoEdit(editId, approve);
    if (!r.ok) {
      Alert.alert('처리하지 못했어요', r.error.message);
      return;
    }
    queryClient.invalidateQueries({ queryKey: ['care-edits', animalId] });
    queryClient.invalidateQueries({ queryKey: ['care-animal', animalId] });
  };

  return (
    <Modal visible={animalId != null} animationType="slide" onRequestClose={onClose}>
      <SwipeBack onBack={onClose}>
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 48 },
        ]}
        testID="animal-profile"
        // 기본값(never)이면 키보드가 떠 있을 때 첫 탭이 키보드 해제에 먹혀
        // 버튼이 눌리지 않는다 — 사용자는 두 번 눌러야 한다(실행으로 확인).
        keyboardShouldPersistTaps="handled"
      >
        {/* 좌상단 뒤로 화살표 — 하단 닫기 버튼 대체 (2026-08-22 요청). testID는 E2E 호환 유지 */}
        <Pressable
          testID="animal-profile-close"
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="뒤로"
          hitSlop={10}
          style={styles.backButton}
        >
          <IcArrowLeft width={26} height={26} color={colors.textPrimary} />
        </Pressable>
        {!animal ? (
          <Center text={animalQuery.isLoading ? '불러오는 중…' : '프로필을 찾을 수 없어요.'} />
        ) : (
          <>
            <Text style={styles.name} testID="animal-profile-name">
              {animal.species === 'cat' ? '🐈' : '🐕'} {aliasQuery.data ?? animal.name}
              {animal.is_verified ? ' ✔' : ''}
            </Text>
            <Text style={styles.handle}>
              @{animal.handle}
              {/* 별명으로 보고 있을 때 공용 이름을 병기 — 두 축이 다르다는 걸 화면이 말한다 */}
              {aliasQuery.data && aliasQuery.data !== animal.name ? ` · 공용 이름 ${animal.name}` : ''}
            </Text>
            <Text style={styles.meta}>
              {animal.area_label ?? '활동 지역 미상'}에서 지내는{' '}
              {animal.species === 'cat' ? '길고양이' : '길강아지'}
            </Text>
            <Text style={styles.meta}>
              마지막 목격:{' '}
              {animal.last_seen_at
                ? new Date(animal.last_seen_at).toLocaleString('ko-KR')
                : '기록 없음'}
            </Text>
            <Text style={styles.stats}>
              👥 Contributors {animal.contributor_count} · 📖 기록 {animal.sighting_count}
            </Text>

            <View style={styles.tabs}>
              {(
                [
                  ['daily', '일상'],
                  ['care', '돌봄'],
                  ['info', '정보'],
                ] as const
              ).map(([key, label]) => (
                <Pressable
                  key={key}
                  testID={`animal-tab-${key}`}
                  onPress={() => setTab(key)}
                  style={[styles.tab, tab === key && styles.tabOn]}
                >
                  <Text style={[styles.tabText, tab === key && styles.tabTextOn]}>{label}</Text>
                </Pressable>
              ))}
            </View>

            {tab === 'daily' && (
              <View testID="animal-daily">
                <AnimalComposer
                  animalId={animalId}
                  onPosted={() => {
                    queryClient.invalidateQueries({ queryKey: ['care-posts', animalId] });
                    queryClient.invalidateQueries({ queryKey: ['care-animal', animalId] });
                  }}
                />
                {(postsQuery.data ?? []).length === 0 ? (
                  <Text style={styles.empty}>
                    아직 일상 기록이 없어요. 이 아이의 첫 순간을 남겨보세요.
                  </Text>
                ) : (
                  (postsQuery.data ?? []).map((p) => (
                    <View key={p.id} style={styles.post}>
                      {p.post_media?.[0] && (
                        <Image
                          source={{ uri: MEDIA_BASE + p.post_media[0].storage_path }}
                          style={styles.postImage}
                        />
                      )}
                      {p.body ? <Text style={styles.postBody}>{p.body}</Text> : null}
                      <Text style={styles.postMeta}>
                        ❤️ {p.like_count} · 💬 {p.comment_count}
                      </Text>
                    </View>
                  ))
                )}
              </View>
            )}

            {tab === 'care' && (
              <View testID="animal-care">
                <Text style={styles.sectionTitle}>오늘의 {aliasQuery.data ?? animal.name}</Text>
                <View style={styles.careBoard}>
                  {CARE_KINDS.map(({ kind, label, icon }) => {
                    const last = (careLogQuery.data ?? []).find(
                      (e) =>
                        e.kind === kind &&
                        new Date(e.created_at).toDateString() === new Date().toDateString(),
                    );
                    return (
                      <View key={kind} style={styles.careRow}>
                        <Text style={styles.careLabel}>
                          {icon} {label}
                        </Text>
                        <Text style={styles.careValue}>
                          {last
                            ? `✅ ${new Date(last.created_at).toLocaleTimeString('ko-KR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}${last.recorder_handle ? ` @${last.recorder_handle}` : ''}`
                            : '기록 없음'}
                        </Text>
                        <Pressable
                          testID={`care-log-${kind}`}
                          style={styles.careButton}
                          onPress={() => void record(kind)}
                        >
                          <Text style={styles.careButtonText}>기록</Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
                <Text style={styles.note}>
                  같은 기록이 최근에 있으면 알려드려요. 판단은 여러분의 몫이에요.
                </Text>

                <Pressable
                  style={styles.infoRow}
                  testID="care-reminder"
                  onPress={editReminder}
                >
                  <Text style={styles.infoLabel}>돌봄 알림</Text>
                  <Text style={styles.infoValue}>{reminderQuery.data ?? '없음'}</Text>
                  <Text style={styles.infoEdit}>{reminderQuery.data ? '변경' : '설정'}</Text>
                </Pressable>
              </View>
            )}

            {tab === 'info' && (
              <View testID="animal-info">
                {/* 내 별명 — 즉시 반영, 승인 불필요. 공용 필드들과 시각적으로 구분되게 맨 위. */}
                <Pressable
                  style={styles.infoRow}
                  testID="animal-info-alias"
                  onPress={() => setEditingAlias(true)}
                >
                  <Text style={styles.infoLabel}>내 별명</Text>
                  <Text style={styles.infoValue}>{aliasQuery.data ?? '없음'}</Text>
                  <Text style={styles.infoEdit}>나만 보여요</Text>
                </Pressable>
                {(
                  [
                    ['name', animal.name],
                    ['sex', animal.sex],
                    ['neutered', animal.neutered],
                    ['features_text', animal.features_text],
                    ['area_label', animal.area_label],
                  ] as const
                ).map(([field, value]) => (
                  <Pressable
                    key={field}
                    style={styles.infoRow}
                    testID={`animal-info-${field}`}
                    onPress={() => setEditing({ field, current: value ?? null })}
                  >
                    <Text style={styles.infoLabel}>{FIELD_LABELS[field]}</Text>
                    <Text style={styles.infoValue}>{value ?? '모름'}</Text>
                    <Text style={styles.infoEdit}>수정 제안</Text>
                  </Pressable>
                ))}

                {(editsQuery.data ?? []).length > 0 && (
                  <>
                    <Text style={styles.sectionTitle}>확인이 필요한 제안</Text>
                    {(editsQuery.data ?? []).map((e) => (
                      <View key={e.id} style={styles.editRow} testID={`animal-edit-${e.field}`}>
                        <Text style={styles.editText}>
                          {FIELD_LABELS[e.field] ?? e.field}: {e.old_value ?? '모름'} →{' '}
                          {e.new_value}
                        </Text>
                        {e.proposed_by && e.proposed_by === meQuery.data ? (
                          <Text style={styles.editMine} testID={`animal-edit-mine-${e.field}`}>
                            내 제안 · 다른 발견자의 확인을 기다려요
                          </Text>
                        ) : (
                          <View style={styles.editActions}>
                            <Pressable
                              onPress={() => void resolve(e.id, true)}
                              testID={`animal-edit-approve-${e.field}`}
                            >
                              <Text style={styles.approve}>동의</Text>
                            </Pressable>
                            <Pressable
                              onPress={() => void resolve(e.id, false)}
                              testID={`animal-edit-reject-${e.field}`}
                            >
                              <Text style={styles.reject}>아니에요</Text>
                            </Pressable>
                          </View>
                        )}
                      </View>
                    ))}
                  </>
                )}
              </View>
            )}

            <Pressable
              testID="animal-report"
              style={styles.reportRow}
              onPress={() => setReporting(true)}
            >
              <Text style={styles.reportText}>이 프로필 신고</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
      </SwipeBack>

      <InfoEditSheet
        visible={editingAlias}
        fieldLabel="내 별명"
        sub="나에게만 보이는 이름이에요. 바로 반영되고, 공용 이름은 바뀌지 않아요."
        submitLabel="저장"
        currentValue={aliasQuery.data ?? null}
        onCancel={() => setEditingAlias(false)}
        onClear={() => {
          setEditingAlias(false);
          if (!animalId) return;
          void careService.clearAlias(animalId).then(() => {
            queryClient.invalidateQueries({ queryKey: ['animal-alias', animalId] });
            queryClient.invalidateQueries({ queryKey: ['my-cared-animals'] });
          });
        }}
        onSubmit={(value) => {
          setEditingAlias(false);
          if (!animalId) return;
          void careService
            .setAlias({ type: 'community_animal', id: animalId }, value)
            .then((r) => {
              if (!r.ok) {
                Alert.alert('별명을 짓지 못했어요', r.error.message);
                return;
              }
              queryClient.invalidateQueries({ queryKey: ['animal-alias', animalId] });
              queryClient.invalidateQueries({ queryKey: ['my-cared-animals'] });
            });
        }}
      />

      <InfoEditSheet
        visible={editing != null}
        fieldLabel={FIELD_LABELS[editing?.field ?? ''] ?? '정보'}
        currentValue={editing?.current ?? null}
        onCancel={() => setEditing(null)}
        onSubmit={(value) => void propose(editing!.field, value)}
      />

      <TimeInputSheet
        visible={reminderSheet}
        title="돌봄 알림"
        description="몇 시에 알려드릴까요?"
        initial={reminderQuery.data ?? null}
        clearLabel={reminderQuery.data ? '알림 끄기' : undefined}
        onSubmit={(v) => void submitReminder(v)}
        onClose={() => setReminderSheet(false)}
      />
      <ReportSheet
        visible={reporting}
        onClose={() => setReporting(false)}
        onSelect={async (reason) => {
          setReporting(false);
          if (!animalId) return;
          const r = await feedService.report('community_animal', animalId, reason);
          Alert.alert(
            r.ok ? '신고를 접수했어요' : '신고하지 못했어요',
            r.ok ? '확인 후 조치할게요.' : r.error.message,
          );
        }}
      />
    </Modal>
  );
}

/** 길동물 일상 게시 — 이 아이의 프로필에 남기는 글이지 내 펫의 글이 아니다.
 *
 *  주체가 다르므로 FeedScreen의 컴포저를 그대로 쓰지 않는다: 활성 펫을 요구하지 않고
 *  (펫이 없는 사용자도 길동물은 기록한다), XP·배지도 부르지 않는다 — 돌봄 신뢰도는
 *  별도 축이다(PRD v2.1 §13). 사진은 media-ingest EF가 EXIF/GPS를 소거한 뒤 저장한다.
 */
function AnimalComposer({
  animalId,
  onPosted,
}: {
  animalId: string | null;
  onPosted: () => void;
}) {
  const [body, setBody] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);

  const pickPhoto = async () => {
    // 사진 권한은 선택 시점에 요청한다 (PRD §8.4)
    const uri = await pickFromLibrary();
    if (uri) setPhotoUri(uri);
  };

  const submit = async () => {
    if (!animalId) return;
    if (!body.trim() && !photoUri) {
      Alert.alert('내용이나 사진을 추가해 주세요');
      return;
    }
    setPosting(true);
    let media: { storage_path: string }[] = [];
    if (photoUri) {
      const uploaded = await careService.uploadPhoto(photoUri);
      if (!uploaded.ok) {
        setPosting(false);
        Alert.alert('사진을 올리지 못했어요', uploaded.error.message);
        return;
      }
      media = [{ storage_path: uploaded.value }];
    }
    const result = await careService.createAnimalPost(
      { type: 'community_animal', id: animalId },
      body.trim(),
      { media },
    );
    setPosting(false);
    if (!result.ok) {
      // 기록한 적 없는 사람은 Contributor가 아니라 서버가 막는다 — 그 사정을 그대로 알린다
      Alert.alert(
        '게시하지 못했어요',
        `${result.error.message}\n\n이 아이를 한 번이라도 기록하면 일상을 남길 수 있어요.`,
      );
      return;
    }
    setBody('');
    setPhotoUri(null);
    onPosted();
  };

  return (
    <View style={styles.composer} testID="animal-composer">
      <TextInput
        style={styles.composerInput}
        placeholder="오늘 이 아이는 어땠나요?"
        value={body}
        onChangeText={setBody}
        multiline
        testID="animal-composer-body"
      />
      {photoUri && <Image source={{ uri: photoUri }} style={styles.composerPhoto} />}
      <View style={styles.composerRow}>
        <Pressable onPress={() => void pickPhoto()} testID="animal-composer-photo">
          <Text style={styles.composerPhotoText}>{photoUri ? '사진 변경' : '사진 추가'}</Text>
        </Pressable>
        <Pressable
          onPress={() => void submit()}
          disabled={posting}
          testID="animal-composer-submit"
        >
          <Text style={[styles.composerSubmit, posting && styles.composerSubmitOff]}>
            {posting ? '올리는 중…' : '남기기'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  editMine: { fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 6 },
  composer: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: radius.card,
    padding: 12,
    marginBottom: 12,
    gap: 8,
  },
  composerInput: {
    minHeight: 44,
    fontSize: 15,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
  },
  composerPhoto: { width: '100%', height: 160, borderRadius: radius.card },
  composerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  composerPhotoText: { fontSize: 14, fontFamily: fonts.medium, color: colors.textSecondary },
  composerSubmit: { fontSize: 15, fontFamily: fonts.bold, color: colors.primary },
  composerSubmitOff: { color: colors.textSecondary },
  container: { padding: 16, paddingBottom: 48, gap: 4 },
  name: { fontSize: 22, fontFamily: fonts.bold, color: colors.textPrimary, marginTop: 8 },
  handle: { fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary },
  meta: { fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 2 },
  stats: { fontSize: 13, fontFamily: fonts.medium, color: colors.textPrimary, marginTop: 8 },
  tabs: { flexDirection: 'row', gap: 8, marginTop: 16, marginBottom: 8 },
  tab: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  tabOn: { backgroundColor: colors.surfaceGreen, borderColor: colors.primary },
  tabText: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  tabTextOn: { color: colors.primary },
  sectionTitle: {
    fontSize: 15,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    marginTop: 14,
    marginBottom: 8,
  },
  empty: { fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary, paddingVertical: 20 },
  post: { marginBottom: 14, gap: 4 },
  postImage: { width: '100%', height: 220, borderRadius: radius.card },
  postBody: { fontSize: 14, fontFamily: fonts.regular, color: colors.textPrimary },
  postMeta: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary },
  careBoard: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: radius.card,
    padding: 12,
    gap: 10,
  },
  careRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  careLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.textPrimary, width: 64 },
  careValue: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary },
  careButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceGreen,
  },
  careButtonText: { fontFamily: fonts.medium, fontSize: 12, color: colors.primary },
  note: { fontSize: 11, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 8 },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.cardBorder,
  },
  infoLabel: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary, width: 72 },
  infoValue: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.textPrimary },
  infoEdit: { fontFamily: fonts.medium, fontSize: 12, color: colors.primary },
  editRow: {
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.card,
    padding: 12,
    marginBottom: 8,
    gap: 8,
  },
  editText: { fontFamily: fonts.regular, fontSize: 13, color: colors.textPrimary },
  editActions: { flexDirection: 'row', gap: 16 },
  approve: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  reject: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  reportRow: { marginTop: 20, paddingVertical: 10 },
  reportText: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary },
  backButton: { alignSelf: 'flex-start', paddingVertical: 6, paddingRight: 12, marginBottom: 2 },
});
