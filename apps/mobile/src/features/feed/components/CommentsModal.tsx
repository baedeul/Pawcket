// Presentation: 댓글 모달 (FR-10 잔여 — Act-5 마감. 목록+작성, 게이트 1 최소 범위)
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

import { feedService } from '../services/feed-service';
import { Center } from '@/components/Center';
import { Screen } from '@/components/Screen';
import { useActivePet } from '@/features/pets/active-pet-context';
import { colors, fonts, radius } from '@/theme';

interface Props {
  postId: string | null; // null이면 닫힘
  onClose: () => void;
  onChanged: () => void;
}

export function CommentsModal({ postId, onClose, onChanged }: Props) {
  const queryClient = useQueryClient();
  const { activePetId } = useActivePet();
  const [body, setBody] = useState('');

  const commentsQuery = useQuery({
    queryKey: ['comments', postId],
    enabled: postId != null,
    queryFn: async () => {
      const result = await feedService.listComments(postId!);
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    },
  });

  const submit = async () => {
    if (!body.trim() || !postId) return;
    if (!activePetId) {
      Alert.alert('반려동물을 먼저 등록해 주세요', '댓글은 내 펫 명의로 남아요.');
      return;
    }
    const result = await feedService.addComment(postId, activePetId, body.trim());
    if (!result.ok) {
      Alert.alert('댓글 실패', result.error.message);
      return;
    }
    setBody('');
    queryClient.invalidateQueries({ queryKey: ['comments', postId] });
    onChanged(); // comment_count 캐시 갱신 (0003 카운터 트리거)
  };

  return (
    <Modal visible={postId != null} animationType="slide" onRequestClose={onClose}>
      <Screen withBottom style={styles.container}>
        <Text style={styles.title}>댓글</Text>
        <FlatList
          data={commentsQuery.data ?? []}
          keyExtractor={(c) => c.id}
          renderItem={({ item }) => (
            <View style={styles.commentRow}>
              <Text style={styles.commentAuthor}>
                {item.author_pet
                  ? `${item.author_pet.name} @${item.author_pet.handle}`
                  : item.actor_user_id
                    ? '가족·이웃'
                    : '탈퇴한 사용자'}
              </Text>
              <Text style={styles.commentBody}>{item.body}</Text>
            </View>
          )}
          ListEmptyComponent={<Center text="첫 댓글을 남겨보세요" />}
          contentContainerStyle={{ flexGrow: 1 }}
        />
        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            placeholder="따뜻한 댓글을 남겨주세요"
            value={body}
            onChangeText={setBody}
          />
          <Button title="등록" onPress={submit} />
        </View>
        <Button title="닫기" onPress={onClose} />
      </Screen>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20 },
  title: { fontSize: 20, fontFamily: fonts.bold, color: colors.textPrimary, marginBottom: 12 },
  commentRow: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    padding: 12,
    marginBottom: 8,
  },
  commentAuthor: { fontSize: 11, fontFamily: fonts.medium, color: colors.textDisabled },
  commentBody: { fontSize: 14, fontFamily: fonts.regular, color: colors.textPrimary, marginTop: 4 },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 8 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 8,
    padding: 10,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
    backgroundColor: colors.card,
  },
});
