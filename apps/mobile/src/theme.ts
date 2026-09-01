// Design tokens — 2026-09-02 Pawcket 리브랜딩 (P 발바닥 로고 팔레트)
//
// 메인 #FF7A45 웜 오렌지 · 배경 #FFF4EC 크림 · 포인트 #3E2A20 딥 브라운.
// 토큰 이름은 그대로 유지한다(호출부 호환 — surfaceGreen·coral 등 이름은 역사적 잔재고
// 값만 새 팔레트다): primary* = 웜 오렌지(브랜드 그린 자리), coral* = 딥 브라운(포인트 자리).
// 디자인 변경 시 이 파일만 수정한다.

export const colors = {
  // 라이트 서피스
  bg: '#FFF4EC', // 크림 배경
  card: '#ffffff',
  cardSoft: '#FFF9F4', // 크림 톤 카드(시트·헤더 카드)
  cardBorder: '#F3E3D7',
  cardDone: '#FFE8DC', // 완료 미션 카드(오렌지 틴트)
  cardDoneBorder: '#F5D5C2',
  surfaceGreen: '#FFE8DC',
  checkIdle: '#F6EADF',

  // 텍스트 — 딥 브라운 계열 (포인트 컬러가 본문의 기본 축)
  textPrimary: '#3E2A20',
  textSecondary: '#8A7A6E',
  textDisabled: '#B5A99D',

  // 브랜드 메인 — 웜 오렌지
  primary: '#FF7A45',
  primaryDeep: '#E8602C',
  primarySoft: '#FFE3D4',
  progressTrack: '#F3E4D8',

  // 포인트 — 딥 브라운 (좋아요·FAB·강조)
  coral: '#3E2A20',
  coralDeep: '#2C1D15',
  coralSoft: '#EBDFD7', // 브라운 틴트(칩·아이콘 배경·선택 테두리)
  coralText: '#3E2A20',
  streakBg: '#FFE8CF',
  streakText: '#7A4A21',

  // 다크 서피스 (숏폼 오버레이) — 브라운 블랙
  dark: '#1C120D',
  darkCard: '#2A1C14',
  darkTextSub: '#D8CFC9',
  // 탭바 — 크림 라이트 (라운드 상단, 아웃라인 아이콘, 활성 오렌지)
  tabBar: '#FFF9F4',
  tabActiveBg: '#FFE3D4',
  tabInactive: '#A08F83',
  tabBorder: '#F3E3D7',

  // 다크 위 오버레이
  creamOverlay: 'rgba(255,244,236,0.96)',
  reelSubtext: '#D8CFC9',
  reelMusic: '#F2E8DF',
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
