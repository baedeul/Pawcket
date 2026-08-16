# Pawcket Planning Document

> **Summary**: 동물이 주인공이 되는 소셜 네트워크(Animal Social Network) — 펫이 계정의 사회적 주체가 되고, 미션·챌린지·XP가 관계 형성으로 이어지는 앱. 본 Plan은 게이트 1′(Animal SNS V1 공개 출시)을 구현 범위로 한다
>
> **Project**: Pawcket
> **Version**: 0.1.0 (pre-release)
> **Author**: baedeul
> **Date**: 2026-08-13
> **Status**: Active (v2.0 — Animal SNS 전환)

---

## 1. Overview

### 1.1 Purpose

반려동물이 자신의 프로필·타임라인·친구·레벨을 가지는 SNS를 만든다. 보호자는 매일의 돌봄(미션)을 기록해 그 동물의 이야기를 쌓고, 챌린지를 통해 다른 동물들과 관계를 만든다. 혼자 시작해도 재미있고(Solo Utility), 쓰다 보니 친구가 생기는 구조가 설계 원칙이다.

**본 Plan의 구현 범위는 PRD v2.0 27장 게이트 1′**이다: V1 핵심 7요소 — Pet Profile(Identity) / 사진·숏폼(Content) / For You Feed(Discovery) / pet↔pet 팔로우·좋아요·댓글(Social) / 챌린지(Cold Start) / XP·레벨·배지·스트릭(Retention) / 공유 카드·초대(Acquisition). AI 릴스 생성(게이트 2)·지역 돌봄(게이트 3)·수익화(게이트 4)는 별도 PDCA 사이클로 진행한다.

**전환의 성격**: 게이트 1(v0.1 Plan) 구현물은 폐기하지 않는다. 루틴 엔진·오프라인 큐·가족 공유·포인트·신고·계정 삭제·EXIF 파이프라인은 전부 재사용하며, 소셜 그래프의 주체만 사람→펫으로 전환하고 그 위에 신규 기능(FR-17~28)을 얹는다.

### 1.2 Background

- 기존 펫 SNS(Instagram·TikTok 펫 계정)는 사람 계정의 파생이라 동물의 정체성이 구조화되지 않고, 콘텐츠 소비가 좋아요에서 끝난다 (PRD v2.0 §2.2).
- 일반 SNS 콜드스타트(팔로워 0 → 이탈)를 Solo Utility(미션·스트릭)·For You 기본·챌린지 연결 구조로 푼다 (PRD v2.0 §30).
- 게이트 1 구현(Match Rate 85.1%, analysis v0.9)이 이 전환의 기반이다 — 실사용자 0명인 지금이 파괴적 스키마 전환의 적기다.

### 1.3 Related Documents

- **기준 PRD**: [docs/pawcket-PRD-v2.0.md](../../pawcket-PRD-v2.0.md) — 본 Plan의 모든 섹션 번호 참조는 이 문서 기준 (구버전: [v1.1](../../pawcket-PRD-v1.1.md))
- 설계: [docs/02-design/features/pawcket.design.md](../../02-design/features/pawcket.design.md) (v2.0 개정)
- 이전 사이클 기록: [docs/archive/pawcket.analysis-v0.9-gate1-final.md](../../archive/pawcket.analysis-v0.9-gate1-final.md) — 게이트 1 구조의 최종 Gap 분석
- 미해결 항목: PRD v2.0 32장 Open Questions (OQ-1~11)

---

## 2. Scope

### 2.1 In Scope (게이트 1′ = PRD v2.0 §27.1, 전환 Phase P0~P7 = §28)

**기존 자산 승계 (재검증 대상)**
- [x] 간편 로그인 (Apple 실기기 검증 / 카카오·Google 코드 완료·키 배선 대기 / 이메일 OTP)
- [x] 연령 게이트 (만 14세 미만 차단) — §5.3, §8.2
- [x] 동의 체계 (분리 동의 4종 + 동의 관리 화면) — §8.3
- [x] 수명주기 상태 (active/memorial/transferred + 상태 머신 트리거) — §9.1
- [x] 미션(구 루틴) 엔진 — 멱등키·슬롯 유니크·오프라인 큐·가족 동시성 — §7.2.1
- [x] 포인트 원장 (user 귀속, 이중 적립 방지) — §13.4
- [x] 가족 공유 1인 무료 (초대 코드·수락·owner 승계 불변식)
- [x] 신고 3티어·차단 (ReportSheet 10종 사유·T1 자동 숨김) — §17.1
- [x] EXIF/GPS 서버측 강제 제거 (이미지) — §12.2
- [x] 앱 내 계정 삭제 (+Apple 토큰 revoke, 공동 기록 익명화) — §22.3
- [x] PostHog 태소노미 19종 발행 (키 배선 대기)

**전환·신규 (본 사이클의 구현 대상)**
- [ ] 펫 프로필 승격 — handle·아바타·소개·품종·공개 프로필 (FR-17)
- [ ] 활성 펫 컨텍스트 — 다두 가정 펫 전환, 행동 주체 표시 (FR-18)
- [ ] pet↔pet 팔로우·친구(맞팔) + 소셜 행동 주체 전환 (FR-19)
- [ ] For You 휴리스틱 피드 + 홈 탭 (FR-20)
- [ ] XP·레벨·배지 (pet 귀속 원장) (FR-21)
- [ ] 스트릭 (서버 계산 단일 소스) (FR-22)
- [ ] 챌린지 — 운영 시드·참가·인증·보상 (FR-23)
- [ ] 숏폼 — 사용자 업로드 ≤60초, 영상 메타 검증 파이프라인 (FR-24)
- [ ] 공유 카드 — 딥링크+OG, universal link (FR-25)
- [ ] 발견 탭 — 펫·챌린지 검색, 추천 펫 (FR-26)
- [ ] 공식 계정·시드 콘텐츠 (FR-27)
- [ ] 친구 초대 게임화 + Founding Pets (FR-28)
- [ ] 5탭 재편 (홈·오늘·숏폼·발견·프로필, 초기 탭 홈) — §6.1
- [ ] 신고 대상 pet 확장 — §17.1
- [ ] 알림 (FCM/APNs 실발송 — 게이트 1 잔여 차단 항목과 합류) — §23.5

### 2.2 Out of Scope

**별도 PDCA 사이클 (게이트 2~4)**
- AI 릴스 생성·템플릿·렌더링 Worker·음원 (게이트 2 — `pawcket-reels`)
- 길동물 등록·돌봄팀·흐린 지도·Nearby — **별도 사이클로 착수됨**: [pawcket-care.plan.md](pawcket-care.plan.md) (2026-08-16, PRD v2.1 §7.4 재정의)
- Plus 구독·크레딧·기부 적립·브랜드 챌린지 유가 전환 (게이트 4 — `pawcket-monetization`)

**이연 (게이트 1′ 제외, 제외 아님 — PRD §27.5)**
- 미션(루틴) 편집·개인화 설정 UI — 종별 기본 시드로 시작
- 그룹 기능, 상세 랭킹 (§13.6), 공개 DM
- For You impression 기반 '본 글 제외'
- 운영자 대시보드 웹(`apps/admin`) — 초기 운영은 SQL·Supabase Studio로 대응, 신고량 실측 후 착수

**전 게이트 공통 제외**: 광고 SDK, 자동 트렌드 분석, 시각 재식별 자동 병합 등 (PRD §27.5)

---

## 3. Requirements

### 3.1 Functional Requirements

Status는 analysis v0.9 실측 기준. **재포장** = 엔진 유지, 주체·표기·UI 전환.

**기존 FR-01~16 (게이트 1 승계)**

| ID | Requirement | Priority | Status | 처리 | PRD v2.0 |
|----|-------------|----------|--------|------|----------|
| FR-01 | 소셜/이메일 간편 로그인 | High | Partial — Apple 완결, Kakao·Google 키 배선·실기기 검증 잔여 | 유지 | 8.1 |
| FR-02 | 연령 게이트 (만 14세 미만 차단) | High | Done | 유지 | 5.3, 8.2 |
| FR-03 | 분리형 동의 체계 | High | Done | 유지 | 8.3 |
| FR-04 | 반려동물 프로필 CRUD (마리 수 무제한) | High | Done (v1 범위) | **재포장** → SNS 공개 프로필(FR-17)의 기반 | 7.5 |
| FR-05 | 수명주기 상태 전환 + 자동 트리거 중단 | High | Done | 유지 + memorial 소셜 자산 보존 규칙 추가(9.1) | 9.1 |
| FR-06 | 일일 루틴 체크 (슬롯 유니크+멱등키) | High | Done | **재포장** → 미션 체크. 엔진 무수정 | 7.2 |
| FR-07 | 오프라인 루틴 기록 (로컬 큐+재동기화) | High | Done (E2E 검증) | 유지 — 무수정 | 7.2.1 |
| FR-08 | 가족 공유 1인 무료 + 동시 체크 규칙 | High | Done | **재포장** → 펫 계정 공동 운영 | 7.2.1 |
| FR-09 | 포인트 적립·이력 (user 원장) | Medium | Done | 유지 + XP와 병존(13.4~13.5) | 13.4 |
| FR-10 | 피드 — 게시물 CRUD·좋아요·댓글·저장·공유 | High | Partial — 페이지네이션 UI 미연결 | **재포장** → 주체 pet 전환 + For You(FR-20)와 통합 | 7.1 |
| FR-11 | 신고 3티어·차단·숨기기 | High | Partial — 운영자 대시보드 이연 | **재포장** → 신고 대상 pet 추가 | 17.1 |
| FR-12 | 미디어 서버측 EXIF/GPS 강제 제거 | High | Done (CI 게이트) | 유지 + 영상 검증(FR-24)으로 확장 | 12.2 |
| FR-13 | 앱 내 계정 삭제 + Apple revoke | High | Done — revoke 실기기 완주 검증 잔여 | 유지 + 펫 소셜 자산 처리 규칙(22.3) | 22.3, 24.3 |
| FR-14 | 푸시 알림 (미션 리마인더) | Medium | Partial — FCM 실발송·cron 미구현 | 유지 (외부 계정 차단 항목) | 23.5 |
| FR-15 | 예방접종·미용·투약 일정 | Medium | Partial — 읽기만, 등록·편집 UI 없음 | 유지 — 오늘 탭 표시, 편집 UI는 후순위 | 7.2 |
| FR-16 | 이벤트 계측 (PostHog 태소노미) | High | Partial — 19/20 발행, 키 미배선 | 유지 + 관계 형성 퍼널 이벤트 추가(25.1) | 25.1 |

**신규 FR-17~28 (v2.0 전환)**

| ID | Requirement | Priority | Status | PRD v2.0 |
|----|-------------|----------|--------|----------|
| FR-17 | 펫 공개 프로필 — handle(고유)·아바타·소개·품종·팔로워 수·공개 조회 경로 | High | Pending | 7.5 |
| FR-18 | 활성 펫 컨텍스트 — 다두 전환 UI, 행동 시점 주체 표시, 기기 저장 | High | Pending | 7.6 |
| FR-19 | pet↔pet 팔로우·친구(맞팔) — actor_user_id 감사 병기, 좋아요·댓글 주체 전환, 좋아요 계정당 1회 | High | Pending | 7.5, 22.1 |
| FR-20 | For You 휴리스틱 피드 — 최신성+참여도+종 매칭+공식 부스트, 팔로잉 토글, 빈 화면 금지 | High | Pending | 7.1, 23.4 |
| FR-21 | XP·레벨·배지 — pet 귀속 원장(이중 적립 방지), 레벨 곡선, 배지 획득 조건 | High | Pending | 13.1~13.2 |
| FR-22 | 스트릭 — 하루 1개 이상 미션 완료 시 유지, 펫 단위, 서버 계산 | High | Pending | 13.3 |
| FR-23 | 챌린지 — 운영 시드, 펫 참가(멱등), 챌린지 태그 게시물 인증, XP·배지 보상 | High | Pending | 7.1 |
| FR-24 | 숏폼 — 사용자 업로드 ≤60초, 클라 재인코딩+서버 위치 메타 검증, 세로 스와이프 탐색 | High | Pending | 7.3, 12.2 |
| FR-25 | 공유 카드 — 게시물·프로필 딥링크+OG 미리보기, universal link | Medium | Pending | 25.5 |
| FR-26 | 발견 탭 — 펫 검색(handle·이름·종), 챌린지 목록, 추천 펫 | Medium | Pending | 7.4 |
| FR-27 | 공식 계정·시드 콘텐츠 — is_official 펫, featured 부스트, 주간 발행 계획 | High | Pending | 7.1, 27.1 |
| FR-28 | 친구 초대 게임화 — 초대 링크 가입 시 두 펫 자동 연결, 친구 N마리 배지, Founding Pets | Low | Pending | 25.5, 30 |

### 3.2 Non-Functional Requirements

| Category | Criteria | Measurement Method | PRD v2.0 |
|----------|----------|--------------------|----------|
| Performance | 피드 첫 로드 p95 ≤ 1.5s (For You 포함), API p95 ≤ 500ms | PostHog/Sentry 성능 트레이스 | 26장 |
| Availability | 월 가동률 99.5%, crash-free sessions 99.5% | Sentry, 스토어 vitals | 26장 |
| Security | RLS 전면 적용(공개 프로필 뷰 포함), 이미지 EXIF 제거 + 영상 메타 검증 QA | Supabase advisor + pgTAP + 수동 QA | 12장 |
| Privacy | 분리 동의, 계정 삭제 E2E, 펫 프로필 공개 범위(돌봄 필드 비공개) | 시나리오 QA, 스토어 심사 | 24.3, 7.5 |
| Cost | 숏폼 720p·≤60초·용량 상한·업로드 rate limit | EF 검증 + Storage 지표 | 21장 |
| Accessibility | 스크린리더 레이블, 터치 타깃 최소 크기 | 수동 점검 체크리스트 | 26장 |
| i18n | 한국어 단일 (이연 확정) | — | 26장 |
| Offline | 미션 기록 오프라인 동작 + 재동기화 무결성 (기존 E2E 흐름 06 유지) | Maestro E2E | 7.2.1 |

---

## 4. Success Criteria

### 4.1 Definition of Done (게이트 1′ 출시 판정 — PRD v2.0 §27.1)

- [ ] 2.1 In Scope 기능 전체 구현 (승계 자산 재검증 포함)
- [ ] crash-free sessions 99.5% 이상 (베타 기간 측정 — Sentry 키 배선 선행)
- [ ] 계정 삭제 기능 스토어 심사 통과
- [ ] EXIF 제거(이미지) + 영상 위치 메타 검증 QA 통과
- [ ] 이벤트 태소노미 가동 — **관계 형성 퍼널(Pet 등록→첫 게시물→첫 반응→첫 팔로우→첫 챌린지→7일 재방문) 수집 확인**
- [ ] 법무 완료: 24.3(개인정보·스토어), 24.4(기부 문구), 24.7(상표) — OQ-1, OQ-3
- [ ] 운영 인력·모더레이션 가이드라인 확정 (17.7) — **UGC 영상 포함**
- [ ] 수명주기 상태 머신 QA 통과 — **memorial 소셜 자산 보존(29.4) 포함**
- [ ] **공식 시드 콘텐츠 최소량 + 주간 발행 계획 확정 (27.1)**
- [ ] **UGC 영상 신고·T1 자동 숨김 동작 QA 통과 (25.4)**

### 4.2 Quality Criteria

- [ ] 핵심 로직(미션 멱등성·XP 원장·팔로우·챌린지 참가·상태 머신) 단위 테스트 + pgTAP 통과
- [ ] Lint 에러 0건, TypeScript strict 통과, 서비스 계층 Result 규약(§6.2 throw 금지) 준수
- [ ] EAS Build 성공 (iOS·Android)
- [ ] Maestro E2E 전 흐름 통과 (기존 01~06 갱신 + 신규 팔로우·숏폼 흐름)
- [ ] 출시 후 8~12주 코호트 목표(생존선): 등록률 55%, **7일 내 관계 형성률 20%**, D7 15%, D30 6% — PRD 25.2

---

## 5. Risks and Mitigation

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| **SNS 콜드스타트 — 관계 형성 실패** | High | High | Solo Utility 우선, For You 기본(빈 화면 금지), 공식 시드 콘텐츠 출시 조건화, 챌린지 연결 구조, 지역·커뮤니티 밀도 GTM, Founding Pets (PRD §30 — 9개 대응 전체) |
| 스키마 전환 중 기존 테스트·앱 파손 | High | Medium | pgTAP를 스키마와 같은 커밋으로 개정, production 적용은 P7까지 보류(preview만), Maestro 구 flow는 P2까지 CI 스킵 |
| 다두 가정 어뷰징·오조작 | Medium | Medium | 좋아요 보호자 계정당 1회 유니크, 차단은 보호자 단위, 행동 시점 주체 표시 (PRD §30) |
| UGC 영상 스토어 심사 반려 | High | Medium | 신고·차단·T1 자동 숨김의 영상 적용 QA + 심사 노트 명시 (27.1) |
| 숏폼 전송(egress) 비용 폭주 | Medium | Medium | 720p·≤60초·용량 상한·rate limit, 시청량 실측 후 CDN 결정 앞당김 (21장, OQ-8) |
| 상표(Pawcket) 충돌·스토어 명칭 불가 | High | Medium | KIPRIS·USPTO 검색·출원 (OQ-1, 24.7) |
| 계정 삭제·연령 게이트 미비 심사 반려 | High | Low | 기존 구현 완료 — 재심사 체크리스트만 유지 (24.3) |
| 사망 반려동물 알림 발송 → 정서적 사고 | High | Low | 상태 머신 QA 필수 시나리오 + memorial 소셜 규칙 추가 검증 (9.1, 29.4) |
| For You 초기 품질(사실상 최신순) | Medium | High | 공식 계정 콘텐츠 최소량을 출시 판정 조건에 포함, 휴리스틱 가중치는 운영 튜닝 가능하게 설계 |
| 잔존·관계 형성 목표 미달 | Medium | Medium | 3단계 목표 + 첫 4주 실측 보정 절차 (25.2, OQ-7) |

---

## 6. Architecture Considerations

### 6.1 Project Level Selection

| Level | Characteristics | Selected |
|-------|-----------------|:--------:|
| **Dynamic** | Feature-based modules, BaaS integration | ☑ |

### 6.2 Key Architectural Decisions

v0.1 확정 사항 유지: React Native + Expo(EAS custom dev client), TypeScript strict, Supabase(Auth·Postgres·Storage·Edge Functions), TanStack Query(서버 상태), PostHog + Sentry, FCM + APNs.

**v2.0 추가 결정**

| Decision | Options | Selected | Rationale |
|----------|---------|----------|-----------|
| 소셜 주체 모델 | pet↔pet / user→pet 하이브리드 | **pet↔pet + actor_user_id 병기** | 제품 컨셉("두 동물이 연결")과 일치. 감사·모더레이션·탈퇴 처리는 사람 축 유지 |
| 활성 펫 상태 | zustand / React Context | **React Context + AsyncStorage persist** | 프로젝트에 zustand 사용처 0 — 기존 관행(Context+TanStack Query) 유지. 서비스는 petId를 명시 인자로 받음(테스트 용이성) |
| 공개 프로필 노출 | pets RLS 개방 / 공개 뷰 | **공개 컬럼 한정 뷰(pet_public_profiles)** | weight_kg·neutered 등 돌봄 필드는 guardian 전용 유지 |
| XP 원장 | point_transactions 확장 / 신설 | **pet_xp_ledger 신설** | 점수 분리 원칙(13.5) — XP는 pet 귀속 성장치, 포인트는 user 귀속 보상 재화 |
| 좋아요 유니크 | 펫당 1회 / 계정당 1회 | **보호자 계정당 1회** (표시는 펫 명의) | 다두 어뷰징 봉쇄 |
| blocks·saves 축 | pet 전환 / user 유지 | **user 유지** | 차단은 다두 우회 방지 + RLS 재사용, 저장은 개인 기능 |
| For You 계산 | 쿼리 타임 / MV 사전 계산 | **쿼리 타임(security invoker RPC)** → 임계 도달 시 MV | 초기 규모에서 충분, RLS 차단 필터 재사용 (23.4) |
| 숏폼 파이프라인 | 서버 재인코딩 / 클라 재인코딩+서버 검증 / 유료 스트리밍 | **클라 재인코딩 + 서버 위치 메타 검증** | 변동비 0. Mux/Stream은 게이트 4 옵션 (12.2, 23.1) |
| 챌린지 제출 | 별도 테이블 / posts FK | **posts.challenge_id FK** | 피드 카드 태그 표시·조인 1회 |
| 스키마 전환 방식 | 베이스라인 리셋 / 증분 | **증분 마이그레이션(0013+), 파괴 허용** | 원격 2프로젝트 동기화 유지, 실사용자 0 |

### 6.3 Clean Architecture Approach

```
Selected Level: Dynamic

apps/
  mobile/
    src/app/           # App.tsx, navigation (5탭: 홈·오늘·숏폼·발견·프로필)
    src/features/      # auth, pets(+active-pet-context), routines(미션), feed,
                       # follow, challenges, shorts, discover, points, xp, settings
    src/components/
    src/services/      # session, analytics, push, error-reporter
    src/domain/        # 순수 도메인 (report-tiers, routine-slots, result, xp-levels)
    src/lib/           # supabase client, offline queue, auth storage
supabase/
  migrations/          # 0001~0012(게이트 1) + 0013~0020(v2.0 전환)
  functions/           # media-ingest, account-delete, apple-token-exchange,
                       # push-dispatch + video-ingest, og-card (신규)
  tests/               # pgTAP
pawcket_landing_web/   # 랜딩 + universal link(AASA/assetlinks) + OG 진입점
docs/                  # PDCA 문서
```

레이어 규칙(화면→서비스→supabase, Result 규약, eslint/CI 강제)은 v0.1 그대로 신규 서비스에 적용한다.

---

## 7. Convention Prerequisites

### 7.1 Existing Project Conventions

- [x] `docs/01-plan/conventions.md` — 존재 (네이밍·레이어·import·env·마이그레이션·계측)
- [x] ESLint(서비스 계층 non-null 단언 금지 포함) / tsconfig strict / vitest / pgTAP / Maestro — 가동 중

### 7.2 Conventions to Define/Verify (v2.0 추가분)

| Category | To Define | Priority |
|----------|-----------|:--------:|
| 활성 펫 규칙 | 서비스는 petId 명시 인자, 컨텍스트 직접 참조 금지 | High |
| 신규 에러 코드 | `HANDLE_TAKEN`, `CHALLENGE_CLOSED`, `VIDEO_REJECTED` — result.ts SERVER_CODES 통합 | High |
| 이벤트 태소노미 v2 | 관계 형성 퍼널 + 챌린지·팔로우·숏폼 이벤트 (Design §10) | High |
| handle 규칙 | `^[a-z0-9_.]+$` 3~30자, pets 독립 네임스페이스 | High |

### 7.3 Environment Variables Needed

기존 목록(v0.1 §7.3 + 소셜 로그인 3종) 유지. v2.0 신규 서버 시크릿 없음 — video-ingest·og-card EF는 기존 `SUPABASE_SERVICE_ROLE_KEY` 사용.

---

## 8. Next Steps

1. [x] PRD v2.0 확정 — [pawcket-PRD-v2.0.md](../../pawcket-PRD-v2.0.md)
2. [ ] Design v2.0 개정: 스키마(0013~0020 DDL)·RPC v2·5탭 화면 매핑·테스트 계획 — `/pdca design pawcket`
3. [ ] 기존 analysis v0.9 아카이브 → 새 baseline 준비
4. [ ] P1 스키마 대전환 착수 (preview 환경 한정)
5. [ ] 병행 트랙: OQ-1(상표)·OQ-3(법률 자문) 착수, Kakao·Google 콘솔 키 배선(기존 차단 항목), PostHog·Sentry 키 발급

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 2.0 | 2026-08-13 | **Animal SNS 전환** — 기준 PRD를 v2.0으로 교체. FR-01~16 재분류(유지 9·재포장 7·이연 0) + Status 실측 갱신(analysis v0.9 기준), 신규 FR-17~28(펫 프로필·활성 펫·pet↔pet 팔로우·For You·XP·스트릭·챌린지·숏폼·공유·발견·공식 계정·초대). 아키텍처 결정 10건 추가(소셜 주체·XP 원장 분리·좋아요 유니크·숏폼 파이프라인 등). DoD를 게이트 1′ 기준으로 재작성 | baedeul + Claude (메인 세션) |
| 0.1 | 2026-08-06 | Initial draft — PRD v1.1 게이트 1 범위 기준 | baedeul |
