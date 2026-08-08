// Presentation: 프로필 탭 — 반려동물·추모·가족 초대/수락·포인트 내역·계정 삭제 (PRD 7.5)
import { useState } from 'react';
import {
  Alert,
  Button,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { petService, type Pet } from '../services/pet-service';
import { authService } from '@/features/auth/services/auth-service';
import { pointService } from '@/features/points/services/point-service';
import { ConsentSettingsScreen } from '@/features/settings/screens/ConsentSettingsScreen';
import { Screen } from '@/components/Screen';
import { colors, fonts } from '@/theme';

export function ProfileScreen() {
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
    <Screen style={styles.container}>
      <FlatList
        data={petsQuery.data ?? []}
        keyExtractor={(p) => p.id}
        renderItem={({ item, index }) => (
          <PetRow pet={item} index={index} onChanged={refresh} />
        )}
        ListHeaderComponent={
          <>
            <View style={styles.pointCard}>
              <Text style={styles.pointBalance} testID="profile-point-balance">
                {pointsQuery.data?.balance ?? 0}P
              </Text>
              <Text style={styles.pointLabel}>보유 포인트</Text>
              {(pointsQuery.data?.recent ?? []).slice(0, 5).map((t) => (
                <Text key={t.id} style={styles.pointRow}>
                  {t.amount > 0 ? '+' : ''}
                  {t.amount}P · {t.reason === 'routine_complete' ? '루틴 완료' : t.reason}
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
            <Button testID="profile-open-consents" title="동의 관리" onPress={() => setShowConsents(true)} />
            <Button testID="profile-signout" title="로그아웃" onPress={() => authService.signOut()} />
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
          </View>
        }
      />
      {/* 게이트 1은 스택 내비 없이 모달로 — 스크린 수 늘면 native-stack 도입 (Design §5.1) */}
      <Modal visible={showConsents} animationType="slide" onRequestClose={() => setShowConsents(false)}>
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
      <Text style={styles.petName} testID={`pet-row-${index}-name`}>
        {pet.name} {isMemorial ? '🕊 (추모)' : ''}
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
                  '모든 루틴 알림이 중단돼요. 7일 안에는 되돌릴 수 있어요.',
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
  container: { flex: 1, padding: 16, backgroundColor: colors.bg },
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
  petName: { fontSize: 16, fontFamily: fonts.medium, color: colors.textPrimary },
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
