// Design tokens — Figma "PawCare MVP — First 5 Screens"에서 추출 (2026-08-06)
// 근거 노드: 20:21(릴스, 다크·탭바), 4:5(오늘, 라이트 팔레트)
// 파일에 Figma Variables가 없어 raw hex를 토큰화함. 디자인 변경 시 이 파일만 수정.

export const colors = {
  // 라이트 서피스
  bg: '#faf9f6',
  card: '#ffffff',
  cardBorder: '#e6e3dd',
  cardDone: '#f1f5f2',
  cardDoneBorder: '#dce8e1',
  surfaceGreen: '#e5f0ea',
  checkIdle: '#f3f0ea',

  // 텍스트
  textPrimary: '#1d2521',
  textSecondary: '#6f7871',
  textDisabled: '#9a9f9b',

  // 브랜드 그린
  primary: '#2f6f59',
  primaryDeep: '#235a46',
  progressTrack: '#c7d9d0',

  // 액센트
  coral: '#ef7e69',
  streakBg: '#fff1d2',
  streakText: '#8c641a',

  // 다크 서피스 (릴스·탭바·CTA 카드)
  dark: '#111714',
  darkCard: '#1d2521',
  darkTextSub: '#cfd5d1',
  tabBar: 'rgba(17,23,20,0.97)',
  tabActiveBg: 'rgba(255,255,255,0.13)',
  tabInactive: '#8e9791',
  tabBorder: 'rgba(255,255,255,0.08)',

  // 다크 위 오버레이
  creamOverlay: 'rgba(247,244,238,0.96)',
  reelSubtext: '#d2d8d4',
  reelMusic: '#eee9df',
} as const;

export const radius = {
  card: 17,
  cardLg: 22,
  pill: 20,
  check: 15,
  tab: 18,
} as const;

// Noto Sans KR — @expo-google-fonts/noto-sans-kr 번들, App.tsx에서 useFonts로 로드.
// Android는 fontWeight 스타일 대신 weight별 fontFamily를 써야 하므로 반드시 이 토큰을 사용한다.
export const fonts = {
  regular: 'NotoSansKR_400Regular',
  medium: 'NotoSansKR_500Medium',
  bold: 'NotoSansKR_700Bold',
} as const;
