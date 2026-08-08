# lobit-landing Planning Document

> **Summary**: LoBit iOS/Android 앱 다운로드 랜딩 페이지 — 핵심 가치를 짧은 시간에 이해시키고 스토어 전환을 최대화하는 마케팅 웹. Figma 디자인(Desktop/Mobile/Motion/Tokens) 완성본을 기준으로 anime.js 기반 Motion-first 웹으로 구현한다.
>
> **Project**: lobit (landing web)
> **Version**: 0.1.0
> **Author**: baedeul
> **Date**: 2026-08-08
> **Status**: Draft

---

## 1. Overview

### 1.1 Purpose

LoBit의 다섯 가지 핵심 경험(오늘의 돌봄 · AI 릴스 · Feed · Community Care · Impact)을 소개하고 App Store / Google Play 다운로드 전환을 극대화하는 랜딩 페이지를 만든다.

- 최우선 KPI: 스토어 배지 클릭률 (히어로 + Final CTA)
- 보조 KPI: 스크롤 도달률(섹션별), 체류 시간
- 브랜드 목표: "AI SaaS 템플릿 느낌"을 배제한 글로벌 소비자 앱 수준의 편집적(editorial)·프리미엄 무드

### 1.2 Background

- 앱 본체는 게이트 1 구현 진행 중(`lobit` PDCA, Match 78.5%). 랜딩은 출시 마케팅 선행 자산으로 별도 사이클로 분리한다.
- 디자인은 Figma에서 확정 완료(2026-08-07): Desktop 1440 / Mobile 390 / Motion Direction / Components / Design Tokens 5개 페이지. 폰 목업은 V3 실제 앱 화면 컴포넌트를 사용.
- 1차 프로토타입(`lobit_landing_web/`, anime.js v4)이 존재하나 **구 팔레트(theme.ts) 기준**이라 확정 디자인으로 재구현이 필요하다.

### 1.3 Related Documents

- **기준 디자인**: Figma `RMwjucJ1ldvC6rRKnr4iW6` — 페이지 34:2(Desktop), 56:2(Mobile), 56:3(Motion), 56:4(Components), 56:5(Tokens)
- **기준 PRD**: [docs/lobit-PRD-v1.1.md](../../lobit-PRD-v1.1.md) — 특히 §20.2(기부 표현 규정), §5.3(연령), §12(위치 보호), §19.4(광고 없음)
- 설계 문서: [lobit-landing.design.md](../../02-design/features/lobit-landing.design.md)

---

## 2. Scope

### 2.1 In Scope

- [ ] 13개 섹션 랜딩 페이지 (Nav → Hero → Metrics → Intro → Feature 01~05 → Carousel → Reviews → Final CTA → Footer)
- [ ] anime.js v4 기반 모션 시스템 (Figma Motion Direction 보드 9개 스펙 구현)
- [ ] 반응형: Desktop 1440 기준 + Mobile 390 전용 재설계 (단순 축소 금지)
- [ ] `prefers-reduced-motion` 대응 (무한 모션·패럴랙스 제거, fade 중심)
- [ ] 실제 앱 화면 목업 (Figma Screen 컴포넌트 export 자산 사용)
- [ ] PRD 표현 규정 준수 카피 (기부·연령·위치 문구)
- [ ] SEO 기본 (메타, OG 태그, 시맨틱 마크업)

### 2.2 Out of Scope

- 다국어(영어) 버전 — 확장 시 별도 사이클
- CMS·A/B 테스트 인프라, 뉴스레터 폼, 블로그
- 실계측 연동(GA/PostHog)은 배포 시점에 추가 (이벤트 태소노미만 설계에 정의)
- 스토어 실링크 (앱 미출시 — placeholder `#` 유지)

## 3. Success Criteria

- [ ] Figma Desktop/Mobile 디자인과 시각 일치 (섹션 구조·토큰·타이포 100%)
- [ ] 모션 9종이 Motion Direction 스펙(수치 포함)대로 동작
- [ ] Lighthouse: Performance ≥ 90, Accessibility ≥ 95 (모바일 기준)
- [ ] 콘솔 에러 0, reduced-motion에서 콘텐츠 완전 노출
- [ ] PRD 금지 표현("누적 기부금" 등) 0건

## 4. Risks & Open Questions

| # | 항목 | 대응 |
|---|---|---|
| R-1 | 지표·리뷰가 전부 placeholder (7일/20초/500m/100%, 4.9★, ₩12,600 등) | 출시 전 실데이터로 교체하는 목록을 설계 §9에 레지스트리로 관리 |
| R-2 | 앱 화면 목업이 Figma 스냅샷 — 앱 UI 변경 시 불일치 | Screen 컴포넌트(56:134~56:507) export 재실행 절차 문서화 |
| R-3 | 스토어 배지 공식 아트워크 미사용 (커스텀 배지) | 스토어 심사·브랜드 가이드 검토 후 공식 배지로 교체 여부 결정 |
| R-4 | 도메인·호스팅 미정 | Vercel 정적 배포 가정, OQ로 유지 |
