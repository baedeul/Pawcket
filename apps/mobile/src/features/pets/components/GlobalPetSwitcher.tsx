// Presentation: 전역 펫 아바타 스위처 (Design v2.0 §5.2 — 다두 가정 오조작 방지)
// 모든 탭 위에 떠 있는 활성 펫 아바타. 탭하면 내 펫 목록이 열리고 즉시 전환된다.
// 헤더 없는 탭 구조(headerShown: false)라 우상단 플로팅으로 구현한다.
//
// V1.1(2026-08-20): 내가 돌보는 길동물도 이 시트에 선다 — "누구로 활동할까요?"가
// 내 동물들의 단일 목록이다.
// 2차 개정(2026-08-22 사용자 결정): 길동물도 펫처럼 **전환**된다 — ✓ 표시, FAB
// 아바타 교체, 프로필 탭이 그 아이를 펫과 같은 레이아웃으로 보여준다. 단 전환되는
// 것은 "보이는 프로필"뿐이다: 행위 주체(게시·좋아요·미션)는 여전히 마지막 활성
// 펫이다 — 길동물은 내 소유가 아니라 activePetId에 담을 수 없고(모든 소비자가
// pets.id로 서버에 넘긴다), 공동 기록은 공동 프로필의 작성창으로 한다.
import { useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';

import { petService } from '../services/pet-service';
import { useActivePet } from '../active-pet-context';
import { careService } from '@/features/care/care-singleton';
import { colors, fonts, radius } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

export function GlobalPetSwitcher() {
  const insets = useSafeAreaInsets();
  const { activePetId, activeAnimalId, setActivePetId, setActiveAnimalId, hydrated } =
    useActivePet();
  const [open, setOpen] = useState(false);

  const petsQuery = useQuery({
    queryKey: ['pets'],
    queryFn: async () => {
      const result = await petService.listMyPets();
      // 일시 오류를 []로 삼키면 다두 사용자가 스위처에서 펫이 통째로 사라진 것처럼
      // 보인다(§6.4 위반) — 던져서 직전 데이터를 유지하고 react-query 재시도를 탄다.
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
    retry: 2,
  });
  // 내가 돌보는 길동물 (V1.1) — 별명이 있으면 별명이 표기명이다
  const caredQuery = useQuery({
    queryKey: ['my-cared-animals'],
    queryFn: async () => {
      const result = await careService.listMyCaredAnimals();
      // 일시 오류를 []로 삼키면 방금 보이던 길동물 행이 사라진다(E2E 흐름 14로 확인) —
      // 던져서 직전 데이터를 유지하고 react-query 재시도를 탄다.
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
    retry: 2,
  });
  const cared = caredQuery.data ?? [];
  const pets = (petsQuery.data ?? []).filter((p) => p.status === 'active');
  const active = pets.find((p) => p.id === activePetId) ?? pets[0] ?? null;
  // 길동물 선택 중이면 FAB가 그 아이를 보여준다. cared 로딩 중엔 null → 펫으로 폴백.
  const activeAnimal = activeAnimalId
    ? (cared.find((a) => a.id === activeAnimalId) ?? null)
    : null;

  // 컨텍스트 복원 전이거나 펫도 돌보는 길동물도 없으면 그리지 않는다 (온보딩·로딩 중 오버레이 방지).
  // 펫 없이 길동물만 돌보는 사용자도 전환기가 있어야 그 아이로 갈 수 있다 (#29).
  if (!hydrated || (!active && cared.length === 0)) return null;

  return (
    <>
      <Pressable
        testID="global-pet-switcher"
        accessibilityLabel={`활성 펫 전환 — 지금은 ${activeAnimal?.display_name ?? active?.name ?? '길동물'}`}
        onPress={() => setOpen(true)}
        style={[styles.fab, { top: insets.top + 8 }, activeAnimal != null && styles.fabAnimal]}
      >
        {activeAnimal ? (
          <Text style={styles.caredEmoji}>{activeAnimal.species === 'cat' ? '🐈' : '🐕'}</Text>
        ) : active?.avatar_path ? (
          <Image source={{ uri: MEDIA_BASE + active.avatar_path }} style={styles.avatar} />
        ) : (
          <Text style={styles.avatarInitial}>{active ? active.name.slice(0, 1) : '🐾'}</Text>
        )}
      </Pressable>

      {/* 시트를 Modal이 아니라 절대 배치 오버레이로 그린다 — Modal을 닫은 직후 다른 Modal
          (공동 프로필 등)을 열면 iOS가 화면엔 그리지만 접근성 트리가 비는 UIKit 문제가 있었다
          (E2E 흐름 14 + 수동 재현). 이 컴포넌트는 탭 네비게이터 위 루트에 있어 오버레이로 충분하다. */}
      {open && (
        <View style={styles.overlay} testID="pet-switcher-overlay">
        {/* accessible=false — 백드롭 Pressable이 시트 내용을 하나의 접근성 요소로 병합해
            개별 텍스트·행이 보조기술(과 Maestro)에서 사라지는 것을 막는다 */}
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessible={false}>
          <View style={[styles.sheet, { marginTop: insets.top + 52 }]}>
            <Text style={styles.sheetTitle}>누구로 활동할까요?</Text>
            <FlatList
              data={pets}
              keyExtractor={(p) => p.id}
              renderItem={({ item }) => (
                <Pressable
                  testID={`pet-switch-${item.id}`}
                  accessibilityLabel={`${item.name}(으)로 전환`}
                  style={styles.row}
                  onPress={() => {
                    setActivePetId(item.id);
                    setOpen(false);
                  }}
                >
                  {item.avatar_path ? (
                    <Image source={{ uri: MEDIA_BASE + item.avatar_path }} style={styles.rowAvatar} />
                  ) : (
                    <View style={styles.rowAvatarFallback}>
                      <Text style={styles.rowInitial}>{item.name.slice(0, 1)}</Text>
                    </View>
                  )}
                  <Text style={styles.rowName}>{item.name}</Text>
                  {/* ✓는 항상 하나 — 길동물 선택 중이면 펫 쪽엔 표시하지 않는다 */}
                  {activeAnimalId == null && item.id === active?.id ? (
                    <Text style={styles.rowCheck}>✓</Text>
                  ) : null}
                </Pressable>
              )}
              ListFooterComponent={
                cared.length > 0 ? (
                  <>
                    <Text style={styles.caredTitle}>돌보는 길동물</Text>
                    {cared.map((a) => (
                      <Pressable
                        key={a.id}
                        testID={`cared-animal-${a.handle}`}
                        accessibilityLabel={
                          a.alias
                            ? `${a.alias} (공용 이름 ${a.name})(으)로 전환`
                            : `${a.name}(으)로 전환`
                        }
                        style={styles.row}
                        onPress={() => {
                          setActiveAnimalId(a.id);
                          setOpen(false);
                        }}
                      >
                        {/* 점선 테두리 — 내 소유가 아니라 내가 돌보는 아이라는 표시 */}
                        <View style={[styles.rowAvatarFallback, styles.caredAvatar]}>
                          <Text style={styles.caredEmoji}>
                            {a.species === 'cat' ? '🐈' : '🐕'}
                          </Text>
                        </View>
                        <Text style={styles.rowName}>{a.display_name}</Text>
                        {a.id === activeAnimalId ? <Text style={styles.rowCheck}>✓</Text> : null}
                      </Pressable>
                    ))}
                  </>
                ) : null
              }
            />
          </View>
        </Pressable>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 16,
    zIndex: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.tabBar,
    borderWidth: 2,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatar: { width: '100%', height: '100%' },
  avatarInitial: { color: '#ffffff', fontFamily: fonts.bold, fontSize: 16 },
  // 길동물 선택 중 — 점선 테두리(돌봄 관계 표시)를 FAB에도 그대로 쓴다
  fabAnimal: {
    backgroundColor: colors.card,
    borderStyle: 'dashed',
    borderColor: colors.primary,
  },
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 30, elevation: 30 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    marginHorizontal: 16,
    alignSelf: 'flex-end',
    minWidth: 220,
    maxHeight: 320,
    backgroundColor: '#ffffff',
    borderRadius: radius.cardLg,
    padding: 12,
  },
  sheetTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.textPrimary, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 10 },
  rowAvatar: { width: 32, height: 32, borderRadius: 16 },
  rowAvatarFallback: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.tabBar,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowInitial: { color: '#ffffff', fontFamily: fonts.bold, fontSize: 14 },
  rowName: { fontFamily: fonts.medium, fontSize: 15, color: colors.textPrimary, flex: 1 },
  rowCheck: { color: colors.tabBar, fontFamily: fonts.bold, fontSize: 16 },
  caredTitle: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 10,
    marginBottom: 2,
  },
  caredAvatar: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
  },
  caredEmoji: { fontSize: 16 },
});
