// Presentation: 전역 펫 아바타 스위처 (Design v2.0 §5.2 — 다두 가정 오조작 방지)
// 모든 탭 위에 떠 있는 활성 펫 아바타. 탭하면 내 펫 목록이 열리고 즉시 전환된다.
// 헤더 없는 탭 구조(headerShown: false)라 우상단 플로팅으로 구현한다.
//
// V1.1(2026-08-20 사용자 결정): 내가 돌보는 길동물도 이 시트에 선다 — 프로필 탭에
// 나열식 칩을 두지 않고, "누구로 활동할까요?"가 내 동물들의 단일 목록이 된다.
// 단 길동물은 "전환"이 아니라 공동 프로필 열기다 — 내 소유가 아니라서 활성 펫이
// 될 수 없고, 게시는 공동 프로필 안에서 한다.
import { useState } from 'react';
import { FlatList, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';

import { petService } from '../services/pet-service';
import { useActivePet } from '../active-pet-context';
import { careService } from '@/features/care/care-singleton';
import { AnimalProfileScreen } from '@/features/care/screens/AnimalProfileScreen';
import { colors, fonts, radius } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

export function GlobalPetSwitcher() {
  const insets = useSafeAreaInsets();
  const { activePetId, setActivePetId, hydrated } = useActivePet();
  const [open, setOpen] = useState(false);
  const [caredAnimal, setCaredAnimal] = useState<string | null>(null);

  const petsQuery = useQuery({
    queryKey: ['pets'],
    queryFn: async () => {
      const result = await petService.listMyPets();
      return result.ok ? result.value : [];
    },
  });
  // 내가 돌보는 길동물 (V1.1) — 별명이 있으면 별명이 표기명이다
  const caredQuery = useQuery({
    queryKey: ['my-cared-animals'],
    queryFn: async () => {
      const result = await careService.listMyCaredAnimals();
      return result.ok ? result.value : [];
    },
  });
  const cared = caredQuery.data ?? [];
  const pets = (petsQuery.data ?? []).filter((p) => p.status === 'active');
  const active = pets.find((p) => p.id === activePetId) ?? pets[0] ?? null;

  // 펫이 없거나 컨텍스트 복원 전이면 그리지 않는다 (온보딩·로딩 중 오버레이 방지)
  if (!hydrated || !active) return null;

  return (
    <>
      <Pressable
        testID="global-pet-switcher"
        accessibilityLabel={`활성 펫 전환 — 지금은 ${active.name}`}
        onPress={() => setOpen(true)}
        style={[styles.fab, { top: insets.top + 8 }]}
      >
        {active.avatar_path ? (
          <Image source={{ uri: MEDIA_BASE + active.avatar_path }} style={styles.avatar} />
        ) : (
          <Text style={styles.avatarInitial}>{active.name.slice(0, 1)}</Text>
        )}
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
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
                  {item.id === active.id ? <Text style={styles.rowCheck}>✓</Text> : null}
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
                            ? `${a.alias} (공용 이름 ${a.name}) 프로필 보기`
                            : `${a.name} 프로필 보기`
                        }
                        style={styles.row}
                        onPress={() => {
                          setOpen(false);
                          setCaredAnimal(a.id);
                        }}
                      >
                        {/* 점선 테두리 — 내 소유가 아니라 내가 돌보는 아이라는 표시 */}
                        <View style={[styles.rowAvatarFallback, styles.caredAvatar]}>
                          <Text style={styles.caredEmoji}>
                            {a.species === 'cat' ? '🐈' : '🐕'}
                          </Text>
                        </View>
                        <Text style={styles.rowName}>{a.display_name}</Text>
                      </Pressable>
                    ))}
                  </>
                ) : null
              }
            />
          </View>
        </Pressable>
      </Modal>
      <AnimalProfileScreen animalId={caredAnimal} onClose={() => setCaredAnimal(null)} />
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
