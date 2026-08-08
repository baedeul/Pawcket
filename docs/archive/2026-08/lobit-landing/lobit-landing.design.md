# lobit-landing Design Document

> **Summary**: LoBit 다운로드 랜딩의 구현 설계 — Figma 확정 디자인(1440/390)을 정적 웹 + anime.js v4 모션 시스템으로 옮기는 섹션·토큰·모션·반응형 스펙
>
> **Project**: lobit (landing web)
> **Version**: 0.1.0
> **Author**: baedeul
> **Date**: 2026-08-08
> **Status**: Draft
> **Planning Doc**: [lobit-landing.plan.md](../../01-plan/features/lobit-landing.plan.md)
> **Design Source**: Figma `RMwjucJ1ldvC6rRKnr4iW6`

---

## 1. Overview

### 1.1 Design Goals

1. **Figma = 단일 진실**: 색·타이포·간격·모션 수치는 전부 Figma 변수/Motion 보드에서 온다. 코드에 임의 값 도입 금지.
2. **Motion-first, 성능 우선**: 애니메이션은 `transform`·`opacity`만 사용. 레이아웃 속성(width/padding) 트랜지션 금지(단, 진행률·도트 인디케이터는 의미상 예외).
3. **콘텐츠 우선 견고성**: JS/CDN 실패·reduced-motion에서도 페이지는 완성 상태로 보인다 (초기 숨김은 `.anim` 클래스 게이트로만).
4. **PRD 준수 카피**: 기부는 "회사가 자사 매출에서 집행" 프레임(§20.2), "누적 기부금"류 금지. 만 14세 이상(§5.3), 위치는 "약 500m 범위" 표현(§12).
5. **AI 템플릿 무드 배제**: 섹션당 액센트 1색, pill 남발 금지(버튼 radius 10~14), 그라디언트는 Final CTA 1곳.

### 1.2 Tech Stack

- 정적 사이트: `lobit_landing_web/` — `index.html` + `styles.css` + `app.js` (빌드 도구 없음)
- 모션: anime.js v4 (UMD CDN, `window.anime`) — `.claude/skills/animejs` 레퍼런스 준수
- 폰트: **Noto Serif KR** 600/700/900(헤드라인) + **Noto Sans KR** 400/500/700(본문) — Google Fonts
- 앱 화면: PNG export가 아니라 **HTML/CSS 실물 UI**로 구현(§6) — `.phone` > `.screen`(container query) > cqw
- 배포: Vercel 정적 (가정, OQ)

---

## 2. Design Source Map (Figma)

| 산출물 | 페이지/노드 | 비고 |
|---|---|---|
| Desktop 1440 | 페이지 34:2, 래퍼 `60:2` | 13개 섹션 |
| Mobile 390 | 페이지 56:2, 래퍼 `72:2` | 전용 재설계 |
| Motion Direction | 페이지 56:3, 보드 `72:1156` | 모션 9종 스펙+스니펫 |
| Components | 페이지 56:4 — Store Badge `57:90`(4변형), Button `58:73`, TextLink `58:76`, Eyebrow `58:79`, Stat `58:83`, Review `59:6`, Storyboard `59:10` | |
| Design Tokens | 페이지 56:5, 보드 `57:2`, 변수 컬렉션 `VariableCollectionId:56:6` | |
| 앱 화면 컴포넌트 | V3 페이지(20:9) — Feed `56:134`, Today `56:228`, Reels `56:311`, Care `56:404`, Profile `56:507` (422×914) | **V3 참조용** — 랜딩에는 export 없이 HTML/CSS로 재현(§6) |

## 3. Design Tokens → CSS

> **개정 이력 (2026-08-08, D-1/D-2)**: 최초 작성 시 Figma **34:2**(그린 팔레트) 기준이었으나, 확정 디자인이 **99:3 웜 에디토리얼**로 교체되면서 팔레트·타이포가 전면 변경됨. 아래는 `styles.css:6-34` 실값이며 브라우저 실측(computed style) 및 375/880/1080/1280px 반응형 검수를 통과한 값이다.

```css
:root {
  /* color — Figma 99:3 웜 에디토리얼 */
  --bg: #fbfaf7;          --bg-warm: #f4eee8;    --white: #ffffff;
  --ink: #201c18;         --ink-2: #706961;
  --line: #eae4dc;        --line-card: #e7e0d8;  --hairline: rgba(32,28,24,.08);
  --accent: #b8482d;      --accent-soft: #f1e3de; --cta-tint: #f1ded7;
  --dark: #1f1a17;        --dark-card: #2a231f;  --dark-line: #4b3d35;
  /* radius */
  --r-card: 16px; --r-card-lg: 24px; --r-photo: 22px; --r-panel: 26px; --r-btn: 13px;
  /* shadow */
  --shadow-soft: 0 18px 44px -18px rgba(32,28,24,.2);
  --shadow-card: 0 10px 30px -14px rgba(32,28,24,.14);
  --shadow-phone: 0 18px 50px rgba(32,28,24,.1);
}
```

**스페이싱**: 토큰화하지 않고 섹션별 리터럴 px을 쓴다. 에디토리얼 레이아웃은 섹션마다 여백 리듬이 달라 7단계 스케일이 오히려 제약이 되므로 의도적 결정(구 `--s-*` 토큰 7종 폐기).

타이포 램프 — **세리프 헤드라인 + 산세리프 본문** 병용 (`word-break: keep-all` 전 헤드라인 적용):

| 스타일 | Font / Weight / Size / LH | 용도 |
|---|---|---|
| Hero | Noto Serif KR 700 / `clamp(2.4rem,4.4vw,4rem)` / 1.44 | 히어로 (모바일 2.25rem) |
| Section Title | Noto Serif KR 700 / `clamp(1.7rem,3.1vw,2.75rem)` / 1.42 | 섹션·서브페이지 헤드라인 |
| Card Title | Noto Serif KR 700 / 1.05~1.25rem | 대시보드·플로우 카드 제목 |
| Body L / Body | Noto Sans KR 400 / 1.06rem·0.98rem / 1.72~1.85 | 설명 |
| Eyebrow(pill) | Noto Sans KR 700 / 0.72rem / LS +0.08em | `01 · DAILY CARE` 등 |
| Caption | Noto Sans KR 500 / 0.72~0.8rem | 보조 |

## 4. Section Spec (Desktop 기준 — Nav/Footer 포함 13행 + Visual Principle 라인, 서브페이지 2)

> **개정 이력 (2026-08-08, D-3/D-5)**: 배경 팔레트를 5종 → **3종 체계**로 단순화(기본 `--bg` / `.feature--dark` / `.feature--warm`, CTA만 `--cta-tint`). 섹션별로 배경색을 바꾸면 §1.5 "섹션당 액센트 1색" 원칙과 충돌하고 스크롤 시 색이 산만해져 99:3에서 정리된 결정. 서브페이지 2종과 드로어 메뉴를 신설 반영.

| # | 섹션 | 배경 | 핵심 콘텐츠 | 모션(§5 참조) |
|---|---|---|---|---|
| 01 | Nav (fixed) | `--bg` 88% + blur 12px, 하단 1px | 로고(LoBit+테라코타 파 마크) · 링크 4 · `.nav-actions`(다운로드 + AlignTextJustifyAll 32px 메뉴) | 없음(정적 blur — 스크롤 토글은 §5에서 제외) |
| 02 | Hero | `--bg` | eyebrow `CARE · CREATE · CONNECT`, 2행 세리프 헤드라인, 설명, 배지 2, 캡션 / 우측: 실사진 + 폰 2대(Reels 메인 302px·-2°, Today 보조 272px·+3°) + `.hero-note` | HERO FLOAT, 등장 타임라인 |
| — | Visual Principle | `--bg`, 상단 1px | “사진은 콘텐츠, 앱 UI는 제품…” + `LOBIT VISUAL PRINCIPLE` | SCROLL REVEAL |
| 03 | Trust Strip | `--bg`, 상하 1px | 7일·20초·500m·100% (4분할, 세로 구분선) | count-up (뷰포트 진입 1회) |
| 04 | Product Intro | `--bg` | `ONE APP · THREE EXPERIENCES` + 2행 헤드라인 + **기부 구조 설명**(§8 준수 문구) + 플로우 3(기록·추억·기여) | SCROLL REVEAL |
| 05 | Feature 01 Daily Care | `--bg` | 좌: 실사진 + Today 폰(262px) + 캡션 · 우: 헤드라인+혜택 3+노트 | SCROLL REVEAL |
| 06 | Feature 02 AI Reels | `.feature--dark` | 좌: 헤드라인+설명+프로세스 01~03 · 우: 필름스트립 5(HOOK·LOOK·MOVE·PLAY·REST) + Reels 폰(296px) + 플로우 | REEL BEAT |
| 07 | Feature 03 Feed & Memories | `--bg` | 좌: 갤러리(사진 + Feed 폰 268px + 카드) · 우: 헤드라인+인덱스 3 | SCROLL REVEAL |
| 08 | Feature 04 Community Care | `.feature--warm` | 좌: 헤드라인+혜택 3+인용 · 우: 실사진 + Care 폰(258px, 존 서클 내장) | MAP PULSE (핀 노출 금지) |
| 09 | Feature 05 Impact | `--bg` | 좌: Profile 폰(300px, 임팩트 대시보드 내장) · 우: 헤드라인+노트+스탯 3(**내 활동으로 연결된 기부액** 포함) | count-up |
| 10 | Carousel | `.feature--warm` | 실화면 5종 복제, 3단 스케일(1 / .91 / .82), 캡션, 도트 | CAROUSEL |
| 11 | Reviews | `--bg` | 평점 카드(4.9★, 다크) + 리뷰 3(아바타 이니셜, 강아지·고양이·길고양이 돌봄자) | SCROLL REVEAL |
| 12 | Final CTA | `--cta-tint` | 헤드라인+설명+배지 2 / 사진 2장(dog·cat) + `3마리` 칩 | **MASCOT IDLE**, 버튼 hover |
| 13 | Footer | `--ink` | 브랜드+태그라인 / PRODUCT·SUPPORT·LEGAL·PARTNERS / 만 14세 고지 + SNS | 없음 |

**서브페이지 (D-5 신설)**

| 페이지 | 탭 | 비고 |
|---|---|---|
| `support.html` | 고객지원 / 자주 묻는 질문 / 문의하기 | 해시 연동(`#faq`·`#contact`), FAQ 아코디언 8문항, 문의 폼 → mailto |
| `legal.html` | 서비스 이용약관 / 개인정보 처리방침 / 위치기반서비스 이용약관 | 해시 연동, DRAFT 라벨 |
| 드로어 메뉴 | 전 페이지 공통 | 헤더 AlignTextJustifyAll 아이콘 → 슬라이드 패널(PRODUCT 5 · SUPPORT 3 · LEGAL 3 = 11링크 + CTA), ESC·백드롭 닫기 |

**섹션 통합·삭제 결정 (Act-1)**
- **마스코트**: 글리프 마스코트(`•ᴥ•`/`=^.^=`)는 99:3에서 **강아지·고양이 실사진 카드**로 대체됨. MASCOT IDLE 모션은 이 두 카드(`[data-mascot]`)에 적용하며, 별도 마스코트 요소를 추가하지 않는다. 편집 사진 중심의 §1.5 "AI 템플릿 무드 배제" 원칙과 일치.
- **히어로 blob/sparkle/아바타 스택**: 99:3의 실사진 히어로에서 장식 요소가 사진과 경쟁하므로 삭제. `.hero-note`(오늘의 돌봄 4/5)와 Visual Principle 라인이 그 역할을 대체.
- **Feature 07/08 순서**: Feed → Community Care 순으로 반전(eyebrow 번호 포함). "기록 → 추억 → 지역 돌봄"의 서사 흐름이 Product Intro 플로우와 일치하도록 한 의도적 결정.

**Mobile 재설계 규칙 (D-6 개정)**: 브레이크포인트 **1080 / 880 / 560** 3단. 880 이하에서 — 헤드라인 어절 단위 재개행(880~561 구간은 clamp 계산값 ≈2.4rem, **560 이하에서 2.25rem 고정**), 히어로 폰 1대(Reels)만 노출(보조 폰 `display:none`), Trust 2×2, **모든 Feature는 카피(order 1) → 비주얼(order 2) 세로 스택**, Product Intro 플로우 1열, 리뷰 1열, Footer 2열. 560 이하에서 — 캐러셀 슬라이드 290px(한 화면 거의 풀폭 + 가장자리 peek), CTA 배지 풀폭. `.nav-links` 숨김 시 `.nav-actions`가 `margin-left:auto`를 이어받아 메뉴 아이콘이 항상 최우측.
검수 결과(375px): 페이지 가로 스크롤 없음(`scrollWidth === innerWidth`), 초과 요소는 `.carousel{overflow:hidden}` 내부 트랙뿐.

## 5. Motion System (anime.js v4)

Figma Motion Direction 보드(`72:1156`)가 원본. 요약:

| 모션 | 대상 | 수치 |
|---|---|---|
| HERO FLOAT | 폰 2대 | translateY ±10~12, rotate ±1°, 5~6s, inOutSine, loop+alternate, 위상차 1.2s |
| SCROLL REVEAL | `[data-reveal]` | opacity 0→1, y 28→0, 650~750ms, outCubic, stagger 60~100ms, IO 트리거 1회 |
| MASCOT IDLE | `[data-mascot]` = Final CTA 강아지·고양이 사진 카드 | scale 1↔1.03, rotate ±2°, 4~5s loop, 위상차 0.9s |
| REEL BEAT | 필름스트립 프레임(`.reel-strip figure`) | y 6→0 + opacity, 180ms, stagger 190ms |
| CAROUSEL | 트랙 | 수동 pointer drag + `animate(state, {x, 750ms, outExpo})` 스냅(anime.js). **3단 scale(1/.91/.82)·opacity는 CSS transition**(0.5s) — 값은 scale/translateX/opacity 3종만 |
| BUTTON | 배지·버튼 | hover scale 1.02~1.03 (200ms, outQuad), active .98 — 오버슈트/바운스 금지 |
| MAP PULSE | 지도 링 | scale .6→1.4, opacity .8→0, 2.2s loop, 위상차 1.1s |
| COUNT-UP | 지표 | JS 객체 tween 1.8s outExpo, `toLocaleString('ko-KR')` |
| REDUCED MOTION | 전역 | 무한 모션·패럴랙스 제거, reveal은 fade만, 완성 상태 보장 |

구현 규칙 (프로토타입에서 검증된 함정 포함):

- v4 UMD: `const { animate, createTimeline, stagger, onScroll } = anime;` — 로드 실패 시 `document.documentElement.classList.remove('anim')` 후 종료.
- 등장 숨김은 `.anim [data-reveal]{opacity:0}` CSS 게이트로만 (no-JS 안전).
- 헤드라인 스플릿은 **어절(`.word` inline-block nowrap) > 글자(`.char`)** 2단 래핑 — 글자 단위만 쓰면 `keep-all`이 무력화됨.
- `splitLines`는 childNodes **스냅샷** 순회 (라이브 컬렉션 이동 버그).
- 루프 애니메이션은 IntersectionObserver로 화면 밖에서 `pause()`, 탭 비활성 시 `anime.engine.pauseOnDocumentHidden = true`로 전역 정지.
- 트랜스폼 충돌 방지: 같은 노드에 float(translateY)·tilt(rotateX/Y)·패럴랙스(translateY)를 겹치지 않게 축 분리.
- HERO FLOAT의 `rotate`는 CSS 정적 각도(main -2° / sub +3°)를 **기준점으로 삼아 ±1° 진동**시킨다(`[-3,-1]` / `[4,2]`). CSS 값은 no-JS 폴백으로 유지하고 JS가 이어받는다.
- Nav는 정적 blur를 유지한다 — 스크롤 토글 시 fixed 헤더의 배경이 히어로 사진 위에서 깜빡여 §1.5 "절제" 원칙에 어긋남(의도적 제외).

## 6. Assets

- **앱 화면 5종은 이미지가 아니라 HTML/CSS 실물 UI로 구현한다** (2026-08-08 개정 — "모바일 화면 퀄리티 개선 지시문" 반영). `.phone`(--pw 변수로 폭 지정, 얇은 베젤·매트 다크·`--shadow-phone: 0 18px 50px rgba(32,28,24,.1)` 섀도) > `.screen`(container-type: inline-size, aspect 390/790) > cqw 단위 내부 UI. 캐러셀은 섹션의 화면을 JS로 복제(`data-clone`)해 사용 — 마크업 단일 소스.
- 화면 내부 디자인 시스템: bg #FBFAF7 · card #FFF · text #201C18 · secondary #706961 · brand #B8482D(절제) · hairline rgba(32,28,24,.08) · radius 16~20 상당(cqw) · 칩만 pill.
- 사진: `assets/*.jpg` **10종** (image/ 원본에서 리네임·최적화, 총 1.3MB). 화면 내부에도 실사진 사용(릴스 배경, 피드 게시물, 케어 동물 카드).
  `hero-dog` · `daily-bowls` · `feed-cafe` · `care-cat` · `cta-cat` · `reel-1~5`
- **폰 목업 PNG 폐기 (D-4)**: HTML/CSS 실물 UI 전환으로 `phone-*.png` 5종과 `feed-couch.jpg`는 참조 0건이 되어 2026-08-08 삭제함. Figma 재export 절차도 불필요.
- 아이콘: 하트/댓글/북마크/파 — inline SVG `<defs>` 공용 심볼. 헤더 메뉴는 griddyicons **AlignTextJustifyAll**(24 그리드 / 1.5 스트로크 / 렌더 32px) 스펙 재현 — 라이선스 구매 시 해당 `<svg>` 블록만 교체.

## 7. Analytics Event Taxonomy (배포 시 연결)

`store_badge_click {platform, section}` · `secondary_cta_click` · `section_view {section}` · `carousel_interact {method}` · `review_scroll`. 계측 SDK는 Out of Scope, data-attribute만 심어둔다.

## 8. PRD Compliance Checklist

- [x] 기부: "회사가 자사 매출에서 집행" 프레임만, "누적 기부금"·"구독하면 기부됩니다"·"구독과 캠페인에서 적립" 0건 (§20.2) — *Act-1에서 index.html 위반 1건 교정, Figma 101:546 동시 교정*
- [x] Impact 스탯 라벨 = "내 활동으로 연결된 기부액" (랜딩 스탯 + 앱 화면 목업 + Figma 101:523)
- [x] Footer: "만 14세 이상 이용 가능" (§5.3) — 3페이지 전부
- [x] 위치: "약 300~500m / 약 500m 범위" · 정확한 핀 시각화 금지 (§12) — blur 존 서클로 구현
- [x] 건강 진단성 문구 없음 (§18) · 광고 표현 없음 (§19.4)

**기준 문구 (index.html 정본 — 서브페이지는 의미 동등 문장 허용. 변경 시 3파일 + Figma 동시 점검)**
> 이용자의 결제액이 곧 기부금이 되는 구조가 아닙니다. 기부금은 회사가 자사 매출에서 집행하며, 앱에는 이용자의 활동과 연결된 기부액이 표시됩니다.

## 9. Placeholder Registry (출시 전 실데이터 교체)

| 위치 | 값 | 상태 |
|---|---|---|
| Metrics | 7일 / 20초 / 500m / 100% | 500m·100%는 정책값(확정), 7일·20초는 실측 필요 |
| Reviews | 4.9★, 리뷰 3건 | 전부 가상 — 출시 후 실리뷰로 교체. *(보조 지표 "만족도 96%" 등은 근거 없는 수치라 §4-11에서 제외 확정)* |
| Impact | ₩12,600, 18회, 3마리 | 앱 예시 데이터와 동기화. *("상위 6%" 랭킹은 §4-09 스탯 3종 확정으로 제외)* |
| 스토어 링크 | `#` | 출시 시 실링크 |

## 10. Implementation Order

1. 자산 export + 토큰 CSS 교체 (구 프로토타입 → 신 팔레트)
2. Desktop 마크업 13섹션 (Figma 트리와 동일한 클래스 네이밍 — `phone--hero-main` / `phone--hero-sub` / `phone--overlay` 등)
3. 반응형 (1080/880/560 브레이크포인트, Mobile 재설계 규칙)
4. 모션 시스템 (§5 순서: reveal → hero → 루프 → carousel)
5. 검증: 콘솔 0에러 · reduced-motion · Lighthouse · §8 체크리스트 → `/pdca analyze lobit-landing`
