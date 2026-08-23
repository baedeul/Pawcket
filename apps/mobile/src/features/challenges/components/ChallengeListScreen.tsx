// Presentation: 챌린지 모아 보기 — 홈 "모두 보기"에서 연다 (2026-08-22 요청)
// 캐러셀은 쌓이면 가로 스크롤이 버겁다. 전체 목록을 세로로, 카드 탭 → 상세.
import type { ReactNode } from 'react';
import { FlatList, Modal, StyleSheet, Text, View } from 'react-native';

import type { Challenge } from '../services/challenge-service';
import { ChallengeCard } from './ChallengeCard';
import { Screen } from '@/components/Screen';
import { SwipeBack } from '@/components/SwipeBack';
import { ScreenHeader } from '@/components/ui';
import { colors, fonts } from '@/theme';

interface Props {
  visible: boolean;
  challenges: Challenge[];
  joinedIds: Set<string>;
  onJoin: (challenge: Challenge) => void;
  onOpen: (challenge: Challenge) => void;
  onClose: () => void;
  /** 목록 Modal 안에 중첩 렌더할 요소(상세 Modal). iOS에서 형제 Modal은 목록이 떠 있는 동안
   *  표시되지 않는다(실기·시뮬레이터로 확인) — 자식으로 넣어야 그 위에 뜬다. */
  children?: ReactNode;
}

export function ChallengeListScreen({ visible, challenges, joinedIds, onJoin, onOpen, onClose, children }: Props) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SwipeBack onBack={onClose}>
        <Screen withBottom testID="challenge-list">
          <ScreenHeader title="챌린지" onBack={onClose} backTestID="challenge-list-back" />
          <FlatList
            data={challenges}
            keyExtractor={(c) => c.id}
            contentContainerStyle={styles.content}
            renderItem={({ item }) => (
              <View style={styles.item}>
                <ChallengeCard
                  challenge={item}
                  joined={joinedIds.has(item.id)}
                  onJoin={() => onJoin(item)}
                  onPress={() => onOpen(item)}
                />
              </View>
            )}
            ListEmptyComponent={<Text style={styles.empty}>진행 중인 챌린지가 없어요. 곧 열려요!</Text>}
          />
        </Screen>
      </SwipeBack>
      {children}
    </Modal>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  item: { marginBottom: 14 },
  empty: { padding: 32, textAlign: 'center', fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary },
});
