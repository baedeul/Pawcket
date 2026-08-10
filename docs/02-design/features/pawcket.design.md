# Pawcket Design Document

> **Summary**: 게이트 1(계정·루틴·가족 공유·단순 피드) 기술 설계 — Expo RN + Supabase, 멱등성 기반 루틴 동시성, 수명주기 상태 머신, EXIF 제거 파이프라인
>
> **Project**: Pawcket
> **Version**: 0.1.0 (pre-release)
> **Author**: baedeul
> **Date**: 2026-08-06
> **Status**: Draft
> **Planning Doc**: [pawcket.plan.md](../../01-plan/features/pawcket.plan.md)
> **Baseline PRD**: [pawcket-PRD-v1.1.md](../../pawcket-PRD-v1.1.md)

### Pipeline References

| Phase | Document | Status |
|-------|----------|--------|
| Phase 1 | Schema Definition | 본 문서 §3이 게이트 1 스키마를 겸함 (별도 문서 생략) |
| Phase 2 | Coding Conventions | ✅ [conventions.md](../../01-plan/conventions.md) 분리 완료 (ESLint로 강제) |
| Phase 3 | Mockup | N/A (게이트 1은 표준 패턴 UI, 필요 시 화면별 추가) |
| Phase 4 | API Spec | 본 문서 §4가 겸함 |

---

## 1. Overview

### 1.1 Design Goals

1. **동시성 무결성**: 가족 2인이 동시에 같은 루틴을 체크해도 기록·포인트가 정확히 1회만 남는다 (PRD 7.2.1).
2. **오프라인 우선**: 네트워크 없이 루틴 기록이 가능하고, 재동기화가 중복을 만들지 않는다.
3. **수명주기 안전**: memorial 전환 즉시 모든 자동 트리거가 멈춘다 — DB 레벨에서 보장 (PRD 9.1).
4. **프라이버시 내장**: EXIF 제거·계정 삭제·분리 동의를 사후 부착이 아니라 파이프라인에 내장 (PRD 12.2, 24.3).
5. **확장 대비**: 게이트 2(릴스)·3(돌봄)이 이 스키마 위에 증축된다 — pets/미디어/계측 구조는 확장을 전제로 설계.

### 1.2 Design Principles

- RLS(Row Level Security)가 유일한 인가 경계다. 클라이언트 검증은 UX용, 보안은 전부 DB·Edge Function에서.
- 쓰기 충돌은 "막기"보다 "멱등하게 흡수"한다 (unique 제약 + idempotency key + upsert).
- 상태 전이(수명주기·신고 처리)는 명시적 상태 머신으로만 변경한다 — 자유 UPDATE 금지(트리거 가드).
- 계측 이벤트는 기능 코드와 같은 PR에서 함께 작성한다 (나중에 추가 금지 — PRD 15.5 교훈).

---

## 2. Architecture

### 2.1 Component Diagram

```
┌──────────────────────┐        ┌───────────────────────────────┐
│  Expo RN App (iOS/And)│        │           Supabase            │
│  ├ features/*         │ PostgREST│  ├ Auth (Apple/Kakao/Google/ │
│  ├ offline queue      │──RLS──▶│  │        Email)              │
│  ├ PostHog/Sentry SDK │        │  ├ Postgres (+RLS,RPC,trigger)│
│  └ push (FCM/APNs)    │        │  ├ Storage (media buckets)    │
└──────────┬───────────┘        │  ├ Edge Functions             │
           │ upload             │  │   ├ media-ingest (EXIF 제거)│
           ▼                    │  │   ├ account-delete          │
┌──────────────────────┐        │  │   └ push-dispatch           │
│ media-ingest (EF)     │───────▶│  └ Realtime (한정: 루틴 공유) │
└──────────────────────┘        └──────────────┬────────────────┘
                                               │ service role
                                ┌──────────────▼────────────────┐
                                │  Next.js Admin (운영자)        │
                                │  신고 큐·티어 SLA·감사 로그    │
                                └───────────────────────────────┘
```

### 2.2 Data Flow (핵심 3개)

```
[루틴 완료]
탭 → 로컬 큐 enqueue(idempotency_key 생성) → 온라인이면 즉시 flush
 → RPC complete_routine(key, pet, routine, slot)
 → INSERT ... ON CONFLICT DO NOTHING (unique: pet+routine+slot)
 → 신규면 포인트 적립(동일 트랜잭션), 충돌이면 기존 기록 반환
 → 응답의 completed_by가 타인이면 "OO님이 이미 완료했어요" 표시
 → Realtime으로 가족 기기에 반영

[미디어 업로드 (사진 — 게이트 1은 사진만, 영상은 게이트 2)]
클라이언트 → media-ingest Edge Function (multipart)
 → sharp로 재인코딩(EXIF/GPS/기기 메타데이터 전량 소거, 리사이즈)
 → Storage `media` 버킷 저장 → post_media 행 생성 → URL 반환
 ※ 클라이언트 직접 Storage 업로드 금지 (버킷 정책으로 차단)

[신고]
제출 → reports INSERT(티어 자동 분류) → T1이면 트리거가 대상 콘텐츠
 status='hidden_pending' 즉시 전환 → Admin 큐 + SLA 타이머 → 운영자 판정
```

### 2.3 Dependencies

| Component | Depends On | Purpose |
|-----------|-----------|---------|
| RN App | @supabase/supabase-js, TanStack Query, Zustand, expo-sqlite | 데이터 접근·서버 상태·로컬 상태·오프라인 큐 |
| media-ingest | sharp (Deno compatible: ImageMagick WASM 또는 sharp 대체 검증) | EXIF 소거·재인코딩 |
| account-delete | Apple REST API (token revoke) | PRD 24.3 |
| push-dispatch | FCM HTTP v1, APNs | 루틴 리마인더·가족 활동 |
| Admin | Next.js, service role key | 신고·감사 대시보드 |

---

## 3. Data Model (게이트 1 스키마)

### 3.1 Entity Overview

```
auth.users 1─1 profiles ─┬─N pet_guardians N─1 pets 1─N pet_routines 1─N routine_logs
                         ├─N consents                │
                         ├─N push_tokens             ├─N care_schedules (예방접종·투약·미용)
                         ├─N follows (follower→followee)
                         ├─N posts 1─N post_media / comments / likes / saves
                         ├─N reports
                         ├─N blocks
                         └─N point_transactions
guardian_invites: pets 1─N (가족 초대)
```

### 3.2 핵심 테이블 DDL (제약이 설계의 본체)

```sql
-- 반려동물 + 수명주기 (PRD 9.1)
create type pet_status as enum ('active', 'memorial', 'transferred');

create table pets (
  id          uuid primary key default gen_random_uuid(),
  status      pet_status not null default 'active',
  status_changed_at timestamptz,
  name        text not null,
  species     text not null check (species in ('dog','cat')),
  birthdate   date,
  weight_kg   numeric(5,2),
  neutered    boolean,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table pet_guardians (
  pet_id      uuid not null references pets(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  role        text not null check (role in ('owner','family','sitter')),
  created_at  timestamptz not null default now(),
  primary key (pet_id, user_id)
);
-- 무료 티어: pet당 owner 외 1인 제한은 RLS가 아니라 초대 RPC에서 검사 (PRD 19.1)

-- 루틴 정의 + 기록 (PRD 7.2.1 — 본 설계의 핵심 제약)
create table pet_routines (
  id          uuid primary key default gen_random_uuid(),
  pet_id      uuid not null references pets(id) on delete cascade,
  type        text not null,            -- meal, water, walk, litter, brush_teeth, grooming, play, medication, custom
  label       text,
  slot_scheme text not null default 'daily',  -- daily | per_time(HH:mm 목록)
  slots       jsonb,                     -- per_time일 때 ["08:00","19:00"]
  active      boolean not null default true,
  sort_order  int not null default 0
);

create table routine_logs (
  id              uuid primary key default gen_random_uuid(),
  idempotency_key uuid not null unique,          -- 클라이언트 생성, 오프라인 재전송 흡수
  pet_id          uuid not null references pets(id) on delete cascade,
  routine_id      uuid not null references pet_routines(id) on delete cascade,
  slot_date       date not null,                 -- 반려동물 로컬 타임존 기준 (가정: 가구 단일 TZ, profiles.timezone)
  slot_key        text not null default 'daily', -- 'daily' 또는 'per_time:08:00'
  completed_by    uuid not null references auth.users(id),
  completed_at    timestamptz not null default now(),
  unique (pet_id, routine_id, slot_date, slot_key)  -- ★ 가족 동시 체크 중복 차단
);

-- 포인트 원장 — 이중 적립 원천 차단 (PRD 13장)
create table point_transactions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  amount      int not null,
  reason      text not null,             -- routine_complete, streak_bonus, ...
  source_type text not null,             -- 'routine_log' 등
  source_id   uuid not null,
  created_at  timestamptz not null default now(),
  unique (source_type, source_id, reason)  -- ★ 같은 기록으로 재적립 불가
);

-- 동의 (PRD 8.3 — 유형별 분리, 버전 추적)
create table consents (
  user_id     uuid not null references auth.users(id) on delete cascade,
  consent_type text not null,  -- tos, privacy, location, location_third_party, media_ai_analysis, marketing
  granted     boolean not null,
  doc_version text not null,
  decided_at  timestamptz not null default now(),
  primary key (user_id, consent_type)
);
-- 이력은 consents_history 테이블에 트리거로 append (감사 목적)

-- 프로필 + 연령 게이트 (PRD 5.3)
create table profiles (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  handle      citext unique not null,
  display_name text not null,
  birthdate   date not null,             -- 가입 시 필수. 만 14세 미만은 signup RPC에서 거부
  -- is_minor는 STORED generated column 불가(current_date는 non-immutable).
  -- STABLE 함수 public.is_minor(birthdate)로 조회 시 계산한다.
  timezone    text not null default 'Asia/Seoul',
  created_at  timestamptz not null default now()
);

-- 피드 (PRD 7.1 — 게이트 1: 사진만)
create table posts (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid references auth.users(id) on delete set null, -- 탈퇴 시 익명화(§6.3)와 정합
  pet_id      uuid references pets(id) on delete set null,
  body        text,
  kind        text not null default 'photo' check (kind in ('photo','routine_proof')),
  status      text not null default 'published'
              check (status in ('published','hidden_pending','removed','deleted')),
  featured    boolean not null default false,   -- 운영 큐레이션 플래그
  like_count  int not null default 0,           -- 트리거 유지 카운터 캐시
  comment_count int not null default 0,
  created_at  timestamptz not null default now()
);

create table post_media (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references posts(id) on delete cascade,
  storage_path text not null,   -- media-ingest가 생성한 경로만 허용 (EXIF 소거 보장)
  width int, height int,
  sort_order  int not null default 0
);

-- 신고 3티어 (PRD 17.1)
create type report_tier as enum ('T1','T2','T3');

create table reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id),
  target_type text not null check (target_type in ('post','comment','user')),
  target_id   uuid not null,
  reason_code text not null,   -- abuse_ongoing, location_exposed, poison_trap, ... (사유→티어 매핑 테이블)
  tier        report_tier not null,
  status      text not null default 'open'
              check (status in ('open','in_review','actioned','rejected')),
  sla_due_at  timestamptz not null,  -- 트리거: T1=+1h, T2=+24h, T3=+72h
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);
-- T1 INSERT 트리거: 대상 콘텐츠 status='hidden_pending' 즉시 전환 (무인 시간대 커버)
```

기타 테이블(정의 생략, PRD 22.1 준수): `user_settings`(0007 — 알림 프롬프트 1회 노출 등), `blocks`, `follows`, `comments`, `likes`, `saves`, `guardian_invites`, `care_schedules`(예방접종·투약·미용 — FR-15), `push_tokens`, `notification_schedules`, `consents_history`. **`feed_events`는 게이트 2로 이연 확정**(게이트 1 계측은 PostHog 단독 — Act-3 결정).

### 3.3 수명주기 상태 머신 (PRD 9.1 — DB 트리거로 강제)

```
active ──(보호자 확인 다이얼로그)──▶ memorial ──(7일 내 취소 허용)──▶ active
active ──(앱 밖 이전·파양 기록)────▶ transferred   ※ transfer_pet(권한 이관)은 상태 불변 — §4
그 외 전이 금지 — pets_status_guard 트리거가 위반 UPDATE를 거부
```

memorial 전환 트리거의 즉시 효과(동일 트랜잭션):
1. `notification_schedules` 해당 pet 행 전체 비활성화 (루틴 리마인더·일정 알림 중단)
2. `pet_routines.active=false`
3. `pets.status_changed_at` 기록 → 클라이언트는 30일간 자동 제안 억제(PRD 9.1), 릴스 제안(게이트 2)도 이 필드를 참조
4. 계측 이벤트 `pet_memorialized`는 **클라이언트(pet-service)가 발행** (확정 — DB 트리거 아님)

### 3.4 RLS 정책 요약 (전 테이블 RLS ON)

| 테이블 | SELECT | INSERT/UPDATE/DELETE |
|---|---|---|
| pets, pet_routines, routine_logs, care_schedules | 해당 pet의 guardian만 | guardian만 (routine_logs UPDATE/DELETE는 본인 기록+당일만) |
| posts (published) | 전체 (blocks 제외 뷰 경유) | 작성자만. status 변경은 운영자/트리거만 |
| posts (hidden_pending/removed) | 작성자·운영자만 | — |
| comments/likes/saves | 게시물 가시성 상속 | 본인만 |
| reports | 본인 제출분·운영자 | INSERT만 (누구나), 처리·판정은 service role |
| consents, push_tokens | 본인 | 본인 |
| profiles | 본인 + **공동 guardian의 display_name**(0005 `profiles_select_coguardian` — "OO님이 완료" UX) | 본인 (birthdate는 UPDATE 불가 — 지원 문의 경유) |
| point_transactions | 본인 | **클라이언트 쓰기 금지** — RPC(security definer)만 |

---

## 4. API Specification

기본 CRUD는 Supabase PostgREST + RLS를 그대로 사용한다. 아래는 **RLS만으로 부족한 원자적·검증 연산**(RPC = Postgres function, EF = Edge Function).

| 유형 | 이름 | 역할 | 비고 |
|------|------|------|------|
| RPC | `complete_routine(idempotency_key, pet_id, routine_id, slot_date, slot_key)` | 기록 upsert + 신규 시 포인트 적립(동일 트랜잭션). 반환: `{log, is_new, completed_by}` | ★ 동시성 핵심. `on conflict do nothing` 후 기존 행 조회 |
| RPC | `undo_routine(log_id)` | 본인 기록·**24시간 내** 취소, 포인트 반대 원장 append | Act-1에서 24h 창으로 확정 |
| RPC | `create_pet(name, species, ...)` | pets 생성 + owner 등록 + **종별 기본 루틴 시드**를 원자 처리 | 클라 직접 INSERT 금지(0005) — RLS 탈취 결함 방지 |
| RPC | `signup_complete(birthdate, handle, display_name, timezone, consents[])` | 연령 검증(만 14세 미만 거부), 프로필·동의 원자 생성 | 클라이언트 우회 불가 지점 |
| RPC | `invite_guardian(pet_id, role)` / `accept_invite(code)` | **초대 코드 링크 방식**, 무료 1인 제한 검사(PRD 19.1) | invitee 직접 지정 아님(확정) |
| RPC | `transfer_pet(pet_id, to_user)` | **수락된 공동 guardian에게 owner 권한 이관, pet은 active 유지** | `transferred` 상태는 앱 밖 이전·파양 전용으로 분리 |
| (클라) | `set_memorial` / `undo_memorial` | **클라이언트 UPDATE + `pets_status_guard` 트리거가 최종 강제** (확정 방식) | 7일 취소 창은 도메인+DB 이중 강제. 계측은 클라 발행 |
| RPC | `delete_sole_guardian_pets` / `due_notifications` | EF 전용 헬퍼 (service role, revoke from clients) | 0004·0005 |
| RPC | `point_balance()` | 본인 포인트 전체 합산 (내역 조회는 limit, 잔액은 RPC — 0006) | Act-2 신설 |
| EF | `media-ingest` | multipart 수신 → EXIF/GPS 소거 재인코딩 → Storage 저장 → post_media 생성 | 직접 업로드는 버킷 정책으로 차단 |
| EF | `account-delete` | 재인증 확인 → Apple token revoke → 개인 데이터 삭제 + 공동 기록 익명화(§6.3) → auth user 삭제 | PRD 24.3 |
| EF | `push-dispatch` | pg_cron 스케줄 → notification_schedules 조회 → FCM/APNs 발송 | memorial 자동 제외는 §3.3이 보장 |

**에러 규약**: RPC는 `raise exception using errcode`로 아래 코드 반환, 클라이언트 서비스 계층이 Result 타입으로 매핑.

---

## 5. UI/UX Design

### 5.1 화면 목록 (게이트 1)

| 화면 | 주요 요소 | PRD |
|---|---|---|
| 온보딩 | Welcome → 로그인 → **연령 게이트** → 동의(**tos·privacy 각각 분리 토글** — Act-4 확정, 법무 감수는 OQ-3에 포함) → Pet Setup(다두 허용) → Ready. **알림 권한 설명·요청은 온보딩이 아니라 오늘 탭 첫 진입으로 확정**(가치 체감 후 요청 — Act-4 결정 ①) | 8.2 |
| 오늘 탭 | 반려동물 전환, 루틴 카드(완료율·연속일), 타인 완료 표시("OO님이 완료"), 일정(예방접종 등) | 7.2 |
| 피드 탭 | 팔로잉+큐레이션 목록, 빈 상태(운영 큐레이션), 게시물 작성(사진), 신고·차단 시트 | 7.1 |
| 프로필 탭 | 내 프로필, 반려동물(수명주기 상태 표시), 포인트 내역, 설정(동의 관리, **계정 삭제**) | 7.5 |
| 추모 플로우 | 상태 변경 확인 다이얼로그(되돌리기 안내) → 추모 프로필 뷰 | 9.1 |
| 가족 초대 | 초대 링크 생성/수락, 멤버 목록 | 7.2.1 |

릴스·돌봄 탭은 셸만 존재("준비 중") — PRD 6.1. **"대기 신청"은 게이트 1 범위에서 제외 확정, 각 기능 게이트(2·3) 오픈 준비 시 추가** (Act-4 결정 ③).

### 5.2 핵심 인터랙션 규칙

- 루틴 체크는 **낙관적 UI**: 즉시 완료 표시 → 큐 flush 결과가 `is_new=false && completed_by!=me`면 완료자 표시로 교체 + 토스트.
- **완료 취소 UI는 게이트 1 포함 확정**(Act-4 결정 ④): 완료된 카드 탭 → 확인 다이얼로그 → `undo_routine`(본인 기록·24h 창은 서버 강제). 미동기화(낙관적) 기록은 동기화 후 취소 안내.
- 오프라인 배지: 큐에 미전송 항목이 있으면 상단 인디케이터.
- memorial 상태 pets는 오늘 탭 목록에서 분리 섹션("추모")으로, 루틴 UI 미노출.

---

## 6. Error Handling

### 6.1 Error Code Definition

| Code | 의미 | 클라이언트 처리 |
|------|------|----------------|
| `AGE_RESTRICTED` | 만 14세 미만 가입 시도 | 안내 화면(가입 불가 사유), 세션 파기 |
| `DUPLICATE_SLOT` | 루틴 슬롯 이미 완료(정보성 — RPC는 기존 기록 반환) | "OO님이 이미 완료" 토스트 |
| `GUARDIAN_LIMIT` | 무료 가족 1인 초과 초대 | 업그레이드 안내(게이트 4 전까지는 제한 안내만) |
| `INVALID_TRANSITION` | 수명주기 전이 규칙 위반 | 개발 오류 — Sentry 보고, 일반 오류 UI |
| `MEDIA_REJECTED` | media-ingest 검증 실패(포맷·크기) | 재선택 안내 |
| `CONSENT_REQUIRED` | 필수 동의 누락 상태의 기능 접근 | 동의 화면으로 이동 |
| `AUTH_REVERIFY` | 계정 삭제 등 민감 작업 재인증 필요 | 재로그인 플로우 |

### 6.2 클라이언트 규약

서비스 계층은 `Result<T, AppError>` 반환(throw 금지). AppError는 위 코드 + Sentry 자동 보고 여부 플래그를 가진다. 오프라인 큐 flush 실패는 지수 백오프(최대 5회) 후 사용자 알림.

### 6.3 계정 삭제 시 데이터 처리 (PRD 22.3)

| 데이터 | 처리 |
|---|---|
| profiles, consents, push_tokens, point_transactions, settings | 삭제 |
| 단독 guardian인 pets와 그 기록 | 삭제 |
| 공동 guardian pets의 내 routine_logs | `completed_by = NULL`(FK on delete set null) + 클라이언트가 "탈퇴한 사용자"로 표시 |
| posts/comments | 삭제 또는 작성자 익명화("탈퇴한 사용자") — 사용자 선택 제공 |
| Apple 로그인 | token revoke API 호출 후 진행 |

---

## 7. Security Considerations

- [ ] 전 테이블 RLS ON, service role 키는 EF·Admin 서버에만 (클라이언트 번들 검사 CI)
- [ ] Storage: 클라이언트 직접 업로드 차단, media-ingest 경유만. 처리 전 원본은 저장하지 않음(스트림 처리) — **EXIF/GPS 소거는 서버에서만 신뢰** (PRD 12.2)
- [ ] `signup_complete`·`complete_routine` 등 모든 RPC는 `security definer` + 입력 검증
- [ ] birthdate 클라이언트 UPDATE 차단(연령 게이트 우회 방지)
- [ ] Rate limit: 신고 INSERT, 초대 생성, media-ingest (EF 레벨 — upstash ratelimit 또는 pg 기반)
- [ ] blocks: 차단 관계는 피드·댓글 조회 뷰에서 양방향 필터
- [ ] Supabase advisor(보안 린트) CI 게이트

---

## 8. Test Plan

### 8.1 Test Scope

| Type | Target | Tool |
|------|--------|------|
| Unit | 상태 머신, Result 매핑, 큐 로직, 슬롯 계산(타임존) | Vitest |
| DB | RLS 정책, unique/멱등 제약, 트리거(T1 숨김, memorial 효과, 포인트) | pgTAP 또는 supabase test + Vitest(서비스 롤/사용자 롤 이중 클라이언트) |
| Integration | RPC 전체, media-ingest(EXIF 소거 검증 — 처리 후 파일에 GPS 태그 부재 assert) | Vitest + 로컬 supabase |
| E2E | 온보딩(연령 게이트 포함), 루틴 완료, 가족 동시성, 계정 삭제 | Maestro |

### 8.2 필수 시나리오 (PRD 연동)

- [ ] **동시성**: 두 클라이언트가 같은 슬롯 동시 완료 → 기록 1개, 포인트 1회, 후발자에 완료자 안내 (PRD 7.2.1)
- [ ] **오프라인**: 비행기 모드에서 3건 기록 → 재접속 → 서버에 정확히 3건, 재전송해도 증가 없음
- [ ] **추모**: memorial 전환 → 예약 알림 0건 발송 확인(push-dispatch 목 검증), 7일 내 취소 복원 (PRD 29.5)
- [ ] **연령**: 만 13세 생년월일 → `AGE_RESTRICTED`, 서버 우회 시도(직접 RPC)도 거부
- [ ] **EXIF**: GPS 태그 포함 사진 업로드 → 저장본에 EXIF 전무
- [ ] **T1 신고**: 접수 즉시 대상 post `hidden_pending`, sla_due_at = +1h
- [ ] **계정 삭제**: 공동 pets 기록 익명화·개인 데이터 소거·재로그인 불가 E2E

---

## 9. Clean Architecture

### 9.1 Layer Structure (Dynamic — RN 적용)

| Layer | Responsibility | Location |
|-------|---------------|----------|
| Presentation | 화면·컴포넌트·훅 | `apps/mobile/src/features/*/screens`, `components` |
| Application | 유스케이스·서비스(Result 반환)·오프라인 큐 | `apps/mobile/src/features/*/services`, `src/services/` |
| Domain | 타입·상태 머신 규칙·슬롯 계산 (외부 의존 0) | `apps/mobile/src/domain/` |
| Infrastructure | supabase client, storage, push, posthog, sqlite | `apps/mobile/src/lib/` |

의존 방향: Presentation → Application → Domain ← Infrastructure. Domain은 supabase-js를 import하지 않는다(ESLint boundary 규칙로 강제).

### 9.2 This Feature's Layer Assignment (대표)

| Component | Layer | Location |
|-----------|-------|----------|
| `TodayScreen`, `RoutineCard` | Presentation | `features/routines/screens|components` |
| `routineService.complete()` (낙관적 UI+큐) | Application | `features/routines/services/routine-service.ts` |
| `petLifecycle.canTransition()` | Domain | `domain/pet-lifecycle.ts` |
| `slotKeyFor(routine, now, tz)` | Domain | `domain/routine-slots.ts` |
| `offlineQueue` (expo-sqlite) | Infrastructure | `lib/offline-queue.ts` |
| `supabase` singleton | Infrastructure | `lib/supabase.ts` |

---

## 10. Coding Convention Reference (초안 — 스캐폴딩 시 conventions.md로 분리)

| Target | Rule | Example |
|--------|------|---------|
| 컴포넌트 | PascalCase.tsx | `RoutineCard.tsx` |
| 유틸/서비스 파일 | kebab-case.ts | `routine-service.ts` |
| 폴더 | kebab-case | `features/pet-profile/` |
| DB | snake_case (PRD 22.1) | `routine_logs` |
| 계측 이벤트 | `snake_case` `대상_행동` | `routine_completed`, `pet_memorialized` |
| 환경 변수 | Plan §7.3 목록 | `EXPO_PUBLIC_*`는 클라이언트 노출 허용값만 |
| 상태 관리 | 서버 상태=TanStack Query, 클라이언트 상태=Zustand (확정) | |
| 에러 | 서비스 계층 Result 패턴, throw는 Infrastructure 내부만 | §6.2 |

### 계측 이벤트 태소노미 (게이트 1 필수 이벤트 — PRD 25.1)

`signup_started/completed`, `age_gate_blocked`, `consent_decided{type,granted}`, `pet_created{species}`, `pet_memorialized`, `routine_completed{type,is_new,offline}`, `routine_undone`, `guardian_invited/joined`, `post_created{kind}`, `post_liked/commented/shared`, `report_submitted{tier}`, `account_delete_started/completed`, `push_opened{category}` — 공통 속성: `pet_id?`, `app_version`, `locale`.

---

## 11. Implementation Guide

### 11.1 File Structure

```
apps/mobile/src/
├── features/
│   ├── auth/        # 로그인, 연령 게이트, 동의
│   ├── pets/        # 프로필, 수명주기, 가족 초대
│   ├── routines/    # 오늘 탭, 슬롯, 오프라인 큐 연동
│   ├── feed/        # 피드, 게시물, 신고·차단
│   ├── points/
│   └── settings/    # 동의 관리, 계정 삭제
├── domain/
├── services/        # analytics(PostHog), push
├── lib/             # supabase, offline-queue, sentry
└── components/      # 공용 UI
supabase/
├── migrations/      # §3 DDL + RLS + 트리거 + RPC (번호순)
└── functions/       # media-ingest, account-delete, push-dispatch
apps/admin/          # Next.js 신고 대시보드 (게이트 1 최소: 신고 큐 + SLA 뷰)
```

### 11.2 Implementation Order

1. [ ] 스캐폴딩: Expo(EAS custom dev client) + supabase 로컬 + ESLint boundary + conventions.md 분리
2. [ ] 마이그레이션 1차: profiles/consents/pets/guardians + RLS + `signup_complete` — 연령 게이트 E2E까지
3. [ ] 루틴 코어: pet_routines/routine_logs/point_transactions + `complete_routine` + pgTAP 동시성 테스트 → 오프라인 큐 → 낙관적 UI
4. [ ] 수명주기: 상태 머신 트리거 + 추모 UI + 알림 스케줄 연동
5. [ ] 미디어·피드: media-ingest(EXIF 소거 테스트 먼저) → posts/피드 UI → 신고·차단 + T1 트리거
6. [ ] 가족 공유: 초대 RPC + Realtime 반영
7. [ ] 계정 삭제 EF + 설정 화면
8. [ ] Admin 최소(신고 큐), push-dispatch, 계측 전수 점검
9. [ ] 게이트 1 판정 항목 QA (Plan §4.1 DoD 체크리스트)

### 11.3 착수 전 확인 (Design 단계에서 확정한 결정)

- 상태 관리: **Zustand + TanStack Query 확정** (Plan 6.2의 보류 항목 해소)
- 오프라인 큐: **expo-sqlite 자체 큐 확정** (WatermelonDB는 과설계 판단 — 큐 1개 테이블이면 충분)
- 게이트 1 피드 미디어: **사진만** (영상은 게이트 2 릴스 파이프라인과 함께)
- ~~미결~~ **확정: media-ingest는 imagescript(Deno)로 디코드→재인코딩하여 EXIF 소거, 수신은 multipart가 아닌 raw body(ArrayBuffer)**. 성능 미달 시에만 경량 Node 서버 분리 재검토
- 확정: memorial → active 복원 시 루틴은 재활성, **알림 스케줄은 미복원(사용자 재설정)**. `pet_memorialized` 계측은 클라이언트 발행

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-08-06 | Initial draft — 게이트 1 스키마·상태 머신·파이프라인 설계 | baedeul |
