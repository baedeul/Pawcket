# lobit-landing Gap Analysis Report

> **최종 Match Rate: 96.1%** ✅ (초회 60.3% → Act-1 95.0% → Act-2 96.1%)
>
> **Analysis Date**: 2026-08-08
> **Analyzer**: bkit:gap-detector (3회 실행) + 메인 세션 grep·런타임 재검증
> **Design**: `docs/02-design/features/lobit-landing.design.md` (D-1~D-6 / G-1~G-6 반영판)
> **Plan**: `docs/01-plan/features/lobit-landing.plan.md`
> **Implementation**: `lobit_landing_web/{index,support,legal}.html`, `styles.css`, `app.js`, `assets/`

---

## 1. Match Rate 추이

| # | 검증 항목 | 가중치 | 초회 | Act-1 | **Act-2** |
|---|---|:---:|:---:|:---:|:---:|
| 1 | §4 섹션 스펙 | 25% | 63.1% | 97.7% | **96%** |
| 2 | §3 디자인 토큰 | 15% | 4.8% | 96.0% | **100%** |
| 3 | §5 모션 시스템 9종 | 25% | 75.0% | 95.6% | **98%** |
| 4 | §8 PRD 준수 | 15% | 67.0% | 100% | **98%** |
| 5 | §9 Placeholder | 10% | 81.3% | 80.0% | **82%** |
| 6 | §10 구현 순서·계측 | 10% | 68.0% | 93.0% | **97%** |
| | **합계** | **100%** | **60.3%** | **95.0%** | **96.1%** |

**판정**: 96.1% ≥ 90% → **[Check] 통과, Act 반복 종료**

초회 점수가 낮았던 주원인은 코드 결함이 아니라 **설계 문서가 구 Figma(34:2) 기준으로 남아 있던 것**이었다. 혼합안(코드 수정 + 문서 갱신)으로 양쪽을 정렬해 해소했다.

---

## 2. Act-1 — High/Medium 해소 (6건)

| ID | 조치 | 검증 |
|---|---|:--:|
| **H-1** | index.html 기부 문구를 기준 문구로 교체. **PRD §20.2 위반**(“구독과 캠페인에서 적립된 기부금”)이 legal/support와 자기모순 상태였음. Figma 원본 `101:546`도 동시 교정 | grep 위반 0건 ✅ |
| **H-2** | `기부 적립` → `내 활동으로 연결된 기부액` (랜딩 스탯 + 앱 화면 목업 + Figma `101:523`) | 3곳 일치 ✅ |
| **H-3** | MASCOT IDLE 구현 — `[data-mascot]`(Final CTA 강아지·고양이 사진 카드), scale [1,1.03] / rotate ±2° / 4500·5000ms / 위상차 900ms. IO pause + `pauseOnDocumentHidden` | 런타임 transform 확인 ✅ |
| **H-4** | Product Intro 섹션 신설 — LoBit 정의 + **활동↔회사 기부 연결 설명** + 플로우 3(기록·추억·기여). 빈 섹션 아님 | 렌더 확인 ✅ |
| **M-5** | HERO FLOAT translateY ±11, rotate ±1°(CSS 정적각 기준) | 설계값 일치 ✅ |
| **M-6** | REEL BEAT y[6,0] · 180ms · stagger 190 | 설계값 일치 ✅ |

**D-1~D-6 문서 갱신** (구현이 최신인 항목만, 실측·반응형 검수 통과분에 한함): §3 토큰·타이포 / §4 배경 3종 체계·서브페이지·통합결정 / §5 마스코트 대상·rotate 기준점·Nav 예외 / §6 자산 / §10 브레이크포인트 1080·880·560. 미사용 자산 6개(`phone-*.png` 5 + `feed-couch.jpg`) 삭제.

---

## 3. Act-2 — Low 해소 (13건)

| ID | 조치 |
|---|---|
| R-1~R-4 | 모션 상수를 설계값에 정렬 — REVEAL y28, COUNT-UP 1800ms, MAP PULSE .6→1.4 / .8→0, BUTTON outQuad `cubic-bezier(.25,.46,.45,.94)` + `.car-btn:hover` 1.05→**1.03** |
| R-5 | **§7 계측 data-attribute 삽입** — `store_badge_click`×4(platform·section) / `secondary_cta_click` / `section_view`×11 / `carousel_interact` / `review_scroll` |
| R-9~R-13 | 문서 정합 — §1.2 폰트·앱화면 자산, §4 헤더 표기, §4 모바일 2.25rem 구간, §6 섀도 알파 `.1` 통일(§3와 모순 해소), §10-2 클래스 예시 |
| G-5 | `carousel_interact {method}` 파라미터 — drag 1 / arrow 2 / dot 5 분기 부여 |
| G-1~G-4, G-6 | 문서 정합 — §9 미구현 placeholder 제거, 드로어 11링크, §2 PNG export 모순, §8 기준 문구 적용 범위, §5 캐러셀 scale 처리 주체(CSS transition) |

---

## 4. 잔여 갭 (2건 — 배포 전 처리)

| # | 심각도 | 내용 | 조치 시점 |
|---|:---:|---|---|
| 1 | 🟡 | **스토어 실링크 미연결** — 히어로 배지 `#download`(내부 앵커), Final CTA `#`. 배지 클릭률이 Plan §1.1 최우선 KPI | 앱 출시 시 4곳 교체 |
| 2 | 🔵 | **Placeholder 실데이터 교체** — Metrics 7일·20초(실측 필요, 500m·100%는 정책값 확정), 리뷰 3건·4.9★(가상), Impact ₩12,600·18회·3마리 | 출시 후 |

**계측 SDK 연동**은 설계 §7이 Out of Scope로 명시(data-attribute만 심음) — 갭 아님.

---

## 5. 검증 로그

**PRD 준수 (§8) — 5/5 ✅**
- "누적 기부금"·"구독하면 기부"·"구독과 캠페인에서 적립"·"기부 적립" **전 파일 0건**
- 기부 관련 4개 문장 전수 검토 → **전부 부정문**(“…되는 구조가 아닙니다” / “…모금되는 방식이 아니며”)으로 PRD §20.2 프레임 준수
- "만 14세 이상" 3페이지 전부 · 위치 "약 300~500m/약 500m" + 정확한 핀 미노출(blur 존) · 진단성·광고 표현 0건

**런타임 (3페이지)**
- 콘솔 에러 **0건**, 이미지 404 **0건**(자산 10종 200 OK)
- 모바일 375px: 페이지 가로 스크롤 없음(`scrollWidth === innerWidth`), 초과 요소는 `.carousel{overflow:hidden}` 내부 트랙뿐
- 계측 앵커: badge 4 / secondary 1 / section_view 11 / carousel(drag1·arrow2·dot5) / review 1

**미검증 (정적 분석 불가)**
- Lighthouse Performance ≥90 / Accessibility ≥95 (Plan §3) — 배포 환경에서 실측 필요

---

## 6. 디자인 훅 예외 (확정)

`layout-transition` 규칙을 `lobit_landing_web/styles.css`에 한해 해제 — 사유: *"Active carousel pagination dot intentionally morphs from a 7px circle to a 22px pill"*. `.impeccable/config.json`에 등록. `ignoreRules`/`ignoreFiles`는 비어 있어 **다른 모든 규칙은 계속 작동**.

---

## 7. 다음 단계

96.1% ≥ 90% → **`/pdca report lobit-landing`** 진행.
