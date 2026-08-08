# lobit-landing PDCA 완료 보고서

> **결과: Match Rate 96.1%** ✅ (초회 60.3% → Act-1 95.0% → Act-2 96.1%)
>
> **Feature**: lobit-landing (LoBit 앱 다운로드 랜딩 페이지)
> **기간**: 2026-08-07 ~ 2026-08-08
> **사이클**: Plan → Design → Do → Check → Act ×2 → Check → Report
> **Baseline**: Figma `RMwjucJ1ldvC6rRKnr4iW6` node `99:3` + `docs/lobit-PRD-v1.1.md`

---

## 1. 산출물

### 1.1 웹 (`lobit_landing_web/`, 3,032 LOC)

| 파일 | 규모 | 내용 |
|---|---:|---|
| `index.html` | 650행 | 랜딩 11섹션 (Nav·Hero·Visual Principle·Trust·Product Intro·Feature 01~05·Carousel·Reviews·Final CTA·Footer) |
| `support.html` | 267행 | 고객지원 / FAQ 8문항 / 문의 폼 3탭 |
| `legal.html` | 536행 | 이용약관 / 개인정보 처리방침 / 위치기반서비스 3탭 |
| `styles.css` | 1,137행 | 웜 에디토리얼 토큰 + 앱 화면 5종 UI + 반응형 3단 |
| `app.js` | 442행 | anime.js v4 모션 9종 + 캐러셀 + 드로어 + 탭 |
| `assets/` | 10 JPEG (1.3MB) | 실사진 (몽이·치즈) |

### 1.2 Figma (5개 페이지)

`34:2` Desktop · `56:2` Mobile · `56:3` Motion Direction(모션 9종 스펙+스니펫) · `56:4` Components(7종) · `56:5` Design Tokens. 변수 컬렉션 `LoBit Landing`(색 14·radius·space) + 텍스트 스타일 10종.

### 1.3 문서

`01-plan/features/lobit-landing.plan.md` · `02-design/features/lobit-landing.design.md` · `03-analysis/lobit-landing.analysis.md` · 본 보고서

---

## 2. 핵심 구현 결정

**앱 화면을 이미지가 아닌 실물 UI로** — 랜딩에 노출되는 5개 앱 화면(Feed·Today·Reels·Care·Profile)을 PNG export가 아니라 HTML/CSS로 구현했다. `.phone{--pw}` > `.screen{container-type:inline-size}` > `cqw` 단위 구조라 어떤 크기에서도 선명하고, 랜딩과 앱 UI가 같은 토큰을 공유한다. 캐러셀은 섹션의 화면을 JS로 복제(`data-clone`)해 마크업 단일 소스를 유지한다.

**모션은 transform·opacity만** — 9종 전부 GPU 가속 속성만 사용. `.anim` CSS 게이트로 JS/CDN 실패 시에도 완성 화면이 보이고, `prefers-reduced-motion`·화면 밖(IO)·탭 비활성(`pauseOnDocumentHidden`)에서 정지한다.

**한글 타이포 대응** — 헤드라인 스플릿을 어절(`.word`) > 글자(`.char`) 2단으로 래핑해 `word-break: keep-all`이 무력화되는 문제를 해결했다.

---

## 3. PDCA 사이클 요약

| 단계 | 결과 |
|---|---|
| **Plan** | 목표(스토어 전환 최대화)·범위·성공 기준·리스크 4건 정의 |
| **Design** | Figma 소스맵·토큰·13섹션 스펙·모션 9종·PRD 체크리스트·Placeholder 레지스트리 |
| **Do** | 신규 디자인(99:3) 전면 재구현 → 모바일 화면 퀄리티 개선(P0~P2) → 서브페이지 2종 + 드로어 |
| **Check ①** | **60.3%** — High 4 / Medium 16 / Low 10 / 문서갱신 6 |
| **Act-1** | H·M 코드 수정 6건 + D-1~D-6 문서 갱신 → **95.0%** |
| **Act-2** | R·G 잔여 13건(모션 상수·계측·문서 정합) → **96.1%** |

### 3.1 가장 중요한 발견 — PRD 위반 (H-1)

Figma 원본 카피를 그대로 옮기는 과정에서 `index.html`에 *"구독과 캠페인에서 적립된 기부금은…"* 이 들어가, **사용자 결제가 기부 재원인 것처럼** 읽히는 PRD §20.2 위반이 발생했다. 같은 사이트의 `legal.html`·`support.html`은 "회사가 자사 매출에서 집행"으로 정반대 서술이라 자기모순 상태였다.

**조치**: 기준 문구로 통일하고 **Figma 원본(`101:546`, `101:523`)까지 동시 교정**해 디자인-구현 양쪽의 재발 소지를 제거했다. 설계 §8에 기준 문구를 정본으로 명시.

> 이용자의 결제액이 곧 기부금이 되는 구조가 아닙니다. 기부금은 회사가 자사 매출에서 집행하며, 앱에는 이용자의 활동과 연결된 기부액이 표시됩니다.

### 3.2 초회 점수가 낮았던 이유

60.3%의 대부분은 코드 결함이 아니라 **설계 문서가 구 Figma(34:2, 그린 팔레트) 기준으로 남아 있던 것**이었다. 사용자 지시에 따라 혼합안을 적용 — 실측·반응형 검수를 통과한 의도적 결정만 문서에 반영하고(D-1~D-6), 구현 오류는 코드를 고쳤다(H·M·R·G).

---

## 4. 품질 검증

| 항목 | 결과 |
|---|:--:|
| PRD 준수 5항목 | ✅ 5/5 (금지 표현 0건, 기부 문장 4개 전수 부정문 확인) |
| 콘솔 에러 (3페이지) | ✅ 0건 |
| 이미지 404 | ✅ 0건 (자산 10종 200 OK) |
| 모바일 375px 가로 스크롤 | ✅ 없음 (`scrollWidth === innerWidth`) |
| 모션 9종 | ✅ 전부 구현, 설계 상수 일치 |
| reduced-motion | ✅ 무한 모션·패럴랙스 제거, 완성 상태 노출 |
| 계측 앵커 | ✅ 9종 (`store_badge_click`×4 · `section_view`×11 · `carousel_interact` drag/arrow/dot) |
| Lighthouse | ⏸ 미검증 (배포 환경 실측 필요) |

---

## 5. 남은 작업

| # | 항목 | 시점 |
|---|---|---|
| 1 | 스토어 실링크 4곳 교체 (현재 `#`·내부 앵커) | 앱 출시 시 |
| 2 | Placeholder 실데이터 — Metrics 7일·20초, 리뷰 3건·4.9★, Impact 수치 | 출시 후 |
| 3 | 계측 SDK 연동 (data-attribute는 삽입 완료) | 배포 시 |
| 4 | Lighthouse 실측 (Perf ≥90 / A11y ≥95) | 배포 시 |
| 5 | 법적 문서 3종 법무 검토 (현재 DRAFT) | 출시 전 |
| 6 | griddyicons 라이선스 구매 시 AlignTextJustifyAll SVG 교체 (3파일) | 선택 |

---

## 6. 재사용 가능한 학습

1. **디자인 원본이 정책과 충돌할 수 있다** — Figma 카피를 그대로 옮기면 PRD 위반이 코드로 유입된다. 카피 이관 시 준수 체크리스트를 먼저 돌릴 것.
2. **설계 문서는 디자인 교체 시 함께 갱신** — 34:2 → 99:3 전환 후 문서를 방치해 갭 분석 점수가 35%p 왜곡됐다.
3. **한글 `keep-all` + 글자 단위 스플릿은 충돌** — 어절 래핑 중간층이 필수.
4. **`figma.createAutoLayout()`은 흰색 fill 기본값** — 구조용 프레임은 `fills = []` 필수.
5. **`childNodes`는 라이브 컬렉션** — 노드 이동 시 스냅샷 순회할 것.

---

**PDCA 상태**: `phase: check` / `matchRate: 96.1` / `iterationCount: 2` → **완료**
