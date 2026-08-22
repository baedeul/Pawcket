// Design tokens — 2026-08-22 전면 리디자인 (Downloads/"전체 탭 및 화면 전환 탭 재디자인 요청" 15장)
//
// 크림 배경 · 딥그린(primary) · 코랄(accent) · 민트 서피스 · 라운드 24 카드 · 부드러운 그림자.
// 이전 Figma "PawCare MVP" 토큰 이름은 유지했다(호출부 호환) — 값만 시안 팔레트로 바뀌었다.
// 디자인 변경 시 이 파일만 수정한다.

export const colors = {
  // 라이트 서피스
  bg: '#f8f2e7', // 크림 배경
  card: '#ffffff',
  cardSoft: '#fdf9f2', // 크림 톤 카드(시트·헤더 카드)
  cardBorder: '#eadfcf',
  cardDone: '#e3ede4', // 완료 미션 카드(민트)
  cardDoneBorder: '#cfe0d2',
  surfaceGreen: '#e3ede4',
  checkIdle: '#f1ebe0',

  // 텍스트
  textPrimary: '#22302a',
  textSecondary: '#7b776d',
  textDisabled: '#a7a399',

  // 브랜드 그린
  primary: '#2f6f59',
  primaryDeep: '#245a47',
  primarySoft: '#d9e8de',
  progressTrack: '#e6e0d4',

  // 코랄 액센트
  coral: '#ef7e69',
  coralDeep: '#d9654f',
  coralSoft: '#fbe1d9', // 코랄 틴트(칩·아이콘 배경·선택 테두리)
  coralText: '#c9553f',
  streakBg: '#fff1d2',
  streakText: '#8c641a',

  // 다크 서피스 (숏폼 오버레이)
  dark: '#111714',
  darkCard: '#1d2521',
  darkTextSub: '#cfd5d1',
  // 탭바 — 크림 라이트 (시안: 라운드 상단, 아웃라인 아이콘, 활성 그린)
  tabBar: '#fbf7ef',
  tabActiveBg: '#e3ede4',
  tabInactive: '#8c8a82',
  tabBorder: '#eadfcf',

  // 다크 위 오버레이
  creamOverlay: 'rgba(247,244,238,0.96)',
  reelSubtext: '#d2d8d4',
  reelMusic: '#eee9df',
} as const;

export const radius = {
  card: 20,
  cardLg: 24,
  pill: 999,
  check: 15,
  tab: 18,
} as const;

/** 카드 그림자 — 크림 위에서 살짝 떠 보이는 정도. elevation은 Android용. */
export const shadow = {
  card: {
    shadowColor: '#5b4630',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  float: {
    shadowColor: '#5b4630',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
} as const;

// Noto Sans KR — @expo-google-fonts/noto-sans-kr 번들, App.tsx에서 useFonts로 로드.
// Android는 fontWeight 스타일 대신 weight별 fontFamily를 써야 하므로 반드시 이 토큰을 사용한다.
export const fonts = {
  regular: 'NotoSansKR_400Regular',
  medium: 'NotoSansKR_500Medium',
  bold: 'NotoSansKR_700Bold',
} as const;
