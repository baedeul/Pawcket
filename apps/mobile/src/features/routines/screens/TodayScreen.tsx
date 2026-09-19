// Presentation: 오늘 탭 — 미션·스트릭 (PRD v2.0 §7.2, Design v2.0 §5.1)
// v2.0 재포장: 루틴 엔진(낙관적 UI·오프라인 큐·가족 동시성)은 무수정, 표기를 "미션"으로.
// 스트릭·XP는 서버 단일 소스(get_streak·pet_xp_ledger — 0016), 완료 후 배지 판정 호출.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { routineService } from '../services/routine-service-instance';
import type { Routine } from '../services/routine-service';
import { RoutineCard } from '../components/RoutineCard';
import { PostEditorScreen, type ComposeInitial, type PostedInfo } from '@/features/feed/compose/PostEditorScreen';
import { isQueueMemoryFallback } from '@/lib/queue-singleton';
import { clearDroppedItems, getDroppedItems } from '@/services/queue-flush';
import { PublishSuccessScreen } from '@/features/feed/compose/PublishSuccessScreen';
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
import { colors, fonts, radius, shadow } from '@/theme';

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
  // postProof()가 proofRoutine을 곧장 null로 비우므로, 인증 게시가 비동기로 끝날 때까지
  // 계측용으로 미션 라벨을 별도 보관한다 (routine_proof_posted 페이로드가 항상 null이던 결함).
  const [postingMissionLabel, setPostingMissionLabel] = useState<string | null>(null);
  // "오늘 기록하기" → 편집 화면(인증 모드) → 등록 완료 화면
  const [compose, setCompose] = useState<ComposeInitial | null>(null);
  const warnedMemoryQueue = useRef(false);
  const [posted, setPosted] = useState<PostedInfo | null>(null);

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

  // 큐에서 내려간 기록(서버 거부·재시도 소진·돌봄 중복 확인 필요) — 조용히 사라지지 않게 알린다 (#11·#12)
  const droppedQuery = useQuery({
    queryKey: ['queue-dropped'],
    queryFn: async () => getDroppedItems(),
    refetchInterval: 15_000,
  });
  const dismissDropped = () => {
    clearDroppedItems();
    queryClient.invalidateQueries({ queryKey: ['queue-dropped'] });
  };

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
    } else if (result.value.offline && isQueueMemoryFallback() && !warnedMemoryQueue.current) {
      // sqlite를 못 열어 메모리 큐인 세션 — 앱을 닫으면 이 기록이 사라진다는 것을 한 번은 알린다
      warnedMemoryQueue.current = true;
      Alert.alert('오프라인 기록 안내', '지금은 기록이 이 세션에만 보관돼요. 앱을 닫기 전에 인터넷에 연결해 주세요.');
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

  // 인증샷 게시 — 편집 화면을 인증 모드(kind='routine_proof')로 연다. 사진이 쌓이면
  // 이후 자동 릴스(게이트 2)의 재료가 된다.
  const postProof = () => {
    const mission = proofRoutine;
    setProofRoutine(null);
    setPostingMissionLabel(mission);
    setCompose({
      kind: 'routine_proof',
      petId: pet.id, // 미션을 완료한 그 펫 명의로 — 활성 펫과 어긋나지 않게 (점검 추가 위험 4)
      body: `오늘의 미션 완료! 📸${mission ? ` (${mission})` : ''}`,
    });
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

  const missionName = proofRoutine ?? '미션';
  const allDone = total > 0 && done === total;

  return (
    <Screen>
      {/* 미션 완료 시트 (시안) — 완료마다 "오늘 기록하기 / 건너뛰기". XP 안내를 겸하므로
          (testID today-xp-toast — 게임화 실행 근거 assert가 여기 실린다) 별도 토스트가 없다. */}
      <Modal
        visible={proofRoutine != null}
        transparent
        animationType="slide"
        onRequestClose={() => setProofRoutine(null)}
      >
        <View style={styles.proofBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setProofRoutine(null)} accessible={false} />
          <View style={styles.proofCard} testID="proof-modal">
            <View style={styles.proofHandle} />
            <View style={styles.proofMascot}>
              <Text style={styles.proofConfetti}>🎉</Text>
              <Text style={styles.proofMascotEmoji}>{pet.species === 'cat' ? '🐱' : '🐶'}</Text>
            </View>
            <Text style={styles.proofTitle}>{missionName} 미션 완료!</Text>
            <View style={styles.proofXpRow}>
              <Text style={styles.proofXp} testID="today-xp-toast">
                +10 XP
              </Text>
              <Text style={styles.proofXpSuffix}> 획득 ◔</Text>
            </View>
            <Pressable
              style={styles.proofConfirm}
              onPress={postProof}
              testID="proof-confirm"
              accessibilityRole="button"
            >
              <Text style={styles.proofConfirmText}>오늘 기록하기</Text>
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
        numColumns={2}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.content}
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
            {(droppedQuery.data?.length ?? 0) > 0 && (
              <Pressable style={styles.droppedBadge} onPress={dismissDropped} accessibilityRole="button" testID="today-dropped-badge">
                <Text style={styles.droppedText}>
                  {droppedQuery.data!.some((d) => d.reason === 'needs_confirm')
                    ? `전송하지 못한 기록 ${droppedQuery.data!.length}건 — 돌봄 기록은 최근 같은 기록이 있어 저장되지 않았어요. 필요하면 다시 기록해 주세요.`
                    : `전송하지 못한 기록 ${droppedQuery.data!.length}건 — 다시 기록해 주세요.`}
                  {' '}(탭하여 닫기)
                </Text>
              </Pressable>
            )}
            <View style={styles.greetingRow}>
              <Text style={styles.greetingTitle}>{greeting()}</Text>
              {(streakQuery.data ?? 0) > 0 && (
                <View style={styles.streakBadge}>
                  <Text style={styles.streakText} testID="today-streak">
                    🔥 {streakQuery.data}일
                  </Text>
                </View>
              )}
            </View>
            <Text style={styles.greetingSub}>{pet.name}와 오늘도 건강한 하루를 시작해요</Text>

            {/* 펫 카드 — 그린 띠 + 아바타 + 세그먼트 진행바 (탭: 펫 전환) */}
            <Pressable style={styles.petCard} onPress={switchPet} accessibilityRole="button">
              <View style={styles.petBand} />
              <View style={styles.petRow}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarFace}>{pet.species === 'cat' ? '🐱' : '🐶'}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  {/* testID가 붙는 Text는 중첩하지 않는다 — iOS는 중첩 Text를 하나의 라벨로
                      합쳐 안쪽 testID가 접근성 트리에서 사라진다(E2E 흐름 01·02로 확인) */}
                  <View style={styles.petNameRow}>
                    <Text style={styles.petName} testID="today-pet-name">
                      {pet.name}
                    </Text>
                    <Text style={styles.petMeta}> · {pet.species === 'dog' ? '강아지' : '고양이'}</Text>
                  </View>
                  <View style={styles.segmentRow}>
                    {routines.map((r, i) => (
                      <View
                        key={r.id}
                        style={[
                          styles.segment,
                          i < done ? styles.segmentDone : i === done ? styles.segmentNext : null,
                        ]}
                      />
                    ))}
                    <View style={[styles.segmentCheck, allDone && styles.segmentCheckDone]}>
                      <Text style={styles.segmentCheckText}>✓</Text>
                    </View>
                  </View>
                  <View style={styles.progressRow}>
                    <Text style={styles.progressLine}>오늘 미션 </Text>
                    <Text style={styles.progressText} testID="today-progress">
                      {done} / {total} 완료
                    </Text>
                    {activePets.length > 1 && <Text style={styles.progressLine}> · 탭해서 전환</Text>}
                  </View>
                </View>
              </View>
            </Pressable>

            <Text style={styles.sectionTitle}>오늘의 미션</Text>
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
      <PostEditorScreen
        initial={compose}
        onClose={() => setCompose(null)}
        onPosted={(info) => {
          setCompose(null);
          track('routine_proof_posted', { routine_label: postingMissionLabel });
          setPostingMissionLabel(null);
          queryClient.invalidateQueries({ queryKey: ['feed'] });
          queryClient.invalidateQueries({ queryKey: ['pet-posts', pet.id] });
          setPosted(info);
        }}
      />
      <PublishSuccessScreen
        visible={posted != null}
        petName={pet.name}
        challengeTitle={posted?.challengeTitle ?? null}
        isProof
        onHome={() => setPosted(null)}
        onViewPost={() => setPosted(null)}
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
  content: { padding: 20, paddingBottom: 60 },
  gridRow: { gap: 12, marginBottom: 12 },
  offlineBadge: {
    backgroundColor: colors.streakBg,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  offlineText: { color: colors.streakText, fontSize: 12, fontFamily: fonts.medium },
  droppedBadge: { backgroundColor: colors.coralSoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 8 },
  droppedText: { color: colors.coralText, fontSize: 12, fontFamily: fonts.medium },
  // marginRight — 우상단 전역 펫 스위처 아바타(40px) 자리. 스트릭 배지가 겹치지 않게.
  greetingRow: { marginRight: 56, flexDirection: 'row', alignItems: 'center', gap: 10 },
  greetingTitle: { flex: 1, fontSize: 30, fontFamily: fonts.bold, color: colors.textPrimary },
  greetingSub: { fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 2, marginBottom: 16 },
  streakBadge: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 7,
    paddingHorizontal: 14,
  },
  streakText: { color: '#ffffff', fontSize: 13, fontFamily: fonts.bold },
  petCard: {
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    overflow: 'hidden',
    marginBottom: 20,
    ...shadow.card,
  },
  petBand: { height: 12, backgroundColor: colors.primary },
  petRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.surfaceGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFace: { fontSize: 38 },
  petNameRow: { flexDirection: 'row', alignItems: 'baseline' },
  petName: { fontSize: 18, fontFamily: fonts.bold, color: colors.textPrimary },
  petMeta: { fontSize: 15, fontFamily: fonts.regular, color: colors.textSecondary },
  segmentRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 10 },
  segment: { flex: 1, height: 7, borderRadius: 4, backgroundColor: colors.progressTrack },
  segmentDone: { backgroundColor: colors.primary },
  segmentNext: { backgroundColor: colors.coral },
  segmentCheck: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.progressTrack,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  segmentCheckDone: { backgroundColor: colors.coral },
  segmentCheckText: { color: '#ffffff', fontSize: 13, fontFamily: fonts.bold },
  progressRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  progressLine: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary },
  progressText: { fontSize: 12, fontFamily: fonts.medium, color: colors.textPrimary },
  sectionTitle: { fontSize: 22, fontFamily: fonts.bold, color: colors.textPrimary, marginBottom: 14 },
  upcomingSection: { marginTop: 12, backgroundColor: colors.card, borderRadius: radius.cardLg, padding: 16, ...shadow.card },
  upcomingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  upcomingDate: { backgroundColor: colors.surfaceGreen, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  upcomingDateText: { fontSize: 12, fontFamily: fonts.bold, color: colors.primaryDeep },
  upcomingTitle: { fontSize: 15, fontFamily: fonts.medium, color: colors.textPrimary },
  upcomingSub: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary },
  memorialSection: { marginTop: 16, padding: 16, backgroundColor: colors.cardSoft, borderRadius: radius.cardLg },
  memorialTitle: { fontSize: 15, fontFamily: fonts.bold, color: colors.textSecondary, marginBottom: 6 },
  memorialName: { fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary },
  // 완료 시트
  proofBackdrop: { flex: 1, backgroundColor: 'rgba(34,48,42,0.35)', justifyContent: 'flex-end' },
  proofCard: {
    backgroundColor: colors.cardSoft,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 10,
    paddingBottom: 40,
    alignItems: 'center',
    ...shadow.float,
  },
  proofHandle: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.cardBorder, marginBottom: 10 },
  proofMascot: { width: 120, height: 110, alignItems: 'center', justifyContent: 'center' },
  proofConfetti: { position: 'absolute', top: 0, fontSize: 30 },
  proofMascotEmoji: { fontSize: 70, marginTop: 12 },
  proofTitle: { fontSize: 26, fontFamily: fonts.bold, color: colors.textPrimary, marginTop: 4 },
  proofXpRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6, marginBottom: 18 },
  proofXp: { fontSize: 16, fontFamily: fonts.bold, color: colors.textPrimary },
  proofXpSuffix: { fontSize: 16, fontFamily: fonts.regular, color: colors.textSecondary },
  proofConfirm: {
    alignSelf: 'stretch',
    paddingVertical: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  proofConfirmText: { color: '#ffffff', fontSize: 16, fontFamily: fonts.bold },
  proofSkip: { paddingVertical: 12 },
  proofSkipText: { fontSize: 14, fontFamily: fonts.medium, color: colors.textSecondary },
});
