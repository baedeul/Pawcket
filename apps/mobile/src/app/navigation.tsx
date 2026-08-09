// Presentation: 5탭 구조 (PRD 6.1, Figma 20:21 다크 탭바 + 아이콘 자산)
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { FC } from 'react';
import type { SvgProps } from 'react-native-svg';

import { FeedScreen } from '@/features/feed/screens/FeedScreen';
import { TodayScreen } from '@/features/routines/screens/TodayScreen';
import { ProfileScreen } from '@/features/pets/screens/ProfileScreen';
import { PlaceholderScreen } from '@/components/PlaceholderScreen';
import {
  TabCareIcon,
  TabFeedIcon,
  TabProfileIcon,
  TabReelsIcon,
  TabTodayIcon,
} from '@/components/icons';
import { colors, fonts } from '@/theme';

const Tab = createBottomTabNavigator();

const ReelsPlaceholder = () => (
  <PlaceholderScreen title="릴스" message="AI 릴스는 준비 중이에요. 오픈되면 알려드릴게요!" />
);
const CarePlaceholder = () => (
  <PlaceholderScreen title="돌봄" message="지역 돌봄은 파일럿 지역부터 순차 오픈됩니다." />
);

const TAB_ICONS: Record<string, FC<SvgProps>> = {
  피드: TabFeedIcon,
  오늘: TabTodayIcon,
  릴스: TabReelsIcon,
  돌봄: TabCareIcon,
  프로필: TabProfileIcon,
};

/** E2E 선택자 (.maestro/flows) — 라우트 표시명이 바뀌어도 흐름이 깨지지 않도록 코드로 고정한다 */
const TAB_TEST_IDS: Record<string, string> = {
  피드: 'tab-feed',
  오늘: 'tab-today',
  릴스: 'tab-reels',
  돌봄: 'tab-care',
  프로필: 'tab-profile',
};

export function MainTabs() {
  return (
    <Tab.Navigator
      initialRouteName="오늘"
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarButtonTestID: TAB_TEST_IDS[route.name],
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.tabBorder,
          height: 80,
          paddingTop: 6,
        },
        tabBarActiveTintColor: '#ffffff',
        tabBarInactiveTintColor: colors.tabInactive,
        tabBarLabelStyle: { fontSize: 10, fontFamily: fonts.medium },
        tabBarIcon: ({ color }) => {
          const Icon = TAB_ICONS[route.name] ?? TabFeedIcon;
          return <Icon width={20} height={20} color={color} />;
        },
      })}
    >
      <Tab.Screen name="피드" component={FeedScreen} />
      <Tab.Screen name="오늘" component={TodayScreen} />
      <Tab.Screen name="릴스" component={ReelsPlaceholder} />
      <Tab.Screen name="돌봄" component={CarePlaceholder} />
      <Tab.Screen name="프로필" component={ProfileScreen} />
    </Tab.Navigator>
  );
}
