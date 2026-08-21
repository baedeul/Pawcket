// Presentation: 내 게시물 내용 수정 시트 — 피드 카드·숏폼 소유자 메뉴에서 연다
//
// 펫 게시물 전용이다. 길동물 공동 피드는 내용이 잠겨 있고(0031 — 여러 발견자의
// 기록 공간이라 바꿔치기 금지) 이 시트로 들어오는 진입점 자체가 없다.
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { feedService, type Post } from '../services/feed-service';
import { colors, fonts, radius } from '@/theme';

interface Props {
  post: Post | null;
  onClose: () => void;
  /** 저장 성공 후 — 호출부가 자기 목록 캐시를 무효화한다 */
  onSaved: () => void;
}

export function EditPostModal({ post, onClose, onSaved }: Props) {
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);

  // 열 때마다 현재 내용으로 초기화 — 이전 편집이 다른 게시물에 새면 안 된다
  useEffect(() => {
    if (post) setBody(post.body ?? '');
  }, [post?.id]);

  const save = async () => {
    if (!post) return;
    setSaving(true);
    const result = await feedService.updatePostBody(post.id, body.trim() || null);
    setSaving(false);
    if (!result.ok) {
      Alert.alert('수정하지 못했어요', result.error.message);
      return;
    }
    onSaved();
  };

  return (
    <Modal visible={post != null} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
        <View style={styles.sheet} testID="edit-post-sheet">
          <Text style={styles.title}>게시물 수정</Text>
          <TextInput
            style={styles.input}
            value={body}
            onChangeText={setBody}
            multiline
            autoFocus
            testID="edit-post-input"
            accessibilityLabel="게시물 내용"
          />
          <View style={styles.row}>
            <Pressable onPress={onClose} testID="edit-post-cancel">
              <Text style={styles.cancel}>취소</Text>
            </Pressable>
            <Pressable onPress={() => void save()} disabled={saving} testID="edit-post-save">
              <Text style={[styles.save, saving && styles.saveOff]}>
                {saving ? '저장 중…' : '저장'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: 20,
    gap: 10,
  },
  title: { fontSize: 17, fontFamily: fonts.bold, color: colors.textPrimary },
  input: {
    minHeight: 80,
    maxHeight: 200,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: radius.card,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
    textAlignVertical: 'top',
  },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: 20, marginTop: 4 },
  cancel: { fontSize: 15, fontFamily: fonts.medium, color: colors.textSecondary },
  save: { fontSize: 15, fontFamily: fonts.bold, color: colors.primary },
  saveOff: { color: colors.textSecondary },
});
