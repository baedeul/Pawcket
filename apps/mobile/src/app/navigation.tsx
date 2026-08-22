// Presentation: 5탭 구조 v2.0 — 홈·오늘·숏폼·발견·프로필 (PRD v2.0 §6.1, Design v2.0 §5.1)
// 초기 탭은 홈 — SNS 전환의 상징적 결정. 숏폼·발견은 P5·P6에서 실화면으로 교체된다.
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { FC } from 'react';
import { View } from 'react-native';
import type { SvgProps } from 'react-native-svg';

import { GlobalPetSwitcher } from '@/features/pets/components/GlobalPetSwitcher';

import { FeedScreen } from '@/features/feed/screens/FeedScreen';
import { TodayScreen } from '@/features/routines/screens/TodayScreen';
import { ProfileScreen } from '@/features/pets/screens/ProfileScreen';
import { DiscoverScreen } from '@/features/discover/screens/DiscoverScreen';
import { ShortsScreen } from '@/features/shorts/screens/ShortsScreen';
import { IcCalendar, IcHome, IcPerson, IcPlay, SearchIcon } from '@/components/icons';
import { colors, fonts } from '@/theme';

const Tab = createBottomTabNavigator();

// 2026-08-22 리디자인: 아웃라인 아이콘(홈·달력·재생·돋보기·사람), 크림 탭바, 활성 그린
const TAB_ICONS: Record<string, FC<SvgProps>> = {
  홈: IcHome,
  오늘: IcCalendar,
  숏폼: IcPlay,
  발견: SearchIcon,
  프로필: IcPerson,
};

/** E2E 선택자 (.maestro/flows) — 라우트 표시명이 바뀌어도 흐름이 깨지지 않도록 코드로 고정한다 */
const TAB_TEST_IDS: Record<string, string> = {
  홈: 'tab-home',
  오늘: 'tab-today',
  숏폼: 'tab-shorts',
  발견: 'tab-discover',
  프로필: 'tab-profile',
};

interface Props {
  /** 온보딩 Ready 분기 — "첫 미션 하러 가기"는 오늘, 기본은 홈 (Design v2.0 §5.3) */
  initialTab?: '홈' | '오늘';
}

export function MainTabs({ initialTab = '홈' }: Props) {
  return (
    <View style={{ flex: 1 }}>
      <GlobalPetSwitcher />
      <Tab.Navigator
      initialRouteName={initialTab}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarButtonTestID: TAB_TEST_IDS[route.name],
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.tabBorder,
          borderTopWidth: 1,
          height: 84,
          paddingTop: 8,
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.tabInactive,
        tabBarLabelStyle: { fontSize: 11, fontFamily: fonts.medium, marginTop: 2 },
        tabBarIcon: ({ color, focused }) => {
          const Icon = TAB_ICONS[route.name] ?? IcHome;
          return (
            <View
              style={{
                width: 44,
                height: 30,
                borderRadius: 15,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: focused ? colors.tabActiveBg : 'transparent',
              }}
            >
              <Icon width={22} height={22} color={color} />
            </View>
          );
        },
      })}
    >
      <Tab.Screen name="홈" component={FeedScreen} />
      <Tab.Screen name="오늘" component={TodayScreen} />
      <Tab.Screen name="숏폼" component={ShortsScreen} />
      <Tab.Screen name="발견" component={DiscoverScreen} />
        <Tab.Screen name="프로필" component={ProfileScreen} />
      </Tab.Navigator>
    </View>
  );
}
