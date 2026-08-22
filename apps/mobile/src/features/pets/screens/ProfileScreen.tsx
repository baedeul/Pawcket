// Presentation: 프로필 탭 v2.0 — 활성 펫의 공개 프로필(SNS 정체성) + 보호자 설정 시트 (PRD v2.0 §7.5)
// 사람 계정 기능(포인트·가족·동의·계정 삭제)은 "보호자 설정" 시트로 분리했다 — 코드 재사용.
import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';


import { petService, type Pet } from '../services/pet-service';
import { useActivePet } from '../active-pet-context';
import { inviteService } from '@/features/follow/services/invite-service';
import { pickPhoto as pickFromLibrary } from '@/lib/pick-photo';
import { isValidHandle } from '@/domain/pet-handle';
import { authService } from '@/features/auth/services/auth-service';
import { feedService } from '@/features/feed/services/feed-service';
import { PostGridCell } from '@/features/feed/components/PostGridCell';
import { careService } from '@/features/care/care-singleton';
import type { AnimalPost, CaredAnimal } from '@/features/care/services/care-service';
import { AnimalProfileScreen } from '@/features/care/screens/AnimalProfileScreen';
import { pointService } from '@/features/points/services/point-service';
import { xpService, type PetBadge } from '@/features/xp/services/xp-service';
import { ConsentSettingsScreen } from '@/features/settings/screens/ConsentSettingsScreen';
import { Screen } from '@/components/Screen';
import { Center } from '@/components/Center';
import { colors, fonts, radius } from '@/theme';

const MEDIA_BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;
const GRID_COLUMNS = 3;

// 친구 초대 게임화 (FR-28) — 초대 링크 공유. 링크로 가입한 펫과는 자동 맞팔이 된다 (0024).
async function shareInvite(pet: Pet) {
  const result = await inviteService.createInviteLink(pet.id, pet.handle);
  if (!result.ok) {
    Alert.alert('초대 링크를 만들지 못했어요', result.error.message);
    return;
  }
  await Share.share({
    message: `🐾 ${pet.name}에게 친구가 필요해요! Pawcket에서 만나요: ${result.value}`,
  });
}

export function ProfileScreen() {
  const queryClient = useQueryClient();
  const { activePetId, activeAnimalId, setActivePetId, hydrated } = useActivePet();
  const [showSettings, setShowSettings] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showCommunal, setShowCommunal] = useState(false);

  const petsQuery = useQuery({
    queryKey: ['pets'],
    queryFn: async () => {
      const result = await petService.listMyPets();
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
  });

  const pets = petsQuery.data ?? [];
  const activePet = pets.find((p) => p.id === activePetId) ?? null;

  // persist 로드 후 활성 펫이 없거나 목록에 없으면 첫 펫으로 (Design v2.0 §5.2)
  useEffect(() => {
    if (!hydrated || petsQuery.data == null) return;
    const first = petsQuery.data[0];
    if (!first) return;
    if (!activePetId || !petsQuery.data.some((p) => p.id === activePetId)) {
      setActivePetId(first.id);
    }
  }, [hydrated, petsQuery.data, activePetId, setActivePetId]);

  const postsQuery = useQuery({
    queryKey: ['pet-posts', activePet?.id],
    enabled: activePet != null,
    queryFn: async () => {
      const result = await feedService.listPetPosts(activePet!.id);
      return result.ok ? result.value : [];
    },
  });

  // 게임화 표시 — 값의 출처는 전부 서버 (0016: pet_level·get_streak·pet_badges)
  const levelQuery = useQuery({
    queryKey: ['pet-level', activePet?.id],
    enabled: activePet != null,
    queryFn: async () => {
      const result = await xpService.petLevel(activePet!.id);
      return result.ok ? result.value : { xp: 0, level: 1 };
    },
  });
  const streakQuery = useQuery({
    queryKey: ['streak', activePet?.id],
    enabled: activePet != null && activePet.status === 'active',
    queryFn: async () => {
      const result = await xpService.getStreak(activePet!.id);
      return result.ok ? result.value : 0;
    },
  });
  const badgesQuery = useQuery({
    queryKey: ['pet-badges', activePet?.id],
    enabled: activePet != null,
    queryFn: async () => {
      const result = await xpService.listBadges(activePet!.id);
      return result.ok ? result.value : [];
    },
  });

  // 우상단 스위처에서 길동물을 골랐으면 프로필 탭이 그 아이를 보여준다 (2026-08-22
  // 사용자 결정 — 펫과 같은 레이아웃). 조회가 못 잡으면(로딩·돌봄 목록 이탈) 펫으로 폴백.
  const caredQuery = useQuery({
    queryKey: ['my-cared-animals'],
    queryFn: async () => {
      const result = await careService.listMyCaredAnimals();
      return result.ok ? result.value : [];
    },
  });
  const activeAnimal = activeAnimalId
    ? ((caredQuery.data ?? []).find((a) => a.id === activeAnimalId) ?? null)
    : null;

  const animalPostsQuery = useQuery({
    // 공동 프로필 모달과 같은 키 — 그쪽 작성창의 게시가 이 그리드도 갱신한다
    queryKey: ['care-posts', activeAnimal?.id],
    enabled: activeAnimal != null,
    queryFn: async () => {
      const result = await careService.listAnimalPosts(activeAnimal!.id);
      return result.ok ? result.value : [];
    },
  });

  if (petsQuery.isLoading) return <Center text="불러오는 중…" />;

  if (activeAnimal) {
    return (
      <Screen style={styles.container}>
        <FlatList
          data={animalPostsQuery.data ?? []}
          keyExtractor={(p) => p.id}
          numColumns={GRID_COLUMNS}
          ListHeaderComponent={
            <AnimalHeader
              animal={activeAnimal}
              posts={animalPostsQuery.data ?? []}
              onOpenCommunal={() => setShowCommunal(true)}
              onOpenSettings={() => setShowSettings(true)}
            />
          }
          renderItem={({ item }) => <PostGridCell post={item} columns={GRID_COLUMNS} />}
          ListEmptyComponent={
            <Text style={styles.emptyPosts}>
              아직 기록이 없어요. 공동 프로필에서 {activeAnimal.display_name}의 일상을
              남겨보세요!
            </Text>
          }
        />
        <AnimalProfileScreen
          animalId={showCommunal ? activeAnimal.id : null}
          onClose={() => setShowCommunal(false)}
        />
        <Modal
          visible={showSettings}
          animationType="slide"
          onRequestClose={() => setShowSettings(false)}
        >
          <GuardianSettingsSheet onClose={() => setShowSettings(false)} />
        </Modal>
      </Screen>
    );
  }

  return (
    <Screen style={styles.container}>
      <FlatList
        data={postsQuery.data ?? []}
        keyExtractor={(p) => p.id}
        numColumns={GRID_COLUMNS}
        ListHeaderComponent={
          <ProfileHeader
            activePet={activePet}
            level={levelQuery.data ?? null}
            streak={streakQuery.data ?? 0}
            badges={badgesQuery.data ?? []}
            onOpenSettings={() => setShowSettings(true)}
            onEditProfile={() => setShowEdit(true)}
          />
        }
        renderItem={({ item }) => <PostGridCell post={item} columns={GRID_COLUMNS} />}
        ListEmptyComponent={
          activePet ? (
            <Text style={styles.emptyPosts}>
              아직 게시물이 없어요. 홈에서 {activePet.name}의 첫 순간을 올려보세요!
            </Text>
          ) : (
            <Text style={styles.emptyPosts}>
              반려동물을 등록하면 이곳에 프로필과 타임라인이 생겨요.
            </Text>
          )
        }
      />
      {/* 보호자 설정 — 사람 계정 기능 (게이트 1 자산 재사용, Design v2.0 §5.1) */}
      <Modal
        visible={showSettings}
        animationType="slide"
        onRequestClose={() => setShowSettings(false)}
      >
        <GuardianSettingsSheet onClose={() => setShowSettings(false)} />
      </Modal>
      {/* 프로필 편집 — handle·품종·소개·아바타 (Act-1: updateProfile 배선) */}
      {activePet && (
        <Modal visible={showEdit} animationType="slide" onRequestClose={() => setShowEdit(false)}>
          <EditProfileSheet
            pet={activePet}
            onClose={() => setShowEdit(false)}
            onSaved={() => {
              setShowEdit(false);
              queryClient.invalidateQueries({ queryKey: ['pets'] });
            }}
          />
        </Modal>
      )}
    </Screen>
  );
}

function EditProfileSheet({
  pet,
  onClose,
  onSaved,
}: {
  pet: Pet;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [handle, setHandle] = useState(pet.handle);
  const [breed, setBreed] = useState(pet.breed ?? '');
  const [bio, setBio] = useState(pet.bio ?? '');
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const pickAvatar = async () => {
    const uri = await pickFromLibrary({ square: true });
    if (uri) setAvatarUri(uri);
  };

  const save = async () => {
    const trimmed = handle.trim().toLowerCase();
    if (!isValidHandle(trimmed)) {
      Alert.alert('handle을 확인해 주세요', '소문자·숫자·_.만, 3~30자예요.');
      return;
    }
    setSaving(true);
    let avatarPath: string | undefined;
    if (avatarUri) {
      const uploaded = await petService.uploadAvatar(avatarUri);
      if (uploaded.ok) avatarPath = uploaded.value;
    }
    const result = await petService.updateProfile(pet.id, {
      handle: trimmed,
      breed: breed.trim() || null,
      bio: bio.trim() || null,
      ...(avatarPath !== undefined ? { avatarPath } : {}),
    });
    setSaving(false);
    if (result.ok) onSaved();
    else Alert.alert('저장 실패', result.error.message);
  };

  return (
    <Screen withBottom style={styles.container}>
      <ScrollView contentContainerStyle={styles.editContent}>
        <Text style={styles.sheetTitle}>프로필 편집</Text>

        <Pressable
          onPress={pickAvatar}
          testID="edit-profile-avatar"
          accessibilityRole="button"
          accessibilityLabel="프로필 사진 변경"
          style={styles.editAvatarPick}
        >
          {avatarUri ? (
            <Image source={{ uri: avatarUri }} style={styles.editAvatarPreview} />
          ) : pet.avatar_path ? (
            <Image
              source={{ uri: MEDIA_BASE + pet.avatar_path }}
              style={styles.editAvatarPreview}
            />
          ) : (
            <Text style={styles.editAvatarText}>📷 사진 변경</Text>
          )}
        </Pressable>

        <Text style={styles.editLabel}>Pawcket ID (@handle)</Text>
        <TextInput
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          value={handle}
          onChangeText={(next) => setHandle(next.toLowerCase())}
          testID="edit-profile-handle"
          accessibilityLabel="펫 handle"
        />
        <Text style={styles.editLabel}>품종</Text>
        <TextInput
          style={styles.input}
          value={breed}
          onChangeText={setBreed}
          testID="edit-profile-breed"
          accessibilityLabel="품종"
        />
        <Text style={styles.editLabel}>한 줄 소개</Text>
        <TextInput
          style={styles.input}
          value={bio}
          onChangeText={setBio}
          maxLength={200}
          testID="edit-profile-bio"
          accessibilityLabel="한 줄 소개"
        />

        <View style={styles.footer}>
          <Button
            testID="edit-profile-save"
            title={saving ? '저장 중…' : '저장'}
            disabled={saving}
            onPress={() => void save()}
          />
          <Button testID="edit-profile-close" title="닫기" onPress={onClose} />
        </View>
      </ScrollView>
    </Screen>
  );
}

// 길동물 프로필 헤더 — 펫 헤더와 같은 뼈대(아바타·이름·@handle·메타·카운트·버튼).
// XP·팔로워는 펫 전용 축이라 없고, 대신 Contributors·기록 수가 선다. 아바타는
// 공용 카드에 사진 컬럼이 없어(0026) 최신 게시물의 이미지로 대신한다.
function AnimalHeader({
  animal,
  posts,
  onOpenCommunal,
  onOpenSettings,
}: {
  animal: CaredAnimal;
  posts: AnimalPost[];
  onOpenCommunal: () => void;
  onOpenSettings: () => void;
}) {
  const avatarPath =
    posts.find((p) => p.post_media[0]?.media_type === 'image')?.post_media[0]?.storage_path ??
    null;
  return (
    <View style={styles.header}>
      <View style={styles.identityRow}>
        {avatarPath ? (
          <Image source={{ uri: MEDIA_BASE + avatarPath }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.animalAvatarFallback]}>
            <Text style={styles.animalAvatarEmoji}>
              {animal.species === 'cat' ? '🐈' : '🐕'}
            </Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.petName} testID="profile-animal-name">
            {animal.display_name}
            {animal.is_verified ? ' ✔' : ''}
          </Text>
          <Text style={styles.petHandle}>@{animal.handle}</Text>
          <Text style={styles.petMeta}>
            {animal.species === 'cat' ? '길고양이' : '길강아지'}
            {animal.area_label ? ` · ${animal.area_label}` : ''}
            {/* 별명이 표기명일 때 공용 이름 병기 — 두 축이 다른 것임을 화면이 말한다 */}
            {animal.alias ? ` · 공용 이름 ${animal.name}` : ''}
          </Text>
        </View>
      </View>

      <View style={styles.countRow}>
        <View style={styles.countItem}>
          <Text style={styles.countValue}>{animal.contributor_count}</Text>
          <Text style={styles.countLabel}>Contributors</Text>
        </View>
        <View style={styles.countItem}>
          <Text style={styles.countValue}>{animal.sighting_count}</Text>
          <Text style={styles.countLabel}>기록</Text>
        </View>
      </View>

      <Button
        testID="profile-open-communal"
        title="공동 프로필 · 돌봄 기록"
        onPress={onOpenCommunal}
      />
      <Button testID="profile-guardian-settings" title="보호자 설정" onPress={onOpenSettings} />
      <Text style={styles.sectionTitle}>게시물</Text>
    </View>
  );
}

// 펫 전환·길동물 진입은 전부 우상단 GlobalPetSwitcher("누구로 활동할까요?")가 담당한다
// — 이 헤더에는 나열식 전환 UI를 두지 않는다 (2026-08-20 사용자 결정).
function ProfileHeader({
  activePet,
  level,
  streak,
  badges,
  onOpenSettings,
  onEditProfile,
}: {
  activePet: Pet | null;
  level: { xp: number; level: number } | null;
  streak: number;
  badges: PetBadge[];
  onOpenSettings: () => void;
  onEditProfile: () => void;
}) {
  const isMemorial = activePet?.status === 'memorial';
  return (
    <View style={styles.header}>
      {activePet ? (
        <>
          <View style={styles.identityRow}>
            {activePet.avatar_path ? (
              <Image
                source={{ uri: MEDIA_BASE + activePet.avatar_path }}
                style={styles.avatar}
              />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback]}>
                <Text style={styles.avatarFace}>•ᴥ•</Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.petName} testID="profile-pet-name">
                {activePet.name} {isMemorial ? '🕊' : ''}
              </Text>
              <Text style={styles.petHandle} testID="profile-pet-handle">
                @{activePet.handle}
              </Text>
              <Text style={styles.petMeta}>
                {activePet.species === 'dog' ? '강아지' : '고양이'}
                {activePet.breed ? ` · ${activePet.breed}` : ''}
              </Text>
            </View>
          </View>

          {activePet.bio != null && activePet.bio !== '' && (
            <Text style={styles.bio}>{activePet.bio}</Text>
          )}
          {isMemorial && (
            <Text style={styles.memorialNote}>
              추모 프로필이에요. 기록과 추억은 그대로 보존돼요.
            </Text>
          )}

          <View style={styles.countRow}>
            <View style={styles.countItem}>
              <Text style={styles.countValue} testID="profile-follower-count">
                {activePet.follower_count}
              </Text>
              <Text style={styles.countLabel}>팔로워</Text>
            </View>
            <View style={styles.countItem}>
              <Text style={styles.countValue}>{activePet.following_count}</Text>
              <Text style={styles.countLabel}>팔로잉</Text>
            </View>
            <View style={styles.countItem}>
              <Text style={styles.countValue} testID="profile-pet-level">
                Lv.{level?.level ?? 1}
              </Text>
              <Text style={styles.countLabel}>{level?.xp ?? 0} XP</Text>
            </View>
            {!isMemorial && streak > 0 && (
              <View style={styles.countItem}>
                <Text style={styles.countValue}>🔥 {streak}</Text>
                <Text style={styles.countLabel}>연속 활동</Text>
              </View>
            )}
          </View>

          {badges.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {badges.map((b) => (
                <View key={b.badge_code} style={styles.badgeChip}>
                  <Text style={styles.badgeText}>🏅 {b.badges?.name ?? b.badge_code}</Text>
                </View>
              ))}
            </ScrollView>
          )}
        </>
      ) : (
        <Text style={styles.emptyPosts}>등록된 반려동물이 없어요.</Text>
      )}

      {activePet && !isMemorial && (
        <Button testID="profile-edit" title="프로필 편집" onPress={onEditProfile} />
      )}
      {activePet && !isMemorial && (
        <Button
          testID="profile-invite-friend"
          title={`${activePet.name}의 친구 초대하기`}
          onPress={() => void shareInvite(activePet)}
        />
      )}
      <Button
        testID="profile-guardian-settings"
        title="보호자 설정"
        onPress={onOpenSettings}
      />
      <Text style={styles.sectionTitle}>게시물</Text>
    </View>
  );
}

// ============================================================
// 보호자 설정 시트 — 게이트 1 프로필 탭의 사람 계정 기능 전체 (코드 이전·재사용)
// ============================================================
function GuardianSettingsSheet({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [newPetName, setNewPetName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [showConsents, setShowConsents] = useState(false);

  const petsQuery = useQuery({
    queryKey: ['pets'],
    queryFn: async () => {
      const result = await petService.listMyPets();
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
  });

  const pointsQuery = useQuery({
    queryKey: ['points'],
    queryFn: async () => {
      const result = await pointService.summary();
      return result.ok ? result.value : { balance: 0, recent: [] };
    },
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['pets'] });
    queryClient.invalidateQueries({ queryKey: ['points'] });
  };

  return (
    <Screen withBottom style={styles.container}>
      <FlatList
        data={petsQuery.data ?? []}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.sheetContent}
        renderItem={({ item, index }) => (
          <PetRow pet={item} index={index} onChanged={refresh} />
        )}
        ListHeaderComponent={
          <>
            <Text style={styles.sheetTitle}>보호자 설정</Text>
            <View style={styles.pointCard}>
              <Text style={styles.pointBalance} testID="profile-point-balance">
                {pointsQuery.data?.balance ?? 0}P
              </Text>
              <Text style={styles.pointLabel}>보유 포인트</Text>
              {(pointsQuery.data?.recent ?? []).slice(0, 5).map((t) => (
                <Text key={t.id} style={styles.pointRow}>
                  {t.amount > 0 ? '+' : ''}
                  {t.amount}P · {t.reason === 'routine_complete' ? '미션 완료' : t.reason}
                </Text>
              ))}
            </View>
            <Text style={styles.section}>내 반려동물</Text>
          </>
        }
        ListFooterComponent={
          <View style={styles.footer}>
            <View style={styles.addRow}>
              <TextInput
                style={styles.input}
                placeholder="이름"
                value={newPetName}
                onChangeText={setNewPetName}
                testID="profile-new-pet-name-input"
                accessibilityLabel="추가할 반려동물 이름"
              />
              <Button
                testID="profile-add-dog"
                title="강아지 추가"
                onPress={() => addPet(newPetName, 'dog', refresh, setNewPetName)}
              />
              <Button
                testID="profile-add-cat"
                title="고양이 추가"
                onPress={() => addPet(newPetName, 'cat', refresh, setNewPetName)}
              />
            </View>

            <Text style={styles.section}>가족 초대 코드 입력</Text>
            <View style={styles.addRow}>
              <TextInput
                style={styles.input}
                placeholder="전달받은 코드"
                autoCapitalize="none"
                value={inviteCode}
                onChangeText={setInviteCode}
                testID="profile-invite-code-input"
                accessibilityLabel="전달받은 가족 초대 코드"
              />
              <Button
                testID="profile-invite-accept"
                title="수락"
                onPress={async () => {
                  const result = await petService.acceptInvite(inviteCode);
                  if (result.ok) {
                    setInviteCode('');
                    refresh();
                    Alert.alert('가족이 됐어요!');
                  } else {
                    Alert.alert('수락 실패', result.error.message);
                  }
                }}
              />
            </View>

            <Text style={styles.section}>계정</Text>
            <Button
              testID="profile-open-consents"
              title="동의 관리"
              onPress={() => setShowConsents(true)}
            />
            <Button
              testID="profile-signout"
              title="로그아웃"
              onPress={() => authService.signOut()}
            />
            <Button
              testID="profile-delete-account"
              title="계정 삭제"
              color="#c0392b"
              onPress={() =>
                Alert.alert(
                  '계정을 삭제할까요?',
                  '개인 데이터는 삭제돼요. 게시물 처리 방식을 선택해 주세요. 되돌릴 수 없어요.',
                  [
                    { text: '취소', style: 'cancel' },
                    {
                      text: '게시물 남기고 삭제',
                      onPress: () => deleteAccount(true),
                    },
                    {
                      text: '전부 삭제',
                      style: 'destructive',
                      onPress: () => deleteAccount(false),
                    },
                  ],
                )
              }
            />
            <Button testID="profile-settings-close" title="닫기" onPress={onClose} />
          </View>
        }
      />
      {/* 게이트 1은 스택 내비 없이 모달로 — 스크린 수 늘면 native-stack 도입 (Design §5.1) */}
      <Modal
        visible={showConsents}
        animationType="slide"
        onRequestClose={() => setShowConsents(false)}
      >
        <ConsentSettingsScreen onClose={() => setShowConsents(false)} />
      </Modal>
    </Screen>
  );
}

async function deleteAccount(keepPosts: boolean) {
  const result = await authService.deleteAccount(keepPosts);
  if (result.ok) return;
  // 재인증 요구는 실패가 아니라 다음 단계 안내다 — 로그아웃시켜 재로그인 경로로 보낸다 (Design §6.1)
  if (result.error.code === 'AUTH_REVERIFY') {
    Alert.alert('다시 로그인이 필요해요', result.error.message, [
      { text: '취소', style: 'cancel' },
      { text: '다시 로그인', onPress: () => void authService.signOut() },
    ]);
    return;
  }
  Alert.alert('삭제 실패', result.error.message);
}

async function addPet(
  name: string,
  species: 'dog' | 'cat',
  refresh: () => void,
  reset: (v: string) => void,
) {
  if (!name.trim()) {
    Alert.alert('이름을 입력해 주세요');
    return;
  }
  const result = await petService.createPet({
    name: name.trim(),
    species,
    birthdate: null,
    weight_kg: null,
    neutered: null,
  });
  if (result.ok) {
    reset('');
    refresh();
  } else {
    Alert.alert('등록 실패', result.error.message);
  }
}

function PetRow({
  pet,
  index,
  onChanged,
}: {
  pet: Pet;
  index: number;
  onChanged: () => void;
}) {
  const isMemorial = pet.status === 'memorial';
  return (
    <View style={styles.petRow} testID={`pet-row-${index}`}>
      <Text style={styles.petRowName} testID={`pet-row-${index}-name`}>
        {pet.name} {isMemorial ? '🕊 (추모)' : ''} <Text style={styles.petHandle}>@{pet.handle}</Text>
      </Text>
      <View style={styles.petActions}>
        {!isMemorial && (
          <>
            <Button
              testID={`pet-row-${index}-invite`}
              title="가족 초대"
              onPress={async () => {
                const result = await petService.inviteGuardian(pet.id);
                if (result.ok) Alert.alert('초대 코드', result.value.code);
                else Alert.alert('초대 실패', result.error.message);
              }}
            />
            <Button
              testID={`pet-row-${index}-memorial`}
              title="추모"
              onPress={() =>
                Alert.alert(
                  `${pet.name}를 추모 상태로 바꿀까요?`,
                  '모든 미션 알림이 중단돼요. 게시물과 추억은 보존되고, 7일 안에는 되돌릴 수 있어요.',
                  [
                    { text: '취소', style: 'cancel' },
                    {
                      text: '전환',
                      onPress: async () => {
                        const result = await petService.setMemorial(pet);
                        if (!result.ok) Alert.alert('실패', result.error.message);
                        onChanged();
                      },
                    },
                  ],
                )
              }
            />
          </>
        )}
        {isMemorial && (
          <Button
            testID={`pet-row-${index}-undo-memorial`}
            title="되돌리기"
            onPress={async () => {
              const result = await petService.undoMemorial(pet);
              if (!result.ok) Alert.alert('실패', result.error.message);
              onChanged();
            }}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { padding: 16, gap: 12 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 72, height: 72, borderRadius: 24 },
  avatarFallback: {
    backgroundColor: colors.primaryDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFace: { color: colors.creamOverlay, fontSize: 20 },
  // 길동물 아바타 폴백 — 점선 테두리(돌봄 관계 표시, 스위처와 같은 문법)
  animalAvatarFallback: {
    backgroundColor: colors.card,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  animalAvatarEmoji: { fontSize: 30 },
  petName: { fontSize: 20, fontFamily: fonts.bold, color: colors.textPrimary },
  petHandle: { fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary },
  petMeta: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 2 },
  bio: { fontSize: 14, fontFamily: fonts.regular, color: colors.textPrimary },
  memorialNote: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary },
  countRow: { flexDirection: 'row', gap: 24 },
  badgeChip: {
    backgroundColor: colors.surfaceGreen,
    borderRadius: radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginRight: 8,
  },
  badgeText: { fontSize: 12, fontFamily: fonts.medium, color: colors.primaryDeep },
  countItem: { alignItems: 'center' },
  countValue: { fontSize: 17, fontFamily: fonts.bold, color: colors.textPrimary },
  countLabel: { fontSize: 11, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 2 },
  sectionTitle: { fontSize: 15, fontFamily: fonts.bold, color: colors.textPrimary, marginTop: 4 },
  emptyPosts: {
    padding: 24,
    textAlign: 'center',
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
  // ── 프로필 편집 시트
  editContent: { padding: 20, gap: 4 },
  editLabel: {
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: 12,
  },
  editAvatarPick: {
    alignSelf: 'center',
    marginTop: 12,
    alignItems: 'center',
    justifyContent: 'center',
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  editAvatarPreview: { width: 96, height: 96, borderRadius: 48 },
  editAvatarText: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary },
  // ── 보호자 설정 시트
  sheetContent: { paddingHorizontal: 16 },
  sheetTitle: { fontSize: 22, fontFamily: fonts.bold, color: colors.textPrimary, marginTop: 8 },
  section: {
    fontSize: 18,
    fontFamily: fonts.bold,
    marginTop: 16,
    marginBottom: 8,
    color: colors.textPrimary,
  },
  pointCard: {
    backgroundColor: colors.darkCard,
    borderRadius: 17,
    padding: 16,
    marginTop: 8,
  },
  pointBalance: { color: '#ffffff', fontSize: 24, fontFamily: fonts.bold },
  pointLabel: { color: colors.darkTextSub, fontSize: 12, fontFamily: fonts.regular, marginTop: 2 },
  pointRow: { color: colors.darkTextSub, fontSize: 12, fontFamily: fonts.regular, marginTop: 6 },
  petRow: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.cardBorder,
  },
  petRowName: { fontSize: 16, fontFamily: fonts.medium, color: colors.textPrimary },
  petActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 8,
    padding: 10,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
  },
  footer: { marginTop: 8, gap: 8, paddingBottom: 48 },
});
