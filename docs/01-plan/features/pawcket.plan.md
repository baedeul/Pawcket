# Pawcket Planning Document

> **Summary**: 반려동물 일상 관리·AI 릴스·지역 길동물 공동 돌봄을 하나의 반복 사용 구조로 연결하는 모바일 앱 — 본 Plan은 게이트 1(1차 공개 출시)을 구현 범위로 한다
>
> **Project**: Pawcket
> **Version**: 0.1.0 (pre-release)
> **Author**: baedeul
> **Date**: 2026-08-06
> **Status**: Draft

---

## 1. Overview

### 1.1 Purpose

반려동물 보호자가 매일의 돌봄(식사·물·산책·투약 등)을 놓치지 않고 가족과 공유하며, 그 기록이 AI 릴스(추억)와 지역 동물복지 기여(기부·돌봄)로 이어지는 앱을 만든다.

**본 Plan의 구현 범위는 PRD 27장 게이트 1**이다: 계정·온보딩(연령 게이트 포함), 반려동물 등록·수명주기, 일일 루틴(가족 동시성·오프라인 지원), 포인트, 가족 공유(1인 무료), 단순 피드(팔로잉+큐레이션), 신고·차단, 계정 삭제. 릴스(게이트 2)·지역 돌봄(게이트 3)·수익화(게이트 4)는 각각 별도 PDCA 사이클로 진행한다.

### 1.2 Background

- 기존 서비스는 관리 기록과 사진·영상이 분리되어 있고, 가족 간 중복 급여·투약 누락이 발생하며, 매일 사용할 동기가 없다 (PRD 2장).
- 시장 포지셔닝: "인스타 대체 피드"가 아니라 **"반려동물 릴스를 가장 쉽게 만드는 도구 + 가족 돌봄 공유"**로 시작한다 (PRD 4장).
- 게이트 1은 이후 모든 게이트의 기반(계정·데이터 모델·계측·안전 파이프라인)을 만든다.

### 1.3 Related Documents

- **기준 PRD**: [docs/pawcket-PRD-v1.1.md](../../pawcket-PRD-v1.1.md) — 본 Plan의 모든 섹션 번호 참조는 이 문서 기준
- 검토 이력: PRD v1.0 → 8관점 검토(48건) → v1.1 반영 → 3중 검증(17건 수정)
- 미해결 항목: PRD 32장 Open Questions (OQ-1~11)

---

## 2. Scope

### 2.1 In Scope (게이트 1 = PRD Phase 1~2)

- [ ] 간편 로그인 (Apple / 카카오 / Google / 이메일) + 기존 계정 연결 안내
- [ ] 연령 게이트 (만 14세 미만 차단, 14~18세 돌봄 기능 플래그) — PRD 5.3, 8.2
- [ ] 동의 체계 (개인정보/위치정보/사진 AI 분석 분리 동의) — PRD 8.3
- [ ] 반려동물 프로필 (마리 수 무제한) + 수명주기 상태(active/memorial/transferred) — PRD 9.1, 19.1
- [ ] 일일 루틴 (개인화, 완료율, 연속 수행일) + **멱등키·유니크 제약·오프라인 큐·충돌 규칙** — PRD 7.2
- [ ] 포인트 적립 (루틴 기준, 이중 적립 방지) — PRD 13장
- [ ] 가족·펫시터 공유 1인 무료 + Realtime 상태 반영 — PRD 7.2.1, 19.1
- [ ] 단순 피드 (팔로잉+큐레이션, 좋아요·댓글·저장·공유) — PRD 7.1
- [ ] 신고(3티어)·차단·숨기기 + 모더레이션 가이드라인 — PRD 17장
- [ ] **EXIF/GPS 서버측 강제 제거 파이프라인** (미디어 업로드 개방 전 필수) — PRD 12.2
- [ ] 앱 내 계정 삭제 (+Apple 토큰 revoke, 공동 기록 익명화) — PRD 22.3, 24.3
- [ ] PostHog 이벤트 태소노미 + 지표 사전 (출시일부터 계측) — PRD 25.1
- [ ] 알림 (FCM/APNs — 루틴, 수명주기 상태별 중단 규칙) — PRD 23.5
- [ ] i18n 기반 (문자열 외부화) — PRD 26장
- [ ] 시드 콘텐츠 운영 준비 (공식 계정, 출시 시점 최소 콘텐츠 목표) — PRD 28.3

### 2.2 Out of Scope (별도 PDCA 사이클)

- 릴스 생성·템플릿·렌더링 Worker·음원 (게이트 2 — `pawcket-reels`로 분리 예정)
- 길동물 등록·돌봄팀·흐린 지도·위치 접근 통제 (게이트 3 — `pawcket-care`로 분리 예정)
- Plus 구독·크레딧·기부 적립 (게이트 4 — `pawcket-monetization`으로 분리 예정)
- 광고 SDK, 추천 알고리즘 피드, 공개 DM, 자동 트렌드 분석 (PRD 27.5 전 게이트 공통 제외)

---

## 3. Requirements

### 3.1 Functional Requirements

| ID | Requirement | Priority | Status | PRD 참조 |
|----|-------------|----------|--------|----------|
| FR-01 | 소셜/이메일 간편 로그인 및 계정 연결 | High | Pending | 8.1 |
| FR-02 | 생년월일 연령 게이트 — 만 14세 미만 가입 차단 | High | Pending | 5.3, 8.2 |
| FR-03 | 분리형 동의 체계 (개인정보/위치/사진 AI 분석/마케팅) | High | Pending | 8.3 |
| FR-04 | 반려동물 프로필 CRUD, 마리 수 무제한, 종·나이·체중 기반 루틴 개인화 | High | Pending | 7.2, 19.1 |
| FR-05 | 수명주기 상태 전환 — memorial 전환 시 모든 자동 트리거 즉시 중단, 30일 무제안 | High | Pending | 9.1 |
| FR-06 | 일일 루틴 체크 — (pet_id, routine_id, 시간 슬롯) 유니크 + 클라이언트 멱등키 | High | Pending | 7.2.1 |
| FR-07 | 오프라인 루틴 기록 — 로컬 큐, 재동기화 시 중복 적립 방지 | High | Pending | 7.2.1 |
| FR-08 | 가족 공유 — 1인 무료 초대, 동시 체크 시 "먼저 도착 유지 + 안내" | High | Pending | 7.2.1, 19.1 |
| FR-09 | 포인트 적립·이력 (point_transactions 원장) | Medium | Pending | 13장 |
| FR-10 | 피드 — 게시물 CRUD, 팔로잉+시간순/큐레이션, 좋아요·댓글·저장·공유 | High | Pending | 7.1 |
| FR-11 | 신고 3티어(T1 1시간/T2 24시간/T3 72시간)·차단·숨기기 + 운영자 대시보드 연동 | High | Pending | 17.1 |
| FR-12 | 미디어 업로드 시 서버측 EXIF/GPS 메타데이터 강제 제거 | High | Pending | 12.2 |
| FR-13 | 앱 내 계정 삭제 — 개인 데이터 삭제, Apple 토큰 revoke, 공동 기록 익명화 | High | Pending | 22.3, 24.3 |
| FR-14 | 푸시 알림 — 루틴 리마인더, 수명주기 상태별 자동 중단 | Medium | Pending | 23.5 |
| FR-15 | 예방접종·미용·투약 일정 관리 | Medium | Pending | 7.2 |
| FR-16 | 이벤트 계측 — PostHog 태소노미, 핵심 행동 이벤트 전수 기록 | High | Pending | 25.1 |

### 3.2 Non-Functional Requirements

| Category | Criteria | Measurement Method | PRD 참조 |
|----------|----------|--------------------| ---------|
| Performance | 피드 첫 로드 p95 ≤ 1.5s, API p95 ≤ 500ms | PostHog/Sentry 성능 트레이스 | 26장 |
| Availability | 월 가동률 99.5%, crash-free sessions 99.5% | Sentry, 스토어 vitals | 26장 |
| Security | RLS 전면 적용, EXIF 제거 파이프라인 QA 통과 | Supabase advisor + 수동 QA | 12장, 26장 |
| Privacy | 분리 동의 구현, 계정 삭제 E2E 동작 | 시나리오 QA, 스토어 심사 | 24.3 |
| Accessibility | 스크린리더 레이블, 터치 타깃 최소 크기 | 수동 점검 체크리스트 | 26장 |
| i18n | 전체 문자열 외부화 (하드코딩 0건) | lint 규칙/grep 검사 | 26장 |
| Offline | 루틴 기록 오프라인 동작 + 재동기화 무결성 | 시나리오 QA | 7.2.1 |

---

## 4. Success Criteria

### 4.1 Definition of Done (게이트 1 출시 판정 — PRD 27.1)

- [ ] 2.1 In Scope 기능 전체 구현
- [ ] crash-free sessions 99.5% 이상 (베타 기간 측정)
- [ ] 계정 삭제 기능 스토어 심사 통과
- [ ] EXIF 제거 파이프라인 QA 통과
- [ ] 이벤트 태소노미 가동 (핵심 행동 이벤트 수집 확인)
- [ ] 법무 완료: 24.3(개인정보·스토어), 24.4(기부 문구), 24.7(상표) — OQ-1, OQ-3
- [ ] 운영 인력·모더레이션 가이드라인 확정 (PRD 17.7)
- [ ] 수명주기 상태 머신 QA 시나리오 통과 (PRD 29.5)

### 4.2 Quality Criteria

- [ ] 핵심 로직(루틴 멱등성·포인트 적립·상태 머신) 단위 테스트 통과
- [ ] Lint 에러 0건, TypeScript strict 통과
- [ ] EAS Build 성공 (iOS·Android)
- [ ] 출시 후 8~12주 코호트 목표(생존선): 등록률 55%, D7 15%, D30 6% — PRD 25.2

---

## 5. Risks and Mitigation

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| 상표(Pawcket) 충돌·스토어 명칭 불가 | High | Medium | 개발 착수 전 KIPRIS·USPTO 검색·출원 (OQ-1, PRD 24.7) |
| 계정 삭제·연령 게이트 미비로 심사 반려 | High | Medium | FR-02·FR-13을 1차 출시 필수로 고정, 사전 심사 체크리스트 (PRD 24.3) |
| 루틴 동시성 결함 → 핵심 가치(중복 방지) 훼손 | High | Medium | 스키마 단계에서 유니크 제약·멱등키 확정, 동시성 시나리오 테스트 (PRD 7.2.1) |
| 피드 콜드스타트 → 초기 이탈 | Medium | High | 큐레이션+시간순 피드, 시드 콘텐츠 운영, 릴스 도구 중심 포지셔닝 (PRD 4.2, 28.3) |
| 사망 반려동물 알림 발송 → 정서적 사고 | High | Low | 상태 머신 QA 필수 시나리오화 (PRD 9.1, 29.5) |
| 잔존율 목표 미달 | Medium | Medium | 3단계 목표(생존선/기대/도전), 첫 4주 실측 보정 절차 (PRD 25.2, OQ-7) |
| Supabase 한도(Realtime 동시접속) 초과 | Medium | Low | Realtime 범위 한정(루틴 공유·긴급만), 폴링/캐시 우선 (PRD 23.4, OQ-8) |

---

## 6. Architecture Considerations

### 6.1 Project Level Selection

| Level | Characteristics | Recommended For | Selected |
|-------|-----------------|-----------------|:--------:|
| Starter | Simple structure | Static sites | ☐ |
| **Dynamic** | Feature-based modules, BaaS integration | Fullstack apps, SaaS MVP | ☑ |
| Enterprise | Strict layer separation, DI, microservices | High-traffic systems | ☐ |

### 6.2 Key Architectural Decisions (PRD 23장 확정)

| Decision | Options | Selected | Rationale |
|----------|---------|----------|-----------|
| App Framework | React Native+Expo / Flutter / Native | **React Native + Expo (EAS custom dev client)** | 온디바이스 ML 모듈 필요, PRD 23.1 |
| Language | TypeScript | **TypeScript (strict)** | PRD 확정 |
| Backend | Supabase / Custom / bkend.ai | **Supabase** (Auth·Postgres·PostGIS·Storage·Edge Functions·Realtime) | PRD 23.4 확정 — BaaS 중 지리 질의(PostGIS)·RLS 요구 충족 |
| State Management | Zustand / Redux / Jotai | Zustand + React Query 제안 (Design에서 확정) | 서버 상태 중심 앱 |
| Offline Queue | 자체 로컬 큐 / WatermelonDB | Design에서 확정 | FR-07 요구 |
| Realtime 범위 | 전면 / 한정 | **한정** (가족 루틴 공유·긴급 알림만, 피드는 폴링) | PRD 23.4 |
| Analytics | PostHog + Sentry | **PostHog + Sentry** | PRD 23.5 확정 |
| Push | FCM + APNs | **FCM + APNs** | PRD 23.5 확정 |
| Admin | Next.js 관리자 웹 | **Next.js** (신고·검증 대시보드) | PRD 23.5 확정 |

### 6.3 Clean Architecture Approach

```
Selected Level: Dynamic

apps/
  mobile/            # Expo RN 앱
    src/features/    # auth, pets, routines, feed, points, settings
    src/components/
    src/services/    # supabase client, offline queue, push
    src/lib/
    src/types/
  admin/             # Next.js 운영자 대시보드
supabase/
  migrations/        # 스키마 (RLS 포함)
  functions/         # Edge Functions (EXIF 제거 트리거 등)
docs/                # PDCA 문서
```

---

## 7. Convention Prerequisites

### 7.1 Existing Project Conventions

- [ ] `CLAUDE.md` 코딩 컨벤션 — **없음 (생성 필요)**
- [ ] `docs/01-plan/conventions.md` — 없음
- [ ] ESLint / Prettier / tsconfig — **없음 (프로젝트 스캐폴딩 시 생성)**

### 7.2 Conventions to Define/Verify

| Category | Current State | To Define | Priority |
|----------|---------------|-----------|:--------:|
| Naming | missing | 테이블 snake_case(PRD 22.1 준수), 컴포넌트 PascalCase, 파일 kebab-case | High |
| Folder structure | missing | 6.3 구조 확정 | High |
| Import order | missing | ESLint import/order 규칙 | Medium |
| Environment variables | missing | 7.3 목록 | High |
| Error handling | missing | 서비스 계층 Result 패턴 + Sentry 연동 규칙 | Medium |
| Event naming | missing | PostHog 이벤트 태소노미 (PRD 25.1 — Phase 1 산출물) | High |

### 7.3 Environment Variables Needed

| Variable | Purpose | Scope | To Be Created |
|----------|---------|-------|:-------------:|
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase 엔드포인트 | Client | ☐ |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Supabase publishable key | Client | ☐ |
| `SUPABASE_SERVICE_ROLE_KEY` | 서버(Edge Function) 전용 | Server | ☐ |
| `EXPO_PUBLIC_POSTHOG_KEY` | 계측 | Client | ☐ |
| `EXPO_PUBLIC_SENTRY_DSN` | 에러 추적 (클라이언트 노출 허용값) | Client | ☐ |
| `KAKAO_APP_KEY` | 카카오 로그인 | Client | ☐ |

### 7.4 Pipeline Integration

| Phase | Status | Document Location | Command |
|-------|:------:|-------------------|---------|
| Phase 1 (Schema) | ☐ | `docs/01-plan/schema.md` — PRD 22.1 도메인 기반 작성 예정 | `/pipeline-next` |
| Phase 2 (Convention) | ☐ | `docs/01-plan/conventions.md` | `/pipeline-next` |

---

## 8. Next Steps

1. [ ] **Open Question 선행 해소**: OQ-1(상표 검색), OQ-3(법률 자문 착수) — 개발과 병행 가능하나 착수는 즉시
2. [ ] Design 문서 작성: `/pdca design Pawcket` — 스키마(22.1 + 유니크·멱등키), 상태 머신(9장), 동의·연령 게이트 플로우, 이벤트 태소노미를 우선 설계
3. [ ] 프로젝트 스캐폴딩 (Expo + Supabase + 컨벤션)
4. [ ] 구현 시작: `/pdca do Pawcket`

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-08-06 | Initial draft — PRD v1.1 게이트 1 범위 기준 | baedeul |
