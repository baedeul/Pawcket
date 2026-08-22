// Presentation: 챌린지 연결 시트 (시안 09) — 참가 중인 챌린지에서 고른다.
// 참가 안 한 챌린지는 "추천 챌린지"로만 보이고, 연결하려면 먼저 참가해야 한다
// (posts.challenge_id는 참가 펫만 허용 — 0017 INSERT 정책).
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Challenge } from '@/features/challenges/services/challenge-service';
import { BottomSheet, PillButton } from '@/components/ui';
import { IcCheck, SearchIcon } from '@/components/icons';
import { colors, fonts, radius } from '@/theme';

interface Props {
  visible: boolean;
  challenges: Challenge[];
  joinedIds: Set<string>;
  selectedId: string | null;
  onSelect: (challengeId: string | null) => void;
  onClose: () => void;
}

function daysLeft(endsAt: string): number {
  return Math.max(0, Math.ceil((new Date(endsAt).getTime() - Date.now()) / (24 * 3600 * 1000)));
}

export function ChallengeSelectSheet({ visible, challenges, joinedIds, selectedId, onSelect, onClose }: Props) {
  const [q, setQ] = useState('');
  const filtered = challenges.filter((c) => c.title.toLowerCase().includes(q.trim().toLowerCase()));
  const joined = filtered.filter((c) => joinedIds.has(c.id));
  const others = filtered.filter((c) => !joinedIds.has(c.id));
  return (
    <BottomSheet visible={visible} onClose={onClose} testID="challenge-select-sheet">
      <Text style={styles.title}>챌린지에 연결하기</Text>
      <View style={styles.search}>
        <SearchIcon width={18} height={18} color={colors.primary} />
        <TextInput
          style={styles.searchInput}
          placeholder="챌린지 검색"
          value={q}
          onChangeText={setQ}
          testID="challenge-select-search"
        />
      </View>
      {joined.length === 0 ? (
        <Text style={styles.empty}>참가 중인 챌린지가 없어요. 홈의 챌린지 카드에서 먼저 참가해 보세요.</Text>
      ) : (
        joined.map((c) => {
          const on = c.id === selectedId;
          return (
            <Pressable
              key={c.id}
              style={[styles.row, on && styles.rowOn]}
              onPress={() => {
                onSelect(on ? null : c.id);
                onClose();
              }}
              testID={`composer-challenge-${c.slug}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${c.title} 연결`}
            >
              <View style={[styles.badge, on && styles.badgeOn]}>
                <IcCheck width={26} height={26} color={on ? '#ffffff' : colors.coral} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{c.title}</Text>
                <Text style={styles.rowMeta}>{daysLeft(c.ends_at)}일 남음 · 오늘 인증 가능</Text>
                <View style={styles.xpPill}>
                  <Text style={styles.xpText}>+{c.join_xp} XP</Text>
                </View>
              </View>
            </Pressable>
          );
        })
      )}
      {others.length > 0 && (
        <>
          <Text style={styles.sub}>추천 챌린지</Text>
          <View style={styles.recoCard}>
            {others.map((c, i) => (
              <View key={c.id} style={[styles.recoRow, i > 0 && styles.recoDivider]}>
                <Text style={styles.recoTitle}>{c.title}</Text>
                <Text style={styles.rowMeta}>{daysLeft(c.ends_at)}일 남음 · 참가 후 연결할 수 있어요</Text>
              </View>
            ))}
          </View>
        </>
      )}
      <PillButton title="챌린지 연결하기" onPress={onClose} style={styles.confirm} testID="challenge-select-confirm" />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 22, fontFamily: fonts.bold, color: colors.textPrimary, textAlign: 'center', marginBottom: 16 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: radius.card,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.card,
    marginBottom: 14,
  },
  searchInput: { flex: 1, fontSize: 15, fontFamily: fonts.regular, color: colors.textPrimary },
  empty: { fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary, textAlign: 'center', paddingVertical: 16 },
  row: {
    flexDirection: 'row',
    gap: 14,
    padding: 14,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    marginBottom: 10,
  },
  rowOn: { borderColor: colors.coral },
  badge: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center' },
  badgeOn: { backgroundColor: colors.coral },
  rowTitle: { fontSize: 18, fontFamily: fonts.bold, color: colors.textPrimary },
  rowMeta: { fontSize: 12, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 2 },
  xpPill: { alignSelf: 'flex-start', marginTop: 6, backgroundColor: colors.coral, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  xpText: { color: '#ffffff', fontSize: 12, fontFamily: fonts.bold },
  sub: { fontSize: 15, fontFamily: fonts.bold, color: colors.textPrimary, marginTop: 6, marginBottom: 8 },
  recoCard: { backgroundColor: colors.card, borderRadius: radius.card, borderWidth: 1, borderColor: colors.cardBorder, paddingHorizontal: 14 },
  recoRow: { paddingVertical: 12 },
  recoDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.cardBorder },
  recoTitle: { fontSize: 15, fontFamily: fonts.bold, color: colors.textPrimary },
  confirm: { marginTop: 16 },
});
