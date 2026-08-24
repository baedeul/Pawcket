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


import { petService, type Pet, type PetPublicProfile } from '../services/pet-service';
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
import { NotificationInboxScreen } from '@/features/notifications/components/NotificationInboxScreen';
import { notificationService } from '@/features/notifications/services/notification-service';
import { PetPublicProfileModal } from '../components/PetPublicProfileModal';
import { Screen } from '@/components/Screen';
import { SwipeBack } from '@/components/SwipeBack';
import { CommentsModal } from '@/features/feed/components/CommentsModal';
import type { Post } from '@/features/feed/services/feed-service';
import { BottomSheet, PillButton } from '@/components/ui';
import { IcBell, IcChevronRight, IcGear, IcPaw, IcPencil, IcUsers } from '@/components/icons';
import { followService } from '@/features/follow/services/follow-service';
import { levelProgress } from '@/domain/xp-level';
import { Center } from '@/components/Center';
import { colors, fonts, radius, shadow } from '@/theme';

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
  const [showManage, setShowManage] = useState(false);
  const [showConsents, setShowConsents] = useState(false);
  const [showInbox, setShowInbox] = useState(false);
  const [inboxPost, setInboxPost] = useState<string | null>(null); // 알림 탭스루 — 인박스 Modal 안에 중첩
  const [inboxPet, setInboxPet] = useState<string | null>(null);
  const [tab, setTab] = useState<'posts' | 'friends'>('posts');
  const [viewPost, setViewPost] = useState<Post | null>(null); // 그리드 탭 → 큰 화면

  // 종 배지 — 미읽음 수. 실패는 0으로 삼킨다(배지일 뿐, 목록이 진실의 원천).
  const unreadQuery = useQuery({
    queryKey: ['notifications-unread'],
    queryFn: async () => {
      const result = await notificationService.unreadCount();
      return result.ok ? result.value : 0;
    },
  });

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
  // 친구 탭 — 팔로우 중인 펫의 공개 프로필
  const friendsQuery = useQuery({
    queryKey: ['friends', activePet?.id],
    enabled: activePet != null && tab === 'friends',
    queryFn: async () => {
      const ids = await followService.listFollowing(activePet!.id);
      if (!ids.ok) return [] as PetPublicProfile[];
      const profiles = await Promise.all(ids.value.map((id) => petService.getPublicProfile(id)));
      return profiles.flatMap((r) => (r.ok && r.value ? [r.value] : []));
    },
  });

  // 우상단 스위처에서 길동물을 골랐으면 프로필 탭이 그 아이를 보여준다 (2026-08-22
  // 사용자 결정 — 펫과 같은 레이아웃). 조회가 못 잡으면(로딩·돌봄 목록 이탈) 펫으로 폴백.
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
  const activeAnimal = activeAnimalId
    ? ((caredQuery.data ?? []).find((a) => a.id === activeAnimalId) ?? null)
    : null;

  const animalPostsQuery = useQuery({
    queryKey: ['care-posts', activeAnimal?.id],
    enabled: activeAnimal != null,
    queryFn: async () => {
      const result = await careService.listAnimalPosts(activeAnimal!.id);
      return result.ok ? result.value : [];
    },
  });

  if (petsQuery.isLoading) return <Center text="불러오는 중…" />;

  const guardianSettingsModal = (
    <Modal visible={showSettings} animationType="slide" onRequestClose={() => setShowSettings(false)}>
      <SwipeBack onBack={() => setShowSettings(false)}>
        <GuardianSettingsSheet onClose={() => setShowSettings(false)} />
      </SwipeBack>
    </Modal>
  );
  const consentsModal = (
    <Modal visible={showConsents} animationType="slide" onRequestClose={() => setShowConsents(false)}>
      <SwipeBack onBack={() => setShowConsents(false)}>
        <ConsentSettingsScreen onClose={() => setShowConsents(false)} />
      </SwipeBack>
    </Modal>
  );
  const inboxModal = (
    <NotificationInboxScreen
      visible={showInbox}
      onClose={() => setShowInbox(false)}
      onOpenPost={(id) => setInboxPost(id)}
      onOpenPet={(id) => setInboxPet(id)}
    >
      {/* iOS 형제 Modal 미표시 함정 — 탭스루 상세는 인박스 Modal 안에 중첩한다 */}
      <CommentsModal
        postId={inboxPost}
        onClose={() => setInboxPost(null)}
        onChanged={() => void queryClient.invalidateQueries({ queryKey: ['pet-posts'] })}
      />
      <PetPublicProfileModal petId={inboxPet} onClose={() => setInboxPet(null)} />
    </NotificationInboxScreen>
  );
  const postViewer = (
    <CommentsModal
      postId={viewPost?.id ?? null}
      post={viewPost}
      onClose={() => setViewPost(null)}
      onChanged={() => queryClient.invalidateQueries({ queryKey: ['pet-posts'] })}
    />
  );

  if (activeAnimal) {
    return (
      <Screen style={styles.container}>
        <FlatList
          data={animalPostsQuery.data ?? []}
          keyExtractor={(p) => p.id}
          numColumns={GRID_COLUMNS}
          contentContainerStyle={hs.listContent}
          ListHeaderComponent={
            <AnimalHeader
              animal={activeAnimal}
              posts={animalPostsQuery.data ?? []}
              onOpenCommunal={() => setShowCommunal(true)}
              onOpenManage={() => setShowManage(true)}
              onOpenInbox={() => setShowInbox(true)}
              unread={(unreadQuery.data ?? 0) > 0}
            />
          }
          renderItem={({ item }) => (
            <PostGridCell post={item} columns={GRID_COLUMNS} onPress={() => setShowCommunal(true)} />
          )}
          ListEmptyComponent={
            <EmptyPosts text={`${activeAnimal.display_name}의 첫 순간을\n공동 프로필에서 기록해보세요`} />
          }
        />
        <AnimalProfileScreen
          animalId={showCommunal ? activeAnimal.id : null}
          onClose={() => setShowCommunal(false)}
        />
        <ManageSheet
          visible={showManage}
          onClose={() => setShowManage(false)}
          rows={[
            { key: 'settings', icon: IcGear, label: '보호자 설정', testID: 'profile-guardian-settings', onPress: () => setShowSettings(true) },
            { key: 'consents', icon: IcBell, label: '알림 설정', onPress: () => setShowConsents(true) },
          ]}
        />
        {guardianSettingsModal}
        {consentsModal}
        {inboxModal}
      </Screen>
    );
  }

  return (
    <Screen style={styles.container}>
      <FlatList
        data={tab === 'posts' ? (postsQuery.data ?? []) : []}
        keyExtractor={(p) => p.id}
        numColumns={GRID_COLUMNS}
        contentContainerStyle={hs.listContent}
        ListHeaderComponent={
          <ProfileHeader
            activePet={activePet}
            level={levelQuery.data ?? null}
            streak={streakQuery.data ?? 0}
            badges={badgesQuery.data ?? []}
            tab={tab}
            onTabChange={setTab}
            onOpenManage={() => setShowManage(true)}
            onOpenInbox={() => setShowInbox(true)}
            unread={(unreadQuery.data ?? 0) > 0}
          />
        }
        renderItem={({ item }) => (
          <PostGridCell post={item} columns={GRID_COLUMNS} onPress={() => setViewPost(item)} testID={`profile-post-${item.id}`} />
        )}
        ListEmptyComponent={
          tab === 'friends' ? (
            <FriendsList friends={friendsQuery.data ?? []} loading={friendsQuery.isLoading} />
          ) : activePet ? (
            <EmptyPosts text={`${activePet.name}의 첫 순간을\n기록해보세요`} />
          ) : (
            <EmptyPosts text={'반려동물을 등록하면\n이곳에 프로필과 타임라인이 생겨요'} />
          )
        }
      />
      <ManageSheet
        visible={showManage}
        onClose={() => setShowManage(false)}
        rows={[
          ...(activePet && activePet.status !== 'memorial'
            ? [
                { key: 'edit', icon: IcPencil, label: '프로필 편집', testID: 'profile-edit', onPress: () => setShowEdit(true) },
                { key: 'invite', icon: IcUsers, label: '친구 초대하기', testID: 'profile-invite-friend', onPress: () => void shareInvite(activePet) },
              ]
            : []),
          { key: 'settings', icon: IcGear, label: '보호자 설정', testID: 'profile-guardian-settings', onPress: () => setShowSettings(true) },
          { key: 'consents', icon: IcBell, label: '알림 설정', testID: 'profile-consents', onPress: () => setShowConsents(true) },
        ]}
      />
      {guardianSettingsModal}
      {consentsModal}
        {inboxModal}
      {postViewer}
      {/* 프로필 편집 — handle·품종·소개·아바타 (Act-1: updateProfile 배선) */}
      {activePet && (
        <Modal visible={showEdit} animationType="slide" onRequestClose={() => setShowEdit(false)}>
          <SwipeBack onBack={() => setShowEdit(false)}>
          <EditProfileSheet
            pet={activePet}
            onClose={() => setShowEdit(false)}
            onSaved={() => {
              setShowEdit(false);
              queryClient.invalidateQueries({ queryKey: ['pets'] });
            }}
          />
          </SwipeBack>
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
/** 상단 바 — "Pawcket" 워드마크 + 종(알림함, 0035 재배선) + 톱니(프로필 관리). */
function TopBar({ onBell, onGear, unread }: { onBell: () => void; onGear: () => void; unread: boolean }) {
  return (
    <View style={hs.topBar}>
      <Text style={hs.wordmark}>Pawcket</Text>
      <View style={hs.topActions}>
        <Pressable onPress={onBell} accessibilityRole="button" accessibilityLabel="알림" hitSlop={8} testID="profile-bell">
          <IcBell width={24} height={24} color={colors.textPrimary} />
          {/* 하드코딩이던 점을 실제 미읽음 수로 — 0035 */}
          {unread && <View style={hs.bellDot} />}
        </Pressable>
        <Pressable onPress={onGear} accessibilityRole="button" accessibilityLabel="프로필 관리" hitSlop={8} testID="profile-manage">
          <IcGear width={24} height={24} color={colors.textPrimary} />
        </Pressable>
      </View>
    </View>
  );
}

function ManageSheet({
  visible,
  onClose,
  rows,
}: {
  visible: boolean;
  onClose: () => void;
  rows: { key: string; icon: typeof IcGear; label: string; testID?: string; onPress: () => void }[];
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} testID="profile-manage-sheet">
      <View style={hs.manageHead}>
        <Text style={hs.manageTitle}>프로필 관리</Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="닫기" hitSlop={8}>
          <Text style={hs.manageClose}>✕</Text>
        </Pressable>
      </View>
      {rows.map((r) => (
        <Pressable
          key={r.key}
          style={hs.manageRow}
          testID={r.testID}
          accessibilityRole="button"
          accessibilityLabel={r.label}
          onPress={() => {
            onClose();
            // 시트 해제 애니메이션과 다음 모달이 경합하지 않게 한 틱 뒤에 연다
            setTimeout(r.onPress, 250);
          }}
        >
          <r.icon width={22} height={22} color={colors.primaryDeep} />
          <Text style={hs.manageLabel}>{r.label}</Text>
          <IcChevronRight width={20} height={20} color={colors.textSecondary} />
        </Pressable>
      ))}
    </BottomSheet>
  );
}

function EmptyPosts({ text }: { text: string }) {
  return (
    <View style={hs.emptyCard}>
      <IcPaw width={88} height={88} color={colors.primary} />
      <Text style={hs.emptyText}>{text}</Text>
    </View>
  );
}

function FriendsList({ friends, loading }: { friends: PetPublicProfile[]; loading: boolean }) {
  if (loading) return <Text style={hs.friendsHint}>불러오는 중…</Text>;
  if (friends.length === 0) {
    return <Text style={hs.friendsHint}>아직 팔로우한 친구가 없어요. 홈 돋보기에서 새 친구를 찾아보세요!</Text>;
  }
  return (
    <View style={hs.friendsWrap}>
      {friends.map((f) => (
        <View key={f.id} style={hs.friendRow}>
          {f.avatar_path ? (
            <Image source={{ uri: MEDIA_BASE + f.avatar_path }} style={hs.friendAvatar} />
          ) : (
            <View style={[hs.friendAvatar, hs.friendAvatarFallback]}>
              <IcPaw width={18} height={18} color={colors.coral} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={hs.friendName}>{f.name}</Text>
            <Text style={hs.friendHandle}>@{f.handle}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

// 길동물 프로필 헤더 — 펫 헤더와 같은 뼈대(아바타·이름·@handle·메타·카운트). XP·팔로워는
// 펫 전용 축이라 없고, 대신 Contributors·기록 수가 선다. 아바타는 공용 카드에 사진 컬럼이
// 없어(0026) 최신 게시물의 이미지로 대신한다.
function AnimalHeader({
  animal,
  posts,
  onOpenCommunal,
  onOpenManage,
  onOpenInbox,
  unread,
}: {
  animal: CaredAnimal;
  posts: AnimalPost[];
  onOpenCommunal: () => void;
  onOpenManage: () => void;
  onOpenInbox: () => void;
  unread: boolean;
}) {
  const avatarPath =
    posts.find((p) => p.post_media[0]?.media_type === 'image')?.post_media[0]?.storage_path ?? null;
  return (
    <View style={hs.header}>
      <TopBar onBell={onOpenInbox} onGear={onOpenManage} unread={unread} />
      <View style={[hs.avatarFrame, hs.avatarFrameAnimal]}>
        {avatarPath ? (
          <Image source={{ uri: MEDIA_BASE + avatarPath }} style={hs.avatarImg} />
        ) : (
          <View style={[hs.avatarImg, hs.avatarFallback]}>
            <Text style={hs.avatarEmoji}>{animal.species === 'cat' ? '🐱' : '🐶'}</Text>
          </View>
        )}
      </View>
      <Text style={hs.name} testID="profile-animal-name">
        {animal.display_name}
        {animal.is_verified ? ' ✔' : ''}
      </Text>
      <Text style={hs.handle}>@{animal.handle}</Text>
      <Text style={hs.meta}>
        {animal.species === 'cat' ? '길고양이' : '길강아지'}
        {animal.area_label ? ` · ${animal.area_label}` : ''}
        {animal.alias ? ` · 공용 이름 ${animal.name}` : ''}
      </Text>
      <Text style={hs.statsLine}>
        Contributors <Text style={hs.statsStrong}>{animal.contributor_count}</Text>
        {'  ·  '}기록 <Text style={hs.statsStrong}>{animal.sighting_count}</Text>
      </Text>
      <View style={hs.cardsRow}>
        <PillButton
          title="공동 프로필 · 돌봄 기록"
          onPress={onOpenCommunal}
          testID="profile-open-communal"
          style={{ flex: 1 }}
        />
      </View>
      <View style={hs.tabs}>
        <View style={[hs.tabItem, hs.tabItemOn]}>
          <Text style={[hs.tabText, hs.tabTextOn]}>Post</Text>
        </View>
      </View>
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
  tab,
  onTabChange,
  onOpenManage,
  onOpenInbox,
  unread,
}: {
  activePet: Pet | null;
  level: { xp: number; level: number } | null;
  streak: number;
  badges: PetBadge[];
  tab: 'posts' | 'friends';
  onTabChange: (t: 'posts' | 'friends') => void;
  onOpenManage: () => void;
  onOpenInbox: () => void;
  unread: boolean;
}) {
  const isMemorial = activePet?.status === 'memorial';
  const xp = level?.xp ?? 0;
  const prog = levelProgress(xp);
  const firstBadge = badges[0];
  return (
    <View style={hs.header}>
      <TopBar onBell={onOpenInbox} onGear={onOpenManage} unread={unread} />
      {activePet ? (
        <>
          <View style={hs.avatarFrame}>
            {activePet.avatar_path ? (
              <Image source={{ uri: MEDIA_BASE + activePet.avatar_path }} style={hs.avatarImg} />
            ) : (
              <View style={[hs.avatarImg, hs.avatarFallback]}>
                <Text style={hs.avatarEmoji}>{activePet.species === 'cat' ? '🐱' : '🐶'}</Text>
              </View>
            )}
          </View>
          <Text style={hs.name} testID="profile-pet-name">
            {activePet.name} {isMemorial ? '🕊' : ''}
          </Text>
          <Text style={hs.handle} testID="profile-pet-handle">
            @{activePet.handle}
          </Text>
          <Text style={hs.meta}>
            {activePet.species === 'dog' ? '강아지' : '고양이'}
            {activePet.breed ? ` · ${activePet.breed}` : ''}
          </Text>
          {activePet.bio != null && activePet.bio !== '' && <Text style={hs.bio}>{activePet.bio}</Text>}
          {isMemorial && <Text style={hs.memorialNote}>추모 프로필이에요. 기록과 추억은 그대로 보존돼요.</Text>}

          <Text style={hs.statsLine}>
            팔로워 <Text style={hs.statsStrong} testID="profile-follower-count">{activePet.follower_count}</Text>
            {'  ·  '}팔로잉 <Text style={hs.statsStrong}>{activePet.following_count}</Text>
            {'  ·  '}
            <Text style={hs.statsStrong} testID="profile-pet-level">Lv.{level?.level ?? 1}</Text>
            {!isMemorial && streak > 0 ? (
              <>
                {'  ·  '}🔥 <Text style={hs.statsStrong}>{streak}일</Text>
              </>
            ) : null}
          </Text>

          <View style={hs.cardsRow}>
            <View style={hs.xpCard}>
              <View style={hs.xpHead}>
                <Text style={hs.xpLabel}>
                  XP <Text style={hs.xpValue}>{xp}</Text>
                  <Text style={hs.xpNext}>/{prog.next}</Text>
                </Text>
                <IcPaw width={18} height={18} color={colors.coral} />
              </View>
              <View style={hs.xpTrack}>
                <View style={[hs.xpFill, { width: `${Math.round(prog.ratio * 100)}%` }]} />
              </View>
            </View>
            <View style={hs.badgeCard}>
              <IcPaw width={20} height={20} color="#ffffff" />
              <Text style={hs.badgeText} numberOfLines={1}>
                {firstBadge ? (firstBadge.badges?.name ?? firstBadge.badge_code) : '첫 배지를 모아보세요'}
              </Text>
            </View>
          </View>
        </>
      ) : (
        <Text style={hs.friendsHint}>등록된 반려동물이 없어요.</Text>
      )}

      <View style={hs.tabs}>
        {(
          [
            ['posts', 'Post'],
            ['friends', '친구'],
          ] as const
        ).map(([key, label]) => (
          <Pressable
            key={key}
            style={[hs.tabItem, tab === key && hs.tabItemOn]}
            onPress={() => onTabChange(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }}
            testID={`profile-tab-${key}`}
          >
            <Text style={[hs.tabText, tab === key && hs.tabTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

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

// 리디자인 프로필 헤더 스타일 (2026-08-22) — 시안: Pawcket 워드마크·큰 라운드 아바타(코랄 테두리)·
// 통계 한 줄·XP 카드(민트)·배지 카드(코랄)·Post/친구 탭·빈 상태 카드.
const hs = StyleSheet.create({
  listContent: { paddingBottom: 60 },
  header: { paddingHorizontal: 20, paddingBottom: 8, alignItems: 'center' },
  topBar: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginRight: 52, // 우상단 전역 펫 스위처 자리
    marginTop: 4,
    marginBottom: 14,
  },
  wordmark: { fontSize: 28, fontFamily: fonts.bold, color: colors.primaryDeep },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  bellDot: { position: 'absolute', right: -1, top: -1, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.coral },
  avatarFrame: {
    width: 132,
    height: 132,
    borderRadius: 34,
    borderWidth: 3,
    borderColor: colors.coral,
    padding: 4,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  avatarFrameAnimal: { borderStyle: 'dashed', borderColor: colors.primary },
  avatarImg: { width: '100%', height: '100%', borderRadius: 26 },
  avatarFallback: { backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarEmoji: { fontSize: 62 },
  name: { fontSize: 28, fontFamily: fonts.bold, color: colors.textPrimary, marginTop: 14 },
  handle: { fontSize: 14, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 2 },
  meta: { fontSize: 14, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 2 },
  bio: { fontSize: 14, fontFamily: fonts.regular, color: colors.textPrimary, marginTop: 8, textAlign: 'center' },
  memorialNote: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 6 },
  statsLine: { fontSize: 14, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 12 },
  statsStrong: { fontFamily: fonts.bold, color: colors.textPrimary },
  cardsRow: { alignSelf: 'stretch', flexDirection: 'row', gap: 12, marginTop: 16 },
  xpCard: { flex: 1.6, backgroundColor: colors.surfaceGreen, borderRadius: radius.cardLg, padding: 14, gap: 10 },
  xpHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  xpLabel: { fontSize: 14, fontFamily: fonts.bold, color: colors.textPrimary },
  xpValue: { color: colors.coral },
  xpNext: { fontFamily: fonts.regular, color: colors.textSecondary },
  xpTrack: { height: 8, borderRadius: 4, backgroundColor: colors.card, overflow: 'hidden' },
  xpFill: { height: '100%', backgroundColor: colors.coral, borderRadius: 4 },
  badgeCard: {
    flex: 1,
    backgroundColor: colors.coral,
    borderRadius: radius.cardLg,
    padding: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  badgeText: { color: '#ffffff', fontSize: 13, fontFamily: fonts.bold, textAlign: 'center' },
  tabs: { alignSelf: 'stretch', flexDirection: 'row', marginTop: 20, borderBottomWidth: 1, borderColor: colors.cardBorder },
  tabItem: { flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2.5, borderColor: 'transparent', marginBottom: -1 },
  tabItemOn: { borderColor: colors.primary },
  tabText: { fontSize: 16, fontFamily: fonts.medium, color: colors.textSecondary },
  tabTextOn: { color: colors.primaryDeep, fontFamily: fonts.bold },
  emptyCard: {
    margin: 20,
    padding: 36,
    borderRadius: radius.cardLg,
    backgroundColor: colors.card,
    alignItems: 'center',
    gap: 18,
    ...shadow.card,
  },
  emptyText: { fontSize: 18, fontFamily: fonts.bold, color: colors.primaryDeep, textAlign: 'center', lineHeight: 26 },
  friendsHint: { padding: 24, textAlign: 'center', fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary },
  friendsWrap: { paddingHorizontal: 20, paddingTop: 8 },
  friendRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.cardBorder },
  friendAvatar: { width: 44, height: 44, borderRadius: 22 },
  friendAvatarFallback: { backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center' },
  friendName: { fontSize: 15, fontFamily: fonts.bold, color: colors.textPrimary },
  friendHandle: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary },
  manageHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  manageTitle: { fontSize: 20, fontFamily: fonts.bold, color: colors.textPrimary },
  manageClose: { fontSize: 18, color: colors.textSecondary, paddingHorizontal: 6 },
  manageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: radius.cardLg,
    backgroundColor: colors.surfaceGreen,
    marginBottom: 10,
  },
  manageLabel: { flex: 1, fontSize: 16, fontFamily: fonts.medium, color: colors.textPrimary },
});
