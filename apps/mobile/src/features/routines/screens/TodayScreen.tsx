// Presentation: 오늘 탭 — 미션·스트릭 (PRD v2.0 §7.2, Design v2.0 §5.1)
// v2.0 재포장: 루틴 엔진(낙관적 UI·오프라인 큐·가족 동시성)은 무수정, 표기를 "미션"으로.
// 스트릭·XP는 서버 단일 소스(get_streak·pet_xp_ledger — 0016), 완료 후 배지 판정 호출.
import { useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { routineService } from '../services/routine-service-instance';
import type { Routine } from '../services/routine-service';
import { RoutineCard } from '../components/RoutineCard';
import { Composer } from '@/features/feed/components/Composer';
import { feedService } from '@/features/feed/services/feed-service';
import { pickPhoto } from '@/lib/pick-photo';
import { track } from '@/services/analytics';
import { Center } from '@/components/Center';
import { Screen } from '@/components/Screen';
import { petService, type Pet } from '@/features/pets/services/pet-service';
import { useActivePet } from '@/features/pets/active-pet-context';
import { careService } from '@/features/pets/services/care-service';
import { settingsService } from '@/features/settings/services/settings-service';
import { xpService } from '@/features/xp/services/xp-service';
import { pushService } from '@/services/push';
import { slotFor } from '@/domain/routine-slots';
import { colors, fonts, radius } from '@/theme';

const TZ = 'Asia/Seoul';

/** 슬롯 키 안전 계산 — slots 결측 per_time 루틴이 있어도 렌더가 throw하지 않는다 (Act-2) */
function safeSlot(r: Routine): { key: string; timeLabel: string | null } {
  try {
    const slot = slotFor(r.slot_scheme, r.slots, new Date(), TZ);
    return {
      key: `${r.id}:${slot.slotDate}:${slot.slotKey}`, // slotDate 포함 — 자정 경계에 낙관적 키 무효화
      timeLabel:
        r.slot_scheme === 'daily' ? null : slot.slotKey.replace('per_time:', '') + ' 예정',
    };
  } catch {
    return { key: `${r.id}:invalid`, timeLabel: '설정 오류' };
  }
}

let pushPromptShown = false;

const greeting = (): string => {
  const h = new Date().getHours();
  if (h < 5) return '늦은 밤이에요';
  if (h < 12) return '좋은 아침이에요';
  if (h < 18) return '좋은 오후예요';
  return '좋은 저녁이에요';
};

export function TodayScreen() {
  const queryClient = useQueryClient();
  // Act-1: 활성 펫 컨텍스트에 연동 — 프로필 탭과 같은 펫을 본다 (Design v2.0 §5.2)
  const { activePetId, setActivePetId } = useActivePet();
  const [optimistic, setOptimistic] = useState<Set<string>>(new Set());
  // XP 토스트 — 서버 적립(is_new=true)과 동일 조건으로만 표시 (Design v2.0 §5.4)
  // 미션 완료 팝업 (2026-08-21 사용자 결정: 완료마다 인증하기/건너뛰기를 묻는다).
  // 값 = 방금 완료한 미션 이름. XP 안내도 이 팝업이 겸한다(별도 토스트 없음).
  const [proofRoutine, setProofRoutine] = useState<string | null>(null);
  const [proofPosting, setProofPosting] = useState(false);

  // 알림 권한: 필요성 설명 후 요청 (PRD 8.4). 노출 여부는 user_settings에 영구 저장 —
  // 거절한 사용자에게 재노출하지 않는다 (Act-3, 설계 §5.1 프롬프트 1회 원칙)
  useEffect(() => {
    if (pushPromptShown) return;
    pushPromptShown = true;
    (async () => {
      const permission = await pushService.permissionStatus();
      if (!permission.ok) return; // 권한 상태를 못 읽으면 프롬프트를 건너뛴다
      const status = permission.value;
      if (status === 'granted') {
        void pushService.requestAndRegister(); // 토큰 갱신
        return;
      }
      if (status !== 'undetermined') return;
      if (await settingsService.pushPromptSeen()) return;
      Alert.alert(
        '루틴 알림을 켤까요?',
        '식사·산책 시간을 잊지 않게 알려드려요. 가족이 완료하면 중복 알림은 가지 않아요.',
        [
          {
            text: '나중에',
            style: 'cancel',
            onPress: () => void settingsService.markPushPromptSeen(),
          },
          {
            text: '알림 켜기',
            onPress: () => {
              void settingsService.markPushPromptSeen();
              void pushService.requestAndRegister();
            },
          },
        ],
      );
    })();
  }, []);

  const petsQuery = useQuery({
    queryKey: ['pets'],
    queryFn: async () => {
      const result = await petService.listMyPets();
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
  });
  const activePets = useMemo(
    () => (petsQuery.data ?? []).filter((p) => p.status === 'active'),
    [petsQuery.data],
  );
  const memorialPets = useMemo(
    () => (petsQuery.data ?? []).filter((p) => p.status === 'memorial'),
    [petsQuery.data],
  );
  const pet: Pet | undefined =
    activePets.find((p) => p.id === activePetId) ?? activePets[0];

  const switchPet = () => {
    if (activePets.length < 2 || !pet) return;
    const index = activePets.findIndex((p) => p.id === pet.id);
    const next = activePets[(index + 1) % activePets.length];
    if (next) setActivePetId(next.id);
  };

  const routinesQuery = useQuery({
    queryKey: ['routines', pet?.id],
    enabled: pet != null,
    queryFn: async () => {
      const result = await routineService.listRoutines(pet!.id);
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
  });

  const logsQuery = useQuery({
    queryKey: ['routine-logs', pet?.id],
    enabled: pet != null,
    queryFn: async () => {
      const result = await routineService.listTodayLogs(pet!.id);
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
  });

  const guardiansQuery = useQuery({
    queryKey: ['guardian-profiles', pet?.id],
    enabled: pet != null,
    queryFn: async () => {
      const result = await petService.listGuardianProfiles(pet!.id);
      return result.ok ? result.value : [];
    },
  });

  // 스트릭 — 서버 계산 단일 소스 (0016 get_streak, 클라 계산 금지)
  const streakQuery = useQuery({
    queryKey: ['streak', pet?.id],
    enabled: pet != null,
    queryFn: async () => {
      const result = await xpService.getStreak(pet!.id);
      return result.ok ? result.value : 0;
    },
  });

  const pendingQuery = useQuery({
    queryKey: ['queue-pending'],
    // 큐를 못 읽으면 배지를 감춘다(0). 원인은 서비스가 이미 Sentry로 보고했다.
    queryFn: async () => {
      const result = await routineService.pendingCount();
      return result.ok ? result.value : 0;
    },
    refetchInterval: 15_000,
  });

  const upcomingQuery = useQuery({
    queryKey: ['care-upcoming', activePets.map((p) => p.id).join(',')],
    enabled: activePets.length > 0,
    queryFn: async () => {
      const result = await careService.listUpcoming(activePets.map((p) => p.id));
      return result.ok ? result.value : [];
    },
  });

  const logByKey = useMemo(() => {
    const today = slotFor('daily', null, new Date(), TZ).slotDate;
    const map = new Map<string, { logId: string; completedBy: string | null }>();
    for (const l of logsQuery.data ?? []) {
      map.set(`${l.routine_id}:${today}:${l.slot_key}`, {
        logId: l.id,
        completedBy: l.completed_by,
      });
    }
    return map;
  }, [logsQuery.data]);

  const isDoneKey = (key: string): boolean => logByKey.has(key) || optimistic.has(key);

  const nameOf = (userId: string): string =>
    guardiansQuery.data?.find((g) => g.user_id === userId)?.display_name ?? '다른 가족';

  if (petsQuery.isLoading) return <Center text="불러오는 중…" />;
  if (!pet) return <Center text="반려동물을 먼저 등록해 주세요 (프로필 탭)" />;

  const routines = routinesQuery.data ?? [];
  const total = routines.length;
  const done = routines.filter((r) => isDoneKey(safeSlot(r).key)).length;
  const progress = total > 0 ? done / total : 0;

  const onComplete = async (item: Routine) => {
    const key = safeSlot(item).key;
    setOptimistic((prev) => new Set(prev).add(key)); // 낙관적 즉시 표시 (Design §5.2)
    const result = await routineService.complete({
      petId: pet.id,
      routineId: item.id,
      type: item.type,
      slotScheme: item.slot_scheme,
      slots: item.slots,
    });
    if (!result.ok) {
      setOptimistic((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
      Alert.alert('오류', result.error.message);
    } else if (!result.value.isNew && result.value.completedBy !== 'me') {
      Alert.alert('이미 완료됐어요', `${nameOf(result.value.completedBy)}님이 먼저 완료했어요.`);
    } else if (result.value.isNew) {
      // 신규 완료 → 서버가 XP를 적립했다. 완료 팝업(XP 안내 + 인증샷 유도) +
      // 스트릭 갱신 + 배지 판정 (멱등, 실패 무해).
      // 오프라인 큐 완료에는 팝업을 띄우지 않는다 — 사진 업로드가 어차피 안 되고,
      // 연달아 체크하는 흐름(기내 모드 3연타)을 팝업이 가로막는다.
      if (!result.value.offline) setProofRoutine(item.label ?? item.type);
      queryClient.invalidateQueries({ queryKey: ['streak', pet.id] });
      void xpService.claimBadges(pet.id).then((badges) => {
        if (badges.ok && badges.value.length > 0) {
          Alert.alert('🏅 배지 획득!', '프로필에서 새 배지를 확인해 보세요.');
        }
      });
    }
    queryClient.invalidateQueries({ queryKey: ['routine-logs', pet.id] });
    queryClient.invalidateQueries({ queryKey: ['queue-pending'] });
  };

  // 인증샷 게시 — kind='routine_proof'로 표시해 이후 자동 릴스(게이트 2)가 선별한다
  const postProof = async () => {
    if (proofPosting) return;
    const uri = await pickPhoto();
    if (!uri) return;
    setProofPosting(true);
    const mission = proofRoutine;
    const result = await feedService.createPost({
      body: `오늘의 미션 완료! 📸${mission ? ` (${mission})` : ''}`,
      petId: pet.id,
      photo: { uri },
      kind: 'routine_proof',
    });
    setProofPosting(false);
    if (!result.ok) {
      Alert.alert('게시하지 못했어요', result.error.message);
      return;
    }
    track('routine_proof_posted', { routine_label: mission });
    setProofRoutine(null);
    queryClient.invalidateQueries({ queryKey: ['feed'] });
    queryClient.invalidateQueries({ queryKey: ['pet-posts', pet.id] });
  };

  // 완료 취소 — 본인 기록·24h 창은 서버가 강제, UI는 확인만 (Act-4 결정: 게이트 1 포함)
  const onUndo = (item: Routine, key: string) => {
    const log = logByKey.get(key);
    if (!log) {
      Alert.alert('잠시 후 취소할 수 있어요', '기록이 서버와 동기화된 뒤 취소할 수 있어요.');
      return;
    }
    Alert.alert(`${item.label ?? item.type} 완료를 취소할까요?`, '적립된 포인트도 회수돼요.', [
      { text: '닫기', style: 'cancel' },
      {
        text: '취소하기',
        style: 'destructive',
        onPress: async () => {
          const result = await routineService.undo(log.logId);
          if (!result.ok) Alert.alert('취소 실패', result.error.message);
          setOptimistic((prev) => {
            const next = new Set(prev);
            next.delete(key);
            return next;
          });
          queryClient.invalidateQueries({ queryKey: ['routine-logs', pet.id] });
        },
      },
    ]);
  };

  return (
    <Screen>
      {/* 미션 완료 팝업 — 완료마다 인증하기/건너뛰기를 묻는다. XP 안내를 겸하므로
          (testID today-xp-toast — 게임화 실행 근거 assert가 여기 실린다) 별도 토스트가 없다. */}
      <Modal
        visible={proofRoutine != null}
        transparent
        animationType="fade"
        onRequestClose={() => setProofRoutine(null)}
      >
        <View style={styles.proofBackdrop}>
          <View style={styles.proofCard} testID="proof-modal">
            <Text style={styles.proofTitle}>미션 완료! 🎉</Text>
            <Text style={styles.proofXp} testID="today-xp-toast">
              +10 XP
            </Text>
            <Text style={styles.proofSub}>
              인증샷을 남기면 피드에 쌓여요. 사진이 모이면 우리 아이 릴스가 돼요!
            </Text>
            <Pressable
              style={styles.proofConfirm}
              onPress={() => void postProof()}
              disabled={proofPosting}
              testID="proof-confirm"
              accessibilityRole="button"
            >
              <Text style={styles.proofConfirmText}>
                {proofPosting ? '게시 중…' : '미션 완료 인증하기'}
              </Text>
            </Pressable>
            <Pressable
              style={styles.proofSkip}
              onPress={() => setProofRoutine(null)}
              testID="proof-skip"
              accessibilityRole="button"
            >
              <Text style={styles.proofSkipText}>건너뛰기</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <FlatList
        data={routines}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.content}
        // 작성창(TextInput)이 헤더에 있다 — 기본값이면 키보드가 떠 있을 때 첫 탭이
        // 키보드 해제에 먹혀 게시 버튼을 두 번 눌러야 한다 (등록 화면과 같은 함정)
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <>
            {(pendingQuery.data ?? 0) > 0 && (
              <View style={styles.offlineBadge}>
                {/* E2E 선택자 (.maestro/flows/06) — 큐 적재·flush를 이 배지로 판정한다 */}
                <Text style={styles.offlineText} testID="today-offline-badge">
                  오프라인 기록 {pendingQuery.data}건 — 연결되면 자동 전송돼요
                </Text>
              </View>
            )}
            <View style={styles.greetingRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.greetingTitle}>{greeting()}</Text>
                <Text style={styles.greetingSub}>{pet.name}와 오늘도 건강한 하루를 시작해요</Text>
              </View>
              {(streakQuery.data ?? 0) > 0 && (
                <View style={styles.streakBadge}>
                  <Text style={styles.streakText} testID="today-streak">
                    🔥 {streakQuery.data}일
                  </Text>
                </View>
              )}
            </View>

            <Pressable style={styles.petSummary} onPress={switchPet}>
              <View style={styles.avatar}>
                <Text style={styles.avatarFace}>•ᴥ•</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.petName} testID="today-pet-name">
                  {pet.name}
                </Text>
                <Text style={styles.petMeta}>
                  {pet.species === 'dog' ? '강아지' : '고양이'}
                  {activePets.length > 1 ? ' · 탭해서 전환' : ''}
                </Text>
              </View>
              <View style={styles.progressBox}>
                <Text style={styles.progressText} testID="today-progress">
                  {done} / {total} 완료
                </Text>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
                </View>
              </View>
            </Pressable>

            {/* 작성창 — 홈에서 이주 (2026-08-21 사용자 결정: 기록하는 곳에 작성이 선다) */}
            <Composer />

            <View style={styles.sectionRow}>
              <Text style={styles.sectionTitle}>오늘의 미션</Text>
            </View>
          </>
        }
        renderItem={({ item, index }) => {
          const slot = safeSlot(item);
          const isDone = isDoneKey(slot.key);
          return (
            <RoutineCard
              routine={item}
              isDone={isDone}
              timeLabel={slot.timeLabel}
              onPress={() => (isDone ? onUndo(item, slot.key) : onComplete(item))}
              testID={`routine-card-${index}`}
            />
          );
        }}
        ListEmptyComponent={<Center text="미션이 없어요. 반려동물을 새로 등록하면 기본 미션이 생겨요." />}
        ListFooterComponent={
          <>
            {(upcomingQuery.data?.length ?? 0) > 0 && (
              <View style={styles.upcomingSection}>
                <Text style={styles.sectionTitle}>다가오는 일정</Text>
                {upcomingQuery.data!.map((s) => (
                  <View key={s.id} style={styles.upcomingRow}>
                    <View style={styles.upcomingDate}>
                      <Text style={styles.upcomingDateText}>
                        {s.due_at.slice(5, 10).replace('-', '.')}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.upcomingTitle}>{s.title}</Text>
                      <Text style={styles.upcomingSub}>{dDayLabel(s.due_at)}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
            {memorialPets.length > 0 && (
              <View style={styles.memorialSection}>
                <Text style={styles.memorialTitle}>추모</Text>
                {memorialPets.map((p) => (
                  <Text key={p.id} style={styles.memorialName}>
                    🕊 {p.name} — 기록은 프로필에서 볼 수 있어요
                  </Text>
                ))}
              </View>
            )}
          </>
        }
      />
    </Screen>
  );
}

function dDayLabel(dueAt: string): string {
  const days = Math.ceil((new Date(dueAt).getTime() - Date.now()) / (24 * 3600 * 1000));
  if (days <= 0) return '오늘';
  return `${days}일 후`;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingBottom: 48 },
  offlineBadge: {
    backgroundColor: colors.streakBg,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  offlineText: { color: colors.streakText, fontSize: 12, fontFamily: fonts.medium },
  // marginRight — 우상단 전역 펫 스위처 아바타(40px) 자리. 스트릭 배지가 겹치지 않게.
  greetingRow: { marginBottom: 16, marginRight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  streakBadge: {
    backgroundColor: colors.streakBg,
    borderRadius: radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  streakText: { color: colors.streakText, fontSize: 13, fontFamily: fonts.bold },
  proofBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center',
    padding: 32,
  },
  proofCard: {
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  proofTitle: { fontSize: 19, fontFamily: fonts.bold, color: colors.textPrimary },
  proofXp: { fontSize: 15, fontFamily: fonts.bold, color: colors.primary },
  proofSub: {
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  proofConfirm: {
    alignSelf: 'stretch',
    marginTop: 8,
    paddingVertical: 13,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  proofConfirmText: { color: '#ffffff', fontSize: 15, fontFamily: fonts.bold },
  proofSkip: { paddingVertical: 10 },
  proofSkipText: { fontSize: 14, fontFamily: fonts.medium, color: colors.textSecondary },
  greetingTitle: { fontSize: 22, fontFamily: fonts.bold, color: colors.textPrimary },
  greetingSub: { fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 4 },
  petSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    padding: 14,
    gap: 12,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.primaryDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFace: { color: colors.creamOverlay, fontSize: 16 },
  petName: { fontSize: 17, fontFamily: fonts.bold, color: colors.textPrimary },
  petMeta: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 2 },
  progressBox: { alignItems: 'flex-end', gap: 6 },
  progressText: { fontSize: 12, fontFamily: fonts.medium, color: colors.textSecondary },
  progressTrack: {
    width: 86,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.progressTrack,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: colors.primary, borderRadius: 3 },
  sectionRow: { marginTop: 20, marginBottom: 10 },
  sectionTitle: { fontSize: 16, fontFamily: fonts.bold, color: colors.textPrimary },
  upcomingSection: { marginTop: 20 },
  upcomingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    padding: 12,
    marginBottom: 8,
    gap: 12,
  },
  upcomingDate: {
    backgroundColor: colors.surfaceGreen,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  upcomingDateText: { fontSize: 12, fontFamily: fonts.bold, color: colors.primaryDeep },
  upcomingTitle: { fontSize: 14, fontFamily: fonts.medium, color: colors.textPrimary },
  upcomingSub: { fontSize: 11, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 2 },
  memorialSection: {
    marginTop: 24,
    padding: 14,
    backgroundColor: colors.surfaceGreen,
    borderRadius: radius.card,
  },
  memorialTitle: { fontSize: 13, fontFamily: fonts.bold, color: colors.textPrimary },
  memorialName: {
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: 6,
  },
});
