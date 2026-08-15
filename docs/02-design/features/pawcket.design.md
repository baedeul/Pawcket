# Pawcket Design Document

> **Summary**: 게이트 1′(Animal SNS V1) 기술 설계 — pet↔pet 소셜 그래프 전환, 펫 프로필 승격, For You 휴리스틱, XP·챌린지·스트릭, 숏폼 파이프라인. 게이트 1 구현(멱등 미션 엔진·오프라인 큐·EXIF 파이프라인) 위에 증축한다
>
> **Project**: Pawcket
> **Version**: 0.1.0 (pre-release)
> **Author**: baedeul
> **Date**: 2026-08-13
> **Status**: Active (v2.0 — Animal SNS 전환)
> **Planning Doc**: [pawcket.plan.md](../../01-plan/features/pawcket.plan.md) (v2.0)
> **Baseline PRD**: [pawcket-PRD-v2.0.md](../../pawcket-PRD-v2.0.md)

### Pipeline References

| Phase | Document | Status |
|-------|----------|--------|
| Phase 1 | Schema Definition | 본 문서 §3 — 게이트 1 스키마(마이그레이션 0001~0012, 구현 완료)와 v2.0 전환 스키마(0013~0020, 본 사이클) |
| Phase 2 | Coding Conventions | ✅ [conventions.md](../../01-plan/conventions.md) (ESLint로 강제) — v2.0 추가 규칙은 Plan §7.2 |
| Phase 3 | Mockup | Figma V3 페이지(fileKey RMwjucJ1ldvC6rRKnr4iW6) — 신규 화면은 표준 패턴 우선, 필요 시 추가 |
| Phase 4 | API Spec | 본 문서 §4가 겸함 |

---

## 1. Overview

### 1.1 Design Goals (v2.0)

1. **주체 전환의 무결성**: 소셜 표시 주체(pet)와 법적 책임·감사(actor_user_id, 사람)를 모든 소셜 테이블에서 분리 기록한다 (PRD §22.1).
2. **기존 엔진 무손상**: 미션(루틴) 멱등키·슬롯 유니크·오프라인 큐·가족 동시성은 시그니처 불변으로 유지한다 — `complete_routine` 확장은 원장 append 추가에 한정.
3. **빈 화면 없는 발견**: For You는 팔로잉 0이어도 공식·featured 콘텐츠로 항상 채워진다. RLS 차단 필터를 우회하지 않는다(security invoker).
4. **프라이버시 유지 확장**: 펫 공개 프로필은 공개 컬럼 한정 뷰로만 노출 — 돌봄 필드(체중·중성화)는 guardian 전용. 영상은 위치 메타데이터 서버 검증 없이는 저장되지 않는다 (PRD §12.2).
5. **어뷰징 선차단**: 좋아요 계정당 1회, XP·챌린지 보상 원장 유니크, 차단 보호자 단위 — 다두 우회를 스키마 레벨에서 막는다.
6. **게이트 1 설계 원칙 승계**: RLS가 유일한 인가 경계 / 충돌은 멱등 흡수 / 상태 전이는 트리거 가드 / 계측은 기능 코드와 같은 PR.

### 1.2 전환 전략

- 마이그레이션은 **증분(0013~0020)**, 파괴적 변경 허용(실사용자 0 — 테스트 identity 2개). backfill은 형식적.
- **preview(`yuowtahjkfzqhcgqluoi`)에만 순차 적용, production(`obvptavokimkssaxdmdf`)은 P7 일괄 적용** — 앱-스키마 불일치 창 차단.
- pgTAP는 스키마와 같은 커밋으로 개정한다(01·03 갱신 + 08·09 신규).

---

## 2. Architecture

### 2.1 Component Diagram (v2.0 — 신규 요소 ★)

```
┌────────────────────────────┐      ┌──────────────────────────────────┐
│  Expo RN App (iOS/Android) │      │             Supabase             │
│  ├ features/* (5탭)        │PostgREST │ ├ Auth (Apple/Kakao/Google/Email)│
│  ├ ★active-pet-context     │─RLS─▶│  ├ Postgres (+RLS,RPC,trigger)   │
│  ├ offline queue (미션)     │      │  │   ★for_you_feed, get_streak,  │
│  ├ ★클라 영상 재인코딩      │      │  │    join_challenge, XP 원장     │
│  └ PostHog/Sentry SDK      │      │  ├ Storage (media 버킷)          │
└──────────┬─────────────────┘      │  ├ Edge Functions                │
           │ upload                 │  │   ├ media-ingest (사진 EXIF)  │
           ▼                        │  │   ├ ★video-ingest (영상 검증) │
┌────────────────────────────┐      │  │   ├ ★og-card (공유 미리보기)  │
│ media-ingest / video-ingest│─────▶│  │   ├ account-delete            │
└────────────────────────────┘      │  │   └ push-dispatch             │
                                    └──────────────────────────────────┘
┌────────────────────────────┐
│ pawcket_landing_web         │  ★universal link (AASA/assetlinks)
│  /p/{id}, /@{handle} → og-card EF → 미설치: 스토어 / 설치: pawcket:// │
└────────────────────────────┘
```

### 2.2 Data Flow (v2.0 핵심 4개 — 기존 3개는 v0.1 승계)

```
[미션 완료 — v0.1 흐름 유지 + XP 훅]
탭 → 큐 enqueue(멱등키) → RPC complete_routine
 → routine_logs INSERT (on conflict 무시) → 신규면 포인트(user) + ★XP(pet) 동시 적립
 → 스트릭·레벨은 조회 시 서버 계산 (get_streak, pet_level)

[팔로우]
프로필 [팔로우] → follows INSERT(follower_pet=활성 펫, followee_pet, actor_user=본인)
 → 카운터 트리거가 pets.follower_count/following_count 갱신
 → 맞팔 여부(친구)는 조회 시 판정

[숏폼 업로드]
영상 선택 → 클라 재인코딩(720p H.264 ≤60s — 메타데이터 소거)
 → video-ingest EF: JWT·rate limit·크기·길이 검증 + ★MP4 위치 atom 스캔(잔존 시 VIDEO_REJECTED)
 → Storage 저장 → post_media(media_type='video') 반환 → posts(kind='short') 생성

[공유 카드]
게시물·프로필 공유 → https://pawcket.app/p/{id} | /@{handle}
 → og-card EF가 OG 태그 HTML 렌더(공개 뷰 조회) → 설치: universal link로 앱 진입 / 미설치: 스토어
```

### 2.3 Dependencies (v2.0 추가분)

| Component | Depends On | Purpose |
|-----------|-----------|---------|
| RN App | `react-native-compressor`(영상 재인코딩), `expo-video`(재생), AsyncStorage(활성 펫 persist) | 숏폼·활성 펫 컨텍스트 |
| video-ingest | Deno 표준(바이너리 스캔 — ffmpeg 불필요) | MP4 위치 atom 검증 |
| og-card | service role(공개 뷰 조회만) | 공유 미리보기 |
| 기존 | v0.1 §2.3 승계 (Zustand 항목은 폐기 — 미사용 확정, 활성 펫은 Context) | |

---

## 3. Data Model

### 3.1 Entity Overview (v2.0)

```
auth.users 1─1 profiles ─┬─N pet_guardians N─1 pets ──┬─N pet_routines 1─N routine_logs
                         ├─N consents                 ├─N care_schedules
                         ├─N push_tokens              ├─N pet_xp_ledger      ★XP 원장 (pet 귀속)
                         ├─N blocks (user↔user 유지)  ├─N pet_badges N─1 badges ★
                         ├─N saves (user 유지)        ├─N follows ★(pet↔pet, actor_user 병기)
                         ├─N reports (target: +pet)   ├─N posts ★(author_pet_id 주체)
                         └─N point_transactions       └─N challenge_participants N─1 challenges ★
                              (user 귀속 — 불변)
posts 1─N post_media(★image|video) / comments(★pet 주체) / likes(★pet 주체+계정당 1회)
posts N─1 challenges (★challenge_id 태그 — 챌린지 인증)
pet_public_profiles ★공개 조회 전용 뷰 (돌봄 필드 제외)
```

**주체·책임 분리 원칙**: follows·posts·comments·likes·challenge_participants는 표시 주체 `*_pet_id`와 행위자 `actor_user_id`를 모두 기록한다. 모더레이션·차단·탈퇴 익명화는 actor_user_id 축으로 동작한다.

### 3.2 전환 마이그레이션 DDL (0013~0020 — 제약이 설계의 본체)

게이트 1 스키마(0001~0012)는 구현 완료 상태를 기준으로 하며 아래는 **델타 전문**이다.

#### 0013_pet_identity.sql — 펫 프로필 승격

```sql
-- SNS 프로필 필드 (PRD 7.5). handle은 pets 독립 네임스페이스 — profiles.handle은 내부용 격하
alter table pets
  add column handle       citext unique check (handle ~ '^[a-z0-9_.]{3,30}$'),
  add column avatar_path  text,             -- media-ingest 경유 경로만 (EXIF 소거 보장)
  add column bio          text check (char_length(bio) <= 200),
  add column breed        text,
  add column is_official  boolean not null default false,  -- 공식 계정 (service role 시드만)
  add column follower_count  int not null default 0,       -- 트리거 유지 카운터 캐시
  add column following_count int not null default 0;
-- handle은 nullable로 시작(기존 행) — create_pet v2가 신규 행에 필수 요구.
-- 기존 행 backfill: 이름 기반 자동 생성 (실사용자 0 — 형식적)

-- 공개 조회 경로: pets RLS(guardian 한정)를 직접 열지 않는다.
-- 공개 컬럼 한정 뷰 — weight_kg·neutered 등 돌봄 필드 제외 (PRD 7.5)
create view pet_public_profiles as
  select id, handle, name, species, breed, birthdate, bio, avatar_path,
         status, is_official, follower_count, following_count, created_at
  from pets
  where status in ('active','memorial');
grant select on pet_public_profiles to authenticated;
-- 뷰는 소유자 권한으로 실행(Postgres 기본) — pets RLS를 우회해 공개 컬럼만 노출하는 것이 의도.

-- create_pet v2: handle·프로필 필드 추가. 기본 루틴 시드·owner 등록 로직 불변.
-- handle 중복 시 raise exception ... hint = 'HANDLE_TAKEN'
```

#### 0014_social_graph_pets.sql — follows pet↔pet 전환

```sql
drop table follows;  -- user→user 구조 폐기 (파괴 허용 — 실사용자 0)

create table follows (
  follower_pet_id uuid not null references pets(id) on delete cascade,
  followee_pet_id uuid not null references pets(id) on delete cascade,
  actor_user_id   uuid not null references auth.users(id) on delete cascade,  -- 감사·책임
  created_at      timestamptz not null default now(),
  primary key (follower_pet_id, followee_pet_id),
  check (follower_pet_id <> followee_pet_id)
);
-- RLS: INSERT/DELETE — is_guardian(follower_pet_id) and actor_user_id = auth.uid()
--      SELECT — 공개 (팔로워 수·관계는 공개 정보. 차단 필터는 피드 조회에서 적용)
-- 친구(맞팔) 판정은 조회 시: exists(역방향 행)

-- 카운터 트리거 (0003 likes 카운터 패턴 복제):
-- INSERT → followee.follower_count+1, follower.following_count+1 / DELETE → 감소
```

**blocks는 user↔user 유지(확정)** — 펫 축 차단은 다두 우회 가능 + guardian 조인으로 RLS 비용 폭발. 게시물 노출 필터는 `posts.actor_user_id` 기준으로 기존 서브쿼리 재사용. UI 문구는 "이 펫의 보호자를 차단"으로 표기.

#### 0015_content_pets.sql — 콘텐츠 주체 전환

```sql
-- posts: 표시 주체 pet 승격 + 감사 축 보존
alter table posts rename column author_id to actor_user_id;      -- 법적 책임·차단·익명화 축
alter table posts rename column pet_id to author_pet_id;         -- nullable 태그 → 주체 승격
-- author_pet_id는 nullable 유지: 펫 삭제 시 set null 익명화("삭제된 프로필") 경로 보존
-- INSERT 정책 재정의: actor_user_id = auth.uid() AND is_guardian(author_pet_id)
--                    AND author_pet_id의 status = 'active'  (memorial 펫 신규 게시 차단 — PRD 9.1)
-- SELECT 차단 서브쿼리는 actor_user_id 기준으로 재정의(구조 동일)
-- 인덱스: posts_author → (author_pet_id, created_at desc)

-- likes: pet 주체 + 계정당 1회 (다두 어뷰징 차단 — PRD 30)
drop table likes;
create table likes (
  post_id       uuid not null references posts(id) on delete cascade,
  pet_id        uuid not null references pets(id) on delete cascade,   -- 표시 주체
  actor_user_id uuid not null references auth.users(id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (post_id, pet_id),
  unique (post_id, actor_user_id)          -- ★ 보호자 계정당 게시물별 1회
);
-- like_count 카운터 트리거 재연결 (로직 동일)

-- comments: 주체 병기 (탈퇴 익명화 규약 유지)
alter table comments rename column author_id to actor_user_id;
alter table comments add column author_pet_id uuid references pets(id) on delete set null;

-- saves: user 축 유지 (개인 '나중에 보기' — 전환 불필요, 확정)

-- reports: 펫 프로필 신고 (PRD 17.1)
--   target_type check 재작성: ('post','comment','user','pet')
--   T1 즉시 숨김 트리거에 pet 분기는 두지 않는다 — pet 대상 기본 T2, 운영 판정 경로
```

#### 0016_missions_xp.sql — XP·레벨·배지·스트릭

```sql
-- XP 원장 (pet 귀속) — point_transactions와 병존 (PRD 13.5 점수 분리)
create table pet_xp_ledger (
  id          uuid primary key default gen_random_uuid(),
  pet_id      uuid not null references pets(id) on delete cascade,
  amount      int not null check (amount <> 0),
  reason      text not null,      -- mission_complete, mission_undo, streak_bonus,
                                  -- challenge_join, challenge_complete, first_post, ...
  source_type text not null,      -- 'routine_log', 'challenge', 'badge', ...
  source_id   uuid not null,
  created_at  timestamptz not null default now(),
  unique (source_type, source_id, reason)   -- ★ 이중 적립 원천 차단 (0002 패턴)
);
-- 쓰기: RPC(security definer)만 — INSERT 정책 없음. SELECT: 공개 프로필이 합계만 노출하므로
--   원장 행은 guardian만 SELECT, 합계는 pet_level() 경유
-- PRD 13.1 "차감 없음" 해석: 제재성 감점이 없다는 뜻. 완료 취소(mission_undo)는
--   감점이 아니라 적립 정정이며 음수 원장 append로 처리 — 취소→재완료 farming을 막는다.

create or replace function level_for_xp(xp int) returns int
language sql immutable as $$
  -- 단조 증가 곡선: 레벨 n 도달 누적 XP = 50·n·(n-1)  (Lv2=100, Lv5=1000, Lv10=4500)
  select greatest(1, floor((1 + sqrt(1 + xp/12.5)) / 2)::int)
$$;
-- pet_level(p_pet_id): sum(ledger) → level_for_xp. 공개 프로필 노출용 (security definer, 합계만)

-- 배지
create table badges (
  code        text primary key,      -- founding_pet, friends_1/3/5, streak_7/30/100,
                                     -- challenge_finisher, first_post
  name        text not null,
  description text not null,
  criteria    jsonb                  -- 서버 판정 조건 (운영 갱신 가능)
);
create table pet_badges (
  pet_id     uuid not null references pets(id) on delete cascade,
  badge_code text not null references badges(code),
  granted_at timestamptz not null default now(),
  primary key (pet_id, badge_code)
);
-- 부여: RPC·트리거(service definer)만. SELECT 공개(프로필 노출)

-- 스트릭 — routine_logs 기반 서버 계산 단일 소스 (클라 계산 금지 — PRD 13.3)
-- get_streak(p_pet_id) returns int: 오늘(보호자 타임존)부터 역방향으로
--   "하루 1개 이상 완료" 연속일 수. 오늘 미완료면 어제까지의 연속으로 계산(오늘은 유예).
--   stable sql function — 가족 중 누가 완료해도 유지(펫 단위)

-- complete_routine v2: 기존 로직 끝에 XP append 추가 — 시그니처·멱등키·슬롯 유니크 불변
--   신규 삽입 시에만: pet_xp_ledger(+10, 'mission_complete', 'routine_log', log.id)
-- undo_routine v2: 포인트 반대 원장에 더해 XP 반대 원장(-10, 'mission_undo') append
```

#### 0017_challenges.sql — 챌린지

```sql
create table challenges (
  id          uuid primary key default gen_random_uuid(),
  slug        text unique not null,
  title       text not null,
  description text,
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  status      text not null default 'draft' check (status in ('draft','active','ended')),
  join_xp     int not null default 10,          -- 참가 XP
  complete_xp int not null default 50,          -- 완주 XP (운영 판정 또는 조건 충족)
  badge_code  text references badges(code),     -- 완주 배지 (옵션)
  created_at  timestamptz not null default now(),
  check (starts_at < ends_at)
);
-- 생성·수정: service role만 (운영 시드 — V1은 사용자 생성 챌린지 없음). SELECT: 공개(active·ended)

create table challenge_participants (
  challenge_id  uuid not null references challenges(id) on delete cascade,
  pet_id        uuid not null references pets(id) on delete cascade,
  actor_user_id uuid not null references auth.users(id) on delete cascade,
  joined_at     timestamptz not null default now(),
  completed_at  timestamptz,
  primary key (challenge_id, pet_id)            -- ★ 참가 멱등
);
-- INSERT: join_challenge RPC만. SELECT: 공개(참가 동물 수·목록은 발견 요소)

alter table posts add column challenge_id uuid references challenges(id) on delete set null;
-- 챌린지 인증 = challenge_id 태그 게시물 (별도 제출 테이블 없음 — 확정)
-- 태그 조건: 작성 펫이 해당 챌린지 참가자일 것 (INSERT 정책 또는 트리거 검증)

-- join_challenge(p_challenge_id, p_pet_id) RPC:
--   guardian 검증 → status='active' && now() ∈ [starts_at, ends_at) 검증 (위반: CHALLENGE_CLOSED)
--   → participants INSERT (충돌 시 기존 반환 — 멱등)
--   → 신규 참가 시 XP(+join_xp, 'challenge_join', 'challenge', challenge_id) — 원장 유니크가 재지급 차단
```

#### 0018_for_you.sql — For You 휴리스틱 피드

```sql
-- security invoker (RLS posts_select가 차단·상태 필터를 그대로 수행 — definer 불필요)
-- keyset 페이지네이션: created_at 단일 커서 (Act-1 역동기화 — 코드가 정본.
-- 점수순 정렬 + 시간 커서라 2페이지부터는 근사치: 커서보다 새 글은 제외된다.
-- V1 허용 트레이드오프 — 첫 페이지가 주 표면. (score, created_at) 정합 커서는 백로그)
create or replace function for_you_feed(
  p_pet_id uuid,                -- 활성 펫 (종 매칭·팔로우 가산 기준)
  p_before timestamptz default null,
  p_limit  int default 20
) returns setof ... language sql stable as $$
  -- score =
  --   exp(-extract(epoch from now() - p.created_at) / (36*3600))          -- 최신성 (36h 반감)
  --   + 0.3 * ln(1 + p.like_count) + 0.6 * ln(1 + p.comment_count)        -- 참여도
  --   + 0.5 * (작성 펫 species = 활성 펫 species)                          -- 종 매칭
  --   + 0.8 * (작성 펫 is_official or p.featured)                          -- 공식·큐레이션 부스트
  --   + 0.4 * exists(follows: 활성 펫 → 작성 펫)                           -- 팔로우 가산
  -- 가중치는 함수 상수 — 운영 튜닝 시 마이그레이션으로 갱신 (V1은 A/B 없음)
$$;
-- 성능 전환 기준(PRD 23.4): 피드 p95 1.5s 초과 또는 posts 10만 행 → materialized view 사전 계산
-- 팔로잉 세그먼트는 기존 keyset 쿼리(follows 조인만 pet 축으로 교체)
```

#### 0019_video_posts.sql — 숏폼

```sql
alter table post_media
  add column media_type       text not null default 'image' check (media_type in ('image','video')),
  add column duration_seconds numeric(5,1),
  add column poster_path      text;            -- 목록 썸네일 (video-ingest가 생성)

-- posts.kind check 재작성: ('photo','routine_proof','short')

-- rate limit: check_rate_limit에 'video_ingest' 액션 추가 (5건/시간)
-- 영상 Storage 쓰기는 video-ingest EF(service role)만 — 기존 "INSERT 정책 없음" 패턴 유지
```

#### 0020_seed_official.sql — 시드 (preview·production 공통)

```sql
-- badges 시드: founding_pet, friends_1/3/5, streak_7/30/100, challenge_finisher, first_post
-- 공식 펫 시드(is_official=true): @pawcket_daily, @pawcket_stories, @pawcket_challenge
--   (service role 스크립트 — 공식 계정의 auth user는 운영 계정 1개에 guardian 연결)
-- 첫 챌린지 시드: 예) 7일 산책 챌린지 (draft → 출시 시 active)
```

### 3.3 수명주기 상태 머신 (v0.1 승계 + 소셜 자산 규칙)

`active ⇄ memorial`(7일 취소 창) / `active → transferred` — `pets_status_guard` 트리거 강제, 변경 없음.

memorial 전환 효과(0002 트리거 — **무수정**): 루틴 비활성·알림 중단·status_changed_at 기록.
**v2.0 추가 규칙(트리거 추가 없이 정책·RLS로 처리)**:
- 게시물·팔로우·XP·배지 **보존** — `pet_public_profiles` 뷰가 memorial을 포함하므로 추모 프로필 열람 가능
- 신규 게시 차단 — posts INSERT 정책의 `status='active'` 조건 (0015)
- 챌린지 참가 차단 — join_challenge의 guardian·pet 상태 검증
- 스트릭 표시 중단 — 클라이언트(get_streak 호출 억제)

### 3.4 RLS 정책 요약 (v2.0 변경분)

| 테이블 | SELECT | INSERT/UPDATE/DELETE |
|---|---|---|
| pets | guardian(전체 컬럼) / **공개는 pet_public_profiles 뷰 경유** | guardian (handle·프로필 필드 UPDATE 포함) |
| follows | 공개 | guardian(follower_pet) + actor=uid. RPC 불요(단순 행) |
| posts | published 공개(차단 필터: actor_user_id 축) | INSERT: actor=uid ∧ is_guardian(author_pet) ∧ pet active |
| likes | 게시물 가시성 상속 | 본인(actor=uid ∧ guardian) — 계정당 1회 유니크 |
| comments | 〃 | 〃 |
| pet_xp_ledger | guardian만 (합계는 pet_level 공개) | **클라이언트 쓰기 금지** — RPC만 |
| badges / pet_badges | 공개 | service role·RPC만 |
| challenges | 공개(draft 제외) | service role만 |
| challenge_participants | 공개 | join_challenge RPC만 |
| pet_public_profiles(뷰) | authenticated 전체 | — (읽기 전용) |
| 기존(guardians·routines·logs·points·consents 등) | v0.1 승계 — 변경 없음 | 〃 |

---

## 4. API Specification (v2.0 변경·신규분)

기존 RPC 9종은 유지하되 2종을 v2로 확장한다. 기본 CRUD는 PostgREST+RLS.

| 유형 | 이름 | 역할 | 비고 |
|------|------|------|------|
| RPC v2 | `create_pet(name, species, handle, breed?, bio?, avatar_path?)` | 기존(owner 등록+루틴 시드) + 프로필 필드. handle 충돌 시 `HANDLE_TAKEN` | 시그니처 확장 — 기존 호출부 동시 수정 |
| RPC v2 | `complete_routine(...)` / `undo_routine(...)` | 기존 로직 + XP 원장 append(동일 트랜잭션) | **시그니처·멱등키 불변** — 오프라인 큐 무수정 |
| RPC ★ | `join_challenge(challenge_id, pet_id)` | 참가 멱등 등록 + 참가 XP. 기간 위반 `CHALLENGE_CLOSED` | security definer |
| RPC ★ | `for_you_feed(pet_id, before?, limit?)` | 휴리스틱 점수 정렬 피드 (keyset) | **security invoker** — RLS 필터 상속 |
| RPC ★ | `get_streak(pet_id)` | 연속 활동일 (서버 단일 소스) | stable |
| RPC ★ | `pet_level(pet_id)` | XP 합계 → 레벨 (공개 프로필용) | 합계만 노출 |
| RPC ★ | `check_handle(handle)` | 온보딩 중복 검사 (가용 여부만 반환) | rate limit 적용 |
| RPC ★ | `claim_badges(pet_id)` | 배지 판정·부여(멱등) — 미션 완료·팔로우 후 클라이언트 호출, 신규 부여 코드 반환 | Act-1 역동기화: 0016 신설·0017 재정의(challenge_finisher) |
| EF ★ | `video-ingest` | 영상 수신 → 크기(≤60MB)·길이(≤60s)·rate limit(5/h) 검증 → **MP4 위치 atom 바이너리 스캔(잔존 시 `VIDEO_REJECTED`)** → Storage 저장 | media-ingest 골격 복제. ffmpeg 불사용. **Act-1 역동기화: poster 추출은 서버 미구현(디코딩 없이 불가) — 클라이언트가 첫 프레임 또는 media-ingest 이미지로 poster_path를 채우는 사양으로 확정** |
| EF ★ | `og-card` | `/p/{post_id}`·`/@{handle}` → OG 태그 HTML (공개 뷰 조회) | 미설치 스토어 / 설치 딥링크 |
| 유지 | `signup_complete`, `invite_guardian`, `accept_invite`, `transfer_pet`, `point_balance`, `delete_sole_guardian_pets`, `due_notifications`, media-ingest, account-delete, push-dispatch | 변경 없음 | account-delete는 펫 소셜 자산 처리(§22.3) 동작 점검만 |

**에러 규약**: v0.1 승계(`raise exception ... hint = 'CODE'` → 클라 `result.ts` SERVER_CODES 매핑). 신규 코드는 §6.1.

---

## 5. UI/UX Design

### 5.1 5탭 화면 목록 (게이트 1′)

초기 탭 **홈**. 릴스·돌봄 Placeholder 폐기. E2E testID는 코드 고정(navigation.tsx TAB_TEST_IDS).

| 탭 (testID) | 화면 | 구성 | 기존 자산 재사용 |
|---|---|---|---|
| 홈 (`tab-home`) | `HomeScreen` ★ | For You(기본)/팔로잉 세그먼트 + 챌린지 캐러셀(참가 수·기간·[참가하기]) + 게시물 작성 진입 | PostCard·좋아요·저장·공유·`CommentsModal`·`ReportSheet` 전량. `feed-service`를 `listForYou`(RPC)·`listFollowing`으로 분리 |
| 오늘 (`tab-today`) | `TodayScreen` 재포장 | "오늘의 미션" 문구, 헤더 스트릭(🔥 N일)+XP 획득 토스트, 완료율, 다가오는 일정, 추모 섹션 | 낙관적 UI·오프라인 배지·가족 완료 안내·undo — **전부 유지** |
| 숏폼 (`tab-shorts`) | `ShortsScreen` ★ | 세로 페이징(FlatList pagingEnabled) + `expo-video` 재생, 우측 액션 레일(좋아요·댓글·공유·신고), 업로드 진입 | 좋아요·댓글·신고 컴포넌트 공용 (같은 posts) |
| 발견 (`tab-discover`) | `DiscoverScreen` ★ | 펫 검색(handle·이름·종), 챌린지 목록, 추천 펫(신규순·팔로워순·같은 종), Founding Pets | `pet_public_profiles` 뷰 조회 |
| 프로필 (`tab-profile`) | `ProfileScreen` 개편 | **활성 펫 공개 프로필**(아바타·@handle·종·품종·나이·팔로워/친구·Lv·🔥·배지·게시물 그리드) + [프로필 편집] | 기존 포인트·가족 초대·동의·계정 삭제 → **보호자 설정 시트**로 이동(코드 재사용) |
| (모달) | `PetPublicProfileScreen` ★ | 타인 펫 프로필 — 팔로우/언팔로우, 게시물 그리드, 신고(pet) | 홈·발견·댓글에서 진입 |

### 5.2 활성 펫 컨텍스트 (신규 규칙)

- `features/pets/active-pet-context.tsx`: React Context + AsyncStorage persist. zustand 미도입(프로젝트 관행 유지).
- **서비스 계층은 petId를 명시 인자로 받는다** — 컨텍스트 직접 참조 금지(§9 레이어 규칙에 추가, 테스트 용이성). 화면이 컨텍스트에서 꺼내 전달한다.
- 전역 헤더에 펫 아바타 스위처(다두 가정). 팔로우·좋아요·댓글·챌린지 참가 시 "**○○(으)로 활동 중**" 표시.
- 좋아요는 계정당 1회(스키마 강제) — 펫 전환 후 재탭 시 "이미 좋아요한 게시물이에요" 안내.
- 미션 체크(오늘 탭)는 활성 펫과 독립 — 기존 펫 전환 UI 유지.

### 5.3 온보딩 v2

3단계 구조·연령 게이트·동의 4종·세션 처리 유지. **2단계(Pet Setup) 확장**:
- handle: 이름 기반 자동 제안(`choco` → 중복 시 `choco_2`) + `check_handle` 실시간 검사. 규칙 `^[a-z0-9_.]{3,30}$`
- 아바타: 사진 선택 → media-ingest 재사용(EXIF 소거) → avatar_path
- 품종(선택)·한 줄 소개(선택)
- 완료(Ready) 화면: "첫 미션 하러 가기"(→오늘 탭) / "친구들 구경하기"(→홈 For You) 분기 — KPI 퍼널 시작 이벤트

### 5.4 핵심 인터랙션 규칙 (v0.1 승계 + 추가)

- 미션 낙관적 UI·완료 취소·오프라인 배지: v0.1 규칙 그대로.
- XP 토스트: 미션 완료 응답 `is_new=true`일 때 "+10 XP" — 서버 적립과 동일 조건(중복 표시 방지).
- 스트릭: 오늘 탭 헤더 + 프로필. `get_streak` 값만 표시(클라 계산 금지).
- For You 무한 스크롤: keyset 커서. 당겨서 새로고침 시 커서 리셋.
- 숏폼: 화면 이탈 시 일시정지, 음소거 기본 시작(탭으로 해제).
- 추모 펫: 프로필에 추모 배지, 게시·챌린지 진입점 숨김, 타임라인 열람 유지.

---

## 6. Error Handling

### 6.1 Error Code Definition (v0.1 7종 + v2.0 신규 3종)

| Code | 의미 | 클라이언트 처리 |
|------|------|----------------|
| (기존) `AGE_RESTRICTED`, `DUPLICATE_SLOT`, `GUARDIAN_LIMIT`, `INVALID_TRANSITION`, `MEDIA_REJECTED`, `CONSENT_REQUIRED`, `AUTH_REVERIFY` | v0.1 §6.1 승계 | 〃 |
| `HANDLE_TAKEN` ★ | 펫 handle 중복 | 인라인 검증 메시지 + 대안 제안 |
| `CHALLENGE_CLOSED` ★ | 챌린지 기간 외 참가 시도 | "종료된 챌린지예요" 안내, 목록 갱신 |
| `VIDEO_REJECTED` ★ | 영상 검증 실패(크기·길이·위치 메타 잔존) | 사유별 안내(재인코딩 유도), Sentry 미보고(USER_FACING) |

### 6.2 클라이언트 규약 (v0.1 승계)

서비스 계층 `Result<T, AppError>`(throw 금지 — ESLint·CI 강제), SERVER_CODES 매핑, 오프라인 큐 백오프. 신규 서비스(`follow-service`, `challenge-service`, `shorts-service`, `xp-service`, `discover-service`)에 동일 적용.

### 6.3 계정·펫 삭제 시 데이터 처리 (v0.1 승계 + v2.0 추가)

| 데이터 | 처리 |
|---|---|
| (기존 항목) | v0.1 §6.3 승계 |
| 펫 삭제 시 posts | `author_pet_id` set null — "삭제된 프로필" 표시. 보존/삭제는 보호자 선택 |
| 펫 삭제 시 follows·likes·challenge_participants·xp·badges | cascade 삭제 |
| 계정 삭제 시 공동 보호자 잔존 펫 | 펫·타임라인 승계 보존 (기존 `delete_sole_guardian_pets` 동작 유지) |

---

## 7. Security Considerations (v0.1 승계 + v2.0 추가)

- [ ] v0.1 7항목 전체 유지 (RLS 전면, media-ingest 경유 강제, birthdate 잠금, rate limit, advisor CI)
- [ ] `pet_public_profiles` 뷰 — 돌봄 필드(weight_kg·neutered) 미포함 검증 (pgTAP)
- [ ] 영상: Storage 직접 업로드 차단(기존 버킷 정책), video-ingest의 위치 atom 검증 우회 불가 확인
- [ ] XP·배지·챌린지 쓰기 경로: 클라이언트 INSERT 정책 0건 (RPC·service role만)
- [ ] `check_handle`·`video_ingest` rate limit (열거 공격·업로드 남용)
- [ ] og-card EF: 공개 뷰만 조회(비공개·hidden 게시물 404), service role 키 응답 미노출

---

## 8. Test Plan

### 8.1 Test Scope

| Type | Target | Tool |
|------|--------|------|
| Unit | 활성 펫 컨텍스트 헬퍼, handle 제안, 레벨 곡선 매핑, 신규 서비스 Result 매핑 | Vitest |
| DB | 0013~0020 제약·RLS·트리거 — 공개 뷰 컬럼, 팔로우 카운터, 좋아요 계정당 1회, XP 멱등, 챌린지 기간·멱등, For You 순서·차단 필터 | pgTAP |
| Integration | video-ingest(위치 atom 거부 assert), og-card(OG 태그·404), 기존 EXIF 테스트 유지 | Vitest + 로컬 supabase |
| E2E | 온보딩 v2(handle), 미션+XP+스트릭, 팔로우→팔로잉 피드, 챌린지 참가→인증, 숏폼 업로드·재생 | Maestro |

### 8.2 필수 시나리오 (pgTAP·E2E)

- [ ] **(승계 갱신)** 01_rls: pets 공개 뷰는 열람 가능·원 테이블은 guardian만 / 03_lifecycle: memorial 후 신규 게시 거부·타임라인 열람 유지
- [ ] **(신규 08_pet_identity)** handle 유니크·형식 check, 공개 뷰에 weight_kg 부재, create_pet v2 HANDLE_TAKEN
- [ ] **(신규 09_social_graph)** 팔로우: 타인 펫 명의 INSERT 거부(guardian 검증), 자기 팔로우 거부, 카운터 증감, 맞팔 판정 / 좋아요: 같은 계정 두 펫으로 2회 시도 → 2번째 거부
- [ ] **(02 확장)** 동시 미션 완료 → 기록 1·포인트 1회·**XP 1회**, undo → XP 반대 원장, 재완료 → 신규 적립(원장 정합)
- [ ] 챌린지: 기간 외 참가 `CHALLENGE_CLOSED`, 재참가 멱등(XP 재지급 없음), 비참가 펫의 챌린지 태그 게시 거부
- [ ] For You: 차단한 보호자의 게시물 미노출, featured·공식 부스트 순서, keyset 중복·누락 없음
- [ ] 스트릭: 어제+오늘 완료=2, 하루 공백=1로 리셋, 가족이 완료해도 유지, 타임존 경계(23:50/00:10)
- [ ] 영상: 위치 atom 포함 MP4 → `VIDEO_REJECTED`, 61초·61MB 거부, 정상본 저장+poster 생성
- [ ] **(승계)** 오프라인 재동기화(흐름 06)·EXIF·T1 숨김·계정 삭제 — 기존 시나리오 회귀

### 8.3 Maestro E2E 개정 계획

| 흐름 | 처리 |
|---|---|
| 01 온보딩 | 갱신 — handle·아바타 단계, Ready 분기, 초기 탭 홈 |
| 02 미션 완료·취소 | 갱신 — 문구·XP 토스트·스트릭 assert 추가 |
| 03~05 (피드·동의·계정) | 갱신 — TAB_TEST_IDS·주체 표기 |
| 06 오프라인 재동기화 (Android) | 유지 — 엔진 무수정이므로 문구만 |
| 07 팔로우→팔로잉 피드 ★ | 신규 |
| 08 챌린지 참가→인증 ★ | 신규 |
| 09 숏폼 업로드·재생 ★ | 신규 (실기기 QA 병행) |

전환 기간 CI: P2 완료까지 구 flow 스킵 태그, P2에서 01~06 갱신 후 재활성.

---

## 9. Clean Architecture (v0.1 승계 + 신규 배치)

레이어 구조·의존 방향·ESLint boundary 불변. **추가 규칙: 서비스는 petId 명시 인자(컨텍스트 참조 금지)**.

| Component | Layer | Location |
|-----------|-------|----------|
| `HomeScreen`·`ShortsScreen`·`DiscoverScreen`·`PetPublicProfileScreen` | Presentation | `features/{feed,shorts,discover,pets}/screens` |
| `ActivePetProvider` / `useActivePet` | Presentation(컨텍스트) | `features/pets/active-pet-context.tsx` |
| `followService`·`challengeService`·`shortsService`·`xpService`·`discoverService` | Application | `features/*/services/*.ts` (Result 규약) |
| `levelForXp(xp)` 매핑·handle 제안 규칙 | Domain | `domain/xp-levels.ts`, `domain/pet-handle.ts` |
| 영상 재인코딩 래퍼 | Infrastructure | `lib/video-transcode.ts` |

---

## 10. 계측 이벤트 태소노미 v2 (PRD 25.1)

기존 19종 유지 + 신규. 공통 속성 `pet_id?`, `app_version`, `locale`, `env`(preview/production
분리 축 — Act-5에서 추가, Sentry는 `environment` 태그로 동일 분리).

**관계 형성 퍼널(핵심 KPI)**: `pet_created` → `post_created` → `first_reaction_received` → `follow_created` → `challenge_joined` → (D7 재방문은 PostHog 기본 리텐션)

신규 이벤트 (Act-5 구현 확정 — 코드가 정본):
- 클라 발행: `follow_created`/`follow_removed`(direction 속성 대신 이벤트 분리로 확정),
  `challenge_joined{challenge_slug}`, `challenge_post_created{challenge_id}`,
  `short_uploaded{duration}`, `short_viewed{post_id, watched_ms}`(이탈 시점 발행),
  `invite_shared`/`invite_claimed`(구 invite_link_created/converted에서 개명),
  `xp_granted{source, amount}`, `badge_granted{badge_code}`, `active_pet_switched`,
  `handle_check{available}`
- 서버 발행: `first_reaction_received{post_id, reaction, pet_id}` — 받는 쪽 클라가 관찰
  불가하므로 0025 트리거(pg_net)가 발행, 키는 `analytics_config`(RLS 차단) /
  `share_card_opened{kind, target}` — og-card EF가 렌더 시 발행

---

## 11. Implementation Guide

### 11.1 File Structure (v2.0 델타)

```
apps/mobile/src/
├── features/
│   ├── pets/          # +active-pet-context.tsx, PetPublicProfileScreen, 프로필 편집
│   ├── routines/      # 미션 재포장 (파일명 유지 — routine-service 등 내부명 불변)
│   ├── feed/          # HomeScreen(구 FeedScreen 개편), listForYou/listFollowing
│   ├── follow/        # ★ follow-service
│   ├── challenges/    # ★ challenge-service, 캐러셀·상세
│   ├── shorts/        # ★ ShortsScreen, shorts-service
│   ├── discover/      # ★ DiscoverScreen, discover-service
│   ├── xp/            # ★ xp-service (레벨·배지·스트릭 조회)
│   └── (auth·points·settings — 유지)
├── domain/            # +xp-levels.ts, pet-handle.ts
└── lib/               # +video-transcode.ts
supabase/
├── migrations/        # +0013~0020
├── functions/         # +video-ingest, og-card
└── tests/             # 01·02·03 갱신 + 08·09 신규
pawcket_landing_web/   # +AASA, assetlinks.json, /p/·/@ 라우팅(og-card 연결)
```

### 11.2 Implementation Order (전환 Phase — Plan §2.1, PRD §28)

1. [ ] **P1 스키마**: 0013→0014→0015 + pgTAP(01·03 갱신, 08·09 신규) → 로컬 green → preview 적용
2. [ ] **P2 앱 코어**: 활성 펫 컨텍스트 → create_pet v2 연동 온보딩 → 5탭 골격(초기 탭 홈) → 프로필 개편(공개 프로필+보호자 설정 시트) → feed/pet-service pet 축 전환 + follow-service → Maestro 01~06 갱신
3. [ ] **P3 홈**: 0018 → HomeScreen(세그먼트) → 팔로잉 피드 pet 축 → For You 연결
4. [ ] **P4 게임화** (P3와 병행 가능): 0016 → complete/undo v2 → 오늘 탭 재포장(스트릭·XP 토스트) → pgTAP 02 확장
5. [ ] **P5 챌린지**: 0017 → join_challenge → 홈 캐러셀 → DiscoverScreen → 0020 시드
6. [ ] **P6 숏폼** (P3~P5와 병행 가능): 0019 → video-ingest(위치 atom 테스트 먼저) → 클라 재인코딩 → ShortsScreen
7. [ ] **P7 공유·런치**: og-card → universal link(랜딩웹) → 초대·Founding 배지 → **production 0013~0020 일괄 적용+시드** → E2E 전 흐름 → analysis v2.0 baseline 산정 → DoD 판정(Plan §4.1)

### 11.3 착수 전 확정 사항

- 활성 펫: React Context + AsyncStorage (zustand 미도입 — v0.1의 "Zustand 확정"을 **폐기 정정**: 실제 코드는 서버 상태 TanStack Query 단독이었고 zustand 사용처 0)
- XP undo: 음수 정정 원장 (제재성 감점 아님 — §3.2 0016 주석)
- 챌린지 완주 판정: V1은 **운영 수동 판정 또는 단순 조건(기간 내 태그 게시물 N개)** — criteria jsonb에 정의, 자동화는 후속
- 숏폼 음소거 기본 시작, 영상 서버 재인코딩 없음(검증만)
- For You 가중치는 함수 내 상수로 시작 — 튜닝은 마이그레이션 단위

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 2.0 | 2026-08-13 | **Animal SNS 전환 설계** — 전환 마이그레이션 0013~0020 DDL(펫 프로필 승격·follows pet↔pet·콘텐츠 주체 전환·XP/배지/스트릭·챌린지·For You·숏폼·시드), RPC v2·신규 7종+EF 2종, 5탭 화면·재사용 매핑, 활성 펫 컨텍스트 규칙, 에러 코드 3종 추가, pgTAP·Maestro 개정 계획, 태소노미 v2(관계 형성 퍼널). v0.1의 게이트 1 설계(§3 원 DDL·상태 머신·EXIF 파이프라인)는 구현 완료 상태로 승계 | baedeul + Claude (메인 세션) |
| 0.1 | 2026-08-06 | Initial draft — 게이트 1 스키마·상태 머신·파이프라인 설계 | baedeul |
