# Pawcket Design Document

> **Summary**: 게이트 1′(Animal SNS V1) 기술 설계 — pet↔pet 소셜 그래프 전환, 펫 프로필 승격, For You 휴리스틱, XP·챌린지·스트릭, 숏폼 파이프라인. 게이트 1 구현(멱등 미션 엔진·오프라인 큐·EXIF 파이프라인) 위에 증축한다
>
> **Project**: Pawcket
> **Version**: 0.2.0
> **Author**: baedeul
> **Date**: 2026-08-23
> **Status**: Active (v2.1 — 리디자인·길동물 1급 프로필·이름 규약 반영)
> **Planning Doc**: [pawcket.plan.md](../../01-plan/features/pawcket.plan.md) (v2.0)
> **Baseline PRD**: [pawcket-PRD-v2.0.md](../../pawcket-PRD-v2.0.md) (v2.4 — 리디자인 v2.3·이름 규약 v2.4 포함)
> **Sibling Design**: [pawcket-care.design.md](pawcket-care.design.md) (길동물 스키마·RPC 정본 — 본 문서는 펫 앱 쪽 표기·컨텍스트 계약만 기술)
>
> **v2.1 개정 범위**: v2.0 내용은 전부 보존한다. 2026-08-16 분석 이후 구현된 것(리디자인 P0~P6·후속, 길동물 1급 프로필·0031/0032 이름 규약, 게시물 수정·삭제·미션 인증 게시물, 조회 실패 규약, E2E 13흐름·pgTAP 17~21)을 §3.5·§4.1·§5.2.1·§5.5~§5.7·§6.4·§8.4·§11.4로 **추가**해 이후 갭 분석의 기준선으로 삼는다. 모든 명세는 코드 경로를 병기한다.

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
 → Storage 저장 → `{storage_path, duration_seconds}` 반환 → 클라가 커버 프레임을 media-ingest로 올려 poster_path 확보
 → `create_post` RPC(0039)가 posts(kind='short') + post_media(media_type='video', poster_path)를 한 트랜잭션으로 생성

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
-- get_streak(p_pet_id, p_as_of timestamptz default now()) returns int: p_as_of(보호자
--   타임존 환산) 기준으로 역방향 "하루 1개 이상 완료" 연속일 수. p_as_of 당일 미완료면
--   전날까지의 연속으로 계산(오늘은 유예). stable sql function — 가족 중 누가 완료해도
--   유지(펫 단위). p_as_of는 0033에서 추가 — 기존 (uuid) 시그니처는 DROP하고 default 인자로
--   기존 호출(`rpc('get_streak', { p_pet_id })`)을 그대로 통과시킨다(오버로드 모호성 회피).

-- complete_routine v2: 기존 로직 끝에 XP append 추가 — 시그니처·멱등키·슬롯 유니크 불변
-- complete_routine v3 (0038, 2026-09-12 외부 점검 #13): 멱등키 흡수 뒤 입력 검증 — 루틴이 p_pet_id 소속(FORBIDDEN)·
--   active(INVALID_TRANSITION)·slot_key가 스킴 정의 안('daily' | 'per_time:HH:mm' ∈ slots, FORBIDDEN)·
--   slot_date가 current_date(UTC) ±3일(FORBIDDEN). 창은 클라 계측 queue_item_dropped 분포로 조정한다.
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
  add column poster_path      text;            -- 목록 썸네일 — 클라 편집 화면이 뽑은 프레임을 media-ingest로 올린 커버 (§5.6.9)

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
| posts (UPDATE, 0043) | 작성자 본인 | `posts_guard_client_update` BEFORE UPDATE: `current_user='authenticated'`(PostgREST 직접)에서 like_count·comment_count·featured 변경과 hidden_pending/removed → 재공개를 거부(P0001/FORBIDDEN, 삭제는 허용). definer 트리거·RPC·service_role은 통과. `posts_counters_nonneg` 체크 (#1·#2, pgTAP 31) |
| posts/comments SELECT · comments/likes INSERT (0043) | 차단 양방향 | `is_blocked_either(a,b)`·`post_author_blocked(post_id)` definer 헬퍼로 판정 — blocks RLS는 본인 행만 보여 정책 안 NOT EXISTS가 한 방향만 걸렸고, 정책 서브쿼리는 RLS를 타서 차단된 글을 못 봤다 (#3). 차단당한 사실은 비노출 유지 |
| 사용자 데이터 14테이블 INSERT (0043) | 가입 완료 필요 | `require_profile` BEFORE INSERT — auth.uid() 세션에 profiles 행이 없으면 P0001/CONSENT_REQUIRED (pets·pet_guardians·posts·comments·likes·saves·follows·community_animals·animal_sightings·animal_contributors·routine_logs·challenge_participants·reports·pet_invites). RPC 재정의 없이 강제 (#4) |
| profiles (UPDATE) | 본인 행만 (`user_id = auth.uid()`) | 0041: 옛 WITH CHECK의 자기 서브쿼리(42P17 재귀) 제거, 생년월일 불변은 `profiles_birthdate_immutable` 트리거(P0001/FORBIDDEN)가 강제 (pgTAP 30) |
| profiles.timezone | — | `profiles_timezone_check` 트리거(0039)가 INSERT/UPDATE에서 IANA 이름만 허용 → `INVALID_TIMEZONE`. `due_notifications`는 `local_time_safe()`로 깨진 값을 UTC 대체해 한 행이 전체를 못 죽인다 (#22) |
| reports | reporter 본인 INSERT/SELECT | INSERT 정책 `status='open' and resolved_at is null` + triage 트리거가 status/resolved_at/created_at을 강제 (0039, #32) |
| pet_xp_ledger | guardian만 (합계는 pet_level 공개) | **클라이언트 쓰기 금지** — RPC만. 유니크키는 `(pet_id, source_type, source_id, reason)` (0037 — 펫이 달라도 같은 챌린지 원천이라 두 번째 펫 XP가 사라지던 #17 수정, 소급 적립 포함) |
| badges / pet_badges | 공개 | service role·RPC만 |
| challenges | 공개(draft 제외) | service role만 |
| challenge_participants | 공개 | join_challenge RPC만 |
| pet_public_profiles(뷰) | authenticated 전체 | — (읽기 전용) |
| 기존(guardians·routines·logs·points·consents 등) | v0.1 승계 — 변경 없음 | 〃 |

### 3.5 길동물 1급 프로필 — 개인 별명·공용 이름 규약 (v2.1, 마이그레이션 0031·0032)

길동물(`community_animals`) 스키마·RPC 본체는 [pawcket-care.design.md](pawcket-care.design.md) §1~§3이 정본이다. 본 절은 **펫 앱이 지켜야 하는 이름 축 분리·표기·캐시 계약**만 고정한다 (중복 기술 금지). 제품 결정(PRD v2.4): 공용 이름은 자동 ID(handle)이고 Wiki 제안으로만 바뀐다 / 발견자가 적은 이름은 그 사람만 보는 개인 별명이다.

#### 3.5.1 0031_animal_aliases — 개인 별명 (`supabase/migrations/00000000000031_animal_aliases.sql`)

```sql
create table public.animal_aliases (
  user_id    uuid not null references auth.users(id) on delete cascade,
  animal_id  uuid not null references public.community_animals(id) on delete cascade,
  alias      text not null check (char_length(alias) between 1 and 30),
  updated_at timestamptz not null default now(),
  primary key (user_id, animal_id)
);
-- RLS animal_aliases_own (for all): using user_id = auth.uid()
--   with check user_id = auth.uid() and is_caretaker(animal_id)   -- 쓰기는 기록한 적 있는 아이에게만
--   using에는 is_caretaker를 걸지 않는다 — 자격을 잃어도 내 별명 행은 내 것(삭제 가능)
-- grant select,insert,update,delete to authenticated / revoke all from anon
-- 같은 파일: posts_animal_feed_lock BEFORE UPDATE 트리거 — community_animal 주체 게시물의
--   body·kind·challenge_id·featured는 작성자 본인도 불변(FORBIDDEN). status 전이(soft delete)·service_role은 통과
```

- contributors에 컬럼을 얹지 않는 이유: contributors select 정책이 "서클 안 공개"라 별명이 같은 서클에 샌다. 별명은 개인 데이터 — 행 격리 테이블이 맞다.

#### 3.5.2 0032_animal_name_is_handle — 공용 이름 = 자동 ID (`…/00000000000032_animal_name_is_handle.sql`)

| 함수 | 변경(재정의는 교체 — 0026·0029 본문을 옮기고 해당 줄만 수정) |
|---|---|
| `register_community_animal(p_name, p_species, p_lat, p_lng, p_idempotency_key, p_reviewed_ids, p_dog_report_ack, p_handle, p_sex, p_neutered, p_features_text, p_area_label, p_note, p_media_paths)` | ① `v_handle` = 지정 handle(형식 `^[a-z0-9_.]{3,30}$`, pets·community_animals 이중 검사 — `HANDLE_TAKEN`) 또는 `'animal_' + uuid 10자` ② **`insert … (handle, name, …) values (v_handle, v_handle, …)`** — 공용 이름 := handle ③ 첫 목격·원좌표·미디어·different 라벨은 기존 그대로 ④ **`v_alias := left(trim(coalesce(p_name,'')), 30)`; 비어 있지 않고 `lower(v_alias) <> v_handle`이면 등록자의 `animal_aliases` upsert**(충돌 시 alias·updated_at 갱신). 시그니처·멱등키·rate limit(`animal_register` 5/24h)·`DUPLICATE_REVIEW_REQUIRED`·dog `CONSENT_REQUIRED` 불변 |
| `due_notifications(p_window_minutes)` | `pet_name = coalesce(p.name, al.alias, a.name)` — `animal_aliases al on al.animal_id = a.id and al.user_id = ns.user_id` (수신자 본인의 별명 우선, 없으면 공용 이름). service_role 전용 grant 유지 |

환경 적용 상태: 로컬·preview(`yuowtahjkfzqhcgqluoi`)·production(`obvptavokimkssaxdmdf`) 모두 0032 적용 완료 (보고서 §2.2, 2026-08-23).

#### 3.5.3 표기 규칙 — 발견자는 어디서나 별명으로 본다

| 면 | 표기 | 코드 |
|---|---|---|
| 등록 폼 이름 칸 | placeholder `내가 부를 이름 (예: 삼색이) — 나만 보여요` → `p_name` → 내 별명 | `features/care/screens/RegisterAnimalScreen.tsx` (`register-name`) |
| 발견 탭 지도 핀 | 마커 title·접근성 라벨 `{display_name} 프로필 보기` — `display_name = 내 별명 ?? 공용 이름` | `features/care/components/AnimalMapSection.tsx` (`animal-pin-{handle}`) |
| 공동 프로필 헤더 | `{🐈/🐕} {별명 ?? 공용 이름}` + 별명이 있고 공용 이름과 다르면 ` · 공용 이름 {name}` 병기. 돌봄 탭 제목 `오늘의 {별명 ?? 이름}`. 정보 탭 "내 별명" 행(`animal-info-alias`, 시트 부제 "나에게만 보이는 이름이에요. 바로 반영되고, 공용 이름은 바뀌지 않아요.") | `features/care/screens/AnimalProfileScreen.tsx` |
| 우상단 스위처 길동물 행 | 표시명 `display_name`, 라벨 `${alias} (공용 이름 ${name})(으)로 전환` / 별명 없으면 `${name}(으)로 전환` | `features/pets/components/GlobalPetSwitcher.tsx` (`cared-animal-{handle}`) |
| 프로필 탭 길동물 변형 | 이름 `display_name`(+` ✔` is_verified), `@handle`, 메타 `길고양이/길강아지 · {area_label} · 공용 이름 {name}`(별명 있을 때만 마지막 항) | `features/pets/screens/ProfileScreen.tsx` `AnimalHeader` (`profile-animal-name`) |
| 돌봄 알림 | `due_notifications.pet_name` = 펫 이름 → 내 별명 → 공용 이름 | 0032 |
| 공용 이름 변경 | Wiki 제안 `propose_animal_info_edit('name', …)`만 — 개인 축과 공용 축을 섞지 않는다 | pawcket-care.design §2 |

#### 3.5.4 조회 API·캐시 무효화 규칙 (`features/care/services/care-service.ts`)

| 항목 | 계약 |
|---|---|
| `listAliasMap()` (내부) | `animal_aliases.select('animal_id, alias')` — RLS가 내 행만 돌려준다. 실패 시 빈 맵(표기는 공용 이름 폴백) |
| `listNearby(coords, radiusM=1500)` → `NearbyAnimal[]` | `find_nearby_animal_candidates` RPC(원좌표는 서버 셀 스냅) + `community_animal_cards` + 별명 맵 → `display_name: aliases.get(id) ?? card.name`, `approx_distance_m` |
| `listMyCaredAnimals()` → `CaredAnimal[]` | `animal_contributors`(내 행 명시 필터) → `community_animal_cards` + `animal_aliases`(내 행) → `{…card, alias, display_name: alias ?? name, tier}` |
| `getAlias(animalId)` / `setAlias(subjectRef, alias)` / `clearAlias(animalId)` | 1~30자 trim, upsert `(user_id, animal_id)`, 계측 `animal_alias_set` |
| react-query 키 | `['my-cared-animals']`(스위처·프로필 탭, `retry: 2`) / `['care-nearby', lat, lng]`(발견, `retry: 3`) / `['animal-alias', animalId]` |
| 무효화 | **등록 완료(`onRegistered`)·"같은 동물이에요" 목격 확인(`confirmSighting`)·돌봄 기록(`logCare` 성공)·별명 설정/삭제 → `my-cared-animals`** (등록자·기록자는 contributor가 되므로 스위처에 바로 별명으로 떠야 한다 — 무효화 없이는 앱 재시작까지 안 보였다) / 등록·목격·돌봄 기록·위치 동의 완료 → `care-nearby` / 별명 변경 → `animal-alias` |

---

## 4. API Specification (v2.0 변경·신규분)

기존 RPC 9종은 유지하되 2종을 v2로 확장한다. 기본 CRUD는 PostgREST+RLS.

| 유형 | 이름 | 역할 | 비고 |
|------|------|------|------|
| RPC v2 | `create_pet(name, species, handle, breed?, bio?, avatar_path?)` | 기존(owner 등록+루틴 시드) + 프로필 필드. handle 충돌 시 `HANDLE_TAKEN` | 시그니처 확장 — 기존 호출부 동시 수정 |
| RPC v2 | `complete_routine(...)` / `undo_routine(...)` | 기존 로직 + XP 원장 append(동일 트랜잭션) | **시그니처·멱등키 불변** — 오프라인 큐 무수정 |
| 재정의 (0043) | `get_sighting_coords(p_sighting_id)` | 0026 본문 + 동물 상태 검사 — suspended면 `ANIMAL_SUSPENDED`, 종결이면 `ANIMAL_NOT_ACTIVE` (본인·trusted 무관, #5) | 공개면 마스킹(0027)과 같은 규칙 |
| 신규 (0040) | `set_care_reminder(p_animal_id, p_fire_time time)` | 길동물 돌봄 알림 DELETE+INSERT를 한 트랜잭션으로 (invoker, notif_own 정책 적용; null이면 해제) (pgTAP 29) | 클라 `careService.setCareReminder/clearCareReminder`가 사용 (#20) |
| 신규 (0039) | `create_post(p_pet_id, p_body, p_kind, p_challenge_id, p_media jsonb)` → uuid | posts + post_media 한 트랜잭션, **security invoker**라 기존 INSERT 정책이 그대로 적용 (pgTAP 28) | 미디어가 정책에 걸리면 게시물도 롤백 (#27). 클라 `feedService.createPost`·`shortsService.upload`가 사용, 직접 INSERT 경로는 구버전 호환용으로 유지 |
| RPC v3 (0038) | `complete_routine(...)` | 루틴 소속·active·slot_key 정의·slot_date ±3일 검증 (pgTAP 27) | 거부는 hint 있는 오류 → 클라는 큐에 넣지 않고(온라인) / flush 시 폐기 + `queue_item_dropped` 계측 |
| RPC ★ | `join_challenge(challenge_id, pet_id)` | 참가 멱등 등록 + 참가 XP. 기간 위반 `CHALLENGE_CLOSED` | security definer |
| RPC ★ | `for_you_feed(pet_id, before?, limit?)` | 휴리스틱 점수 정렬 피드 (keyset) | **security invoker** — RLS 필터 상속 |
| RPC ★ | `get_streak(pet_id, as_of?)` | 연속 활동일 (서버 단일 소스). `as_of`는 0033 추가 — default `now()`, 기존 클라 호출 무수정 | stable |
| RPC ★ | `pet_level(pet_id)` | XP 합계 → 레벨 (공개 프로필용) | 합계만 노출 |
| RPC ★ | `check_handle(handle)` | 온보딩 중복 검사 (가용 여부만 반환) | rate limit 적용 |
| RPC ★ | `claim_badges(pet_id)` | 배지 판정·부여(멱등) — 미션 완료·팔로우 후 클라이언트 호출, 신규 부여 코드 반환 | Act-1 역동기화: 0016 신설·0017 재정의(challenge_finisher) |
| EF ★ | `video-ingest` | 영상 수신 → 크기(≤60MB)·길이(≤60s)·rate limit(5/h) 검증 → **MP4 위치 atom 바이너리 스캔(잔존 시 `VIDEO_REJECTED`)** → Storage 저장 | media-ingest 골격 복제. ffmpeg 불사용. **Act-1 역동기화: poster 추출은 서버 미구현(디코딩 없이 불가) — 클라이언트가 첫 프레임 또는 media-ingest 이미지로 poster_path를 채우는 사양으로 확정** |
| EF ★ | `og-card` | `/p/{post_id}`·`/@{handle}` → OG 태그 HTML (공개 뷰 조회) | 미설치 스토어 / 설치 딥링크 |
| 유지 | `signup_complete`, `invite_guardian`, `accept_invite`, `transfer_pet`, `point_balance`, `delete_sole_guardian_pets`, `due_notifications`, media-ingest, account-delete, push-dispatch(응답 `{sent:0, would_send}` — 실제 발송 전까지 sent를 올리지 않는다, #18), video-ingest(`mp4.ts` 박스 워크: 최상위 ftyp → moov{mvhd, trak/mdia/hdlr 'vide'} + mdat — 길이는 moov 직속 mvhd만, 'vide' 트랙 필수, #31; 위치 탐지 `findLocationMetadata`: ©xyz·quicktime 키 + XMP/EXIF GPS(GPSLatitude·GPSLongitude·GPSCoordinates·exif:GPS·Iptc4xmpExt:Location*) 부분열 + moov/udta·trak/udta의 3GPP `loci`·xyz 박스, #6; `deno test supabase/functions/video-ingest/mp4_test.ts` 12건), account-delete(`media.ts`: 사용자 폴더를 1000개씩 끝까지 순회, list/remove 오류는 auth 삭제 **전에** 500으로 중단, keep_posts면 보존 게시물의 storage_path·poster_path와 남은 공동 펫 아바타는 제외, 100개씩 remove — #7·#8; `media_test.ts` 5건) | 변경 없음 | account-delete는 펫 소셜 자산 처리(§22.3) 동작 점검만 |

**에러 규약**: v0.1 승계(`raise exception ... hint = 'CODE'` → 클라 `result.ts` SERVER_CODES 매핑). 신규 코드는 §6.1.

### 4.1 v2.1 보강 — 게시물 수정·삭제(soft delete)·미션 인증 게시물·오류 문구·길동물 RPC 재정의

클라이언트 정본은 `apps/mobile/src/features/feed/services/feed-service.ts`(펫 게시물)와 `features/care/services/care-service.ts`(길동물). 수정·삭제는 별도 RPC 없이 PostgREST + 0015 정책으로 동작하고, **생성은 0039부터 `create_post` RPC(§4 표)** — posts + post_media 한 트랜잭션, invoker라 같은 INSERT 정책이 적용된다.

| 유형 | 이름 | 역할 | 비고 |
|------|------|------|------|
| PostgREST | `posts` UPDATE `status='deleted'` — `feedService.deletePost(postId)` | **소유자 soft delete**. 0015 `posts_update_own`: `using actor_user_id = auth.uid()` / `with check actor_user_id = auth.uid() and status in ('published','deleted')`. posts에 DELETE 정책이 없어 하드 삭제 경로 자체가 없다. 클라가 `.eq('actor_user_id', uid)`를 병기해 남의 글이면 RLS 에러 대신 0행 no-op | 진입점: `PostCard` 소유자 메뉴(`post-menu`, MenuAlt03 아이콘 → Alert "내 게시물" → 수정/삭제 → 2차 확인 "게시물을 삭제할까요? 피드에서 사라져요.") / `ShortsScreen` `short-menu`("내 영상"). 성공 시 `['feed']`·`['pet-posts']`·`['shorts']` 무효화. 계측 `post_deleted{post_id}`. Maestro 08 마지막 단계가 인증 게시물을 이 경로로 지운다(멱등 정리) |
| PostgREST | `posts` UPDATE `body` — `feedService.updatePostBody(postId, body)` | 소유자 본문 수정(펫 게시물만). 길동물 공동 피드 게시물은 0031 `posts_animal_feed_lock` 트리거가 서버에서 거부(`FORBIDDEN`)하고 UI 진입점도 없다 | `EditPostModal`(`edit-post-sheet`·`edit-post-input`·`edit-post-save`·`edit-post-cancel`). 계측 `post_edited` |
| RPC `create_post` (0039; 이전엔 PostgREST INSERT) | `kind='routine_proof'` — `feedService.createPost({ kind:'routine_proof', petId, body, photo?, challengeId? })` → `p_media`에 media-ingest 결과 | **미션 완료 인증 게시물**. `posts.kind` check는 0003 `('photo','routine_proof')` → 0019 재작성 `('photo','routine_proof','short')`. 오늘 탭 완료 시트 "오늘 기록하기" → `PostEditorScreen`(인증 모드: 제목 "미션 인증하기", 본문 프리필 `오늘의 미션 완료! 📸 ({미션명})`, 사진 안내 "인증샷을 추가해 주세요") → 게시 → `PublishSuccessScreen`(칩 "미션 인증샷 🐾") | 사진은 media-ingest 경유(EXIF 소거) — 기존 파이프라인. 계측 `post_created{kind, has_media, is_challenge_proof}` + `routine_proof_posted{routine_label}`(TodayScreen) |
| 오류 문구 | `createPost` `MEDIA_REJECTED` 한국어화 | 사진 읽기 실패 → `'사진을 읽지 못했어요.'` / media-ingest 실패 → `'사진을 올리지 못했어요. 잠시 뒤 다시 시도해 주세요.'` — SDK 원문("Edge Function returned a non-2xx status code")이 사용자에게 그대로 뜨던 결함 수정(care-service `uploadPhoto`와 동일 처리) | `reported()`로 Sentry 보고는 유지. 이외 PostgREST 오류는 `NETWORK` + 서버 message |
| RPC v2 | `register_community_animal(…)` | 0032 재정의 — 공용 이름 := handle, `p_name` → 등록자 별명 (§3.5.2) | 시그니처 불변 — 클라 `registerAnimal` 무수정 |
| RPC v2 | `due_notifications(p_window_minutes)` | 0032 — `pet_name` 수신자 별명 우선 (§3.5.2) | service_role 전용 |
| 서비스 | `careService.listNearby` / `listMyCaredAnimals` / `getAlias` / `setAlias` / `clearAlias` / `listAnimalPosts` | 길동물 표기·프로필 탭 데이터 (§3.5.4) | Result 규약·subjectRef 시그니처 유지 |
| 서비스 | `feedService.listFollowing(activePetId, before?)` 개정 | **내 글 포함**(`author_pet_id in (활성 펫, 팔로잉…)` + `featured`), `kind <> 'short'`, `subject_type = 'pet'`(길동물 게시물은 발견 탭 전용 — featured 분기로 새는 것 차단), keyset `created_at`, PAGE_SIZE 20. 팔로잉 0이면 featured만(빈 화면 금지) | 단일 피드(§5.6 홈) 전반부 |
| 서비스 | `feedService.listForYou(activePetId, offset)` | 0023 오프셋 페이징 `for_you_feed(p_pet_id, p_before:null, p_limit:20, p_offset)` — 점수 정렬엔 created_at 커서가 성립하지 않아(pgTAP 14) 오프셋 + 화면 id dedupe | 단일 피드 후반부 |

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

#### 5.2.1 v2.1 보강 — 행위 주체(activePetId)와 표시 축(activeAnimalId) 분리 + 전역 스위처

`features/pets/active-pet-context.tsx` 계약 (2026-08-22 사용자 결정 — 길동물도 펫처럼 "전환"되지만 전환되는 것은 **보이는 프로필**뿐이다):

| 필드 | 의미 | persist 키 (expo-sqlite KV `authStorage` 재사용 — AsyncStorage 미도입, dev-client 네이티브 의존성 보호) | 소비자 |
|---|---|---|---|
| `activePetId` | **서버 행위 주체** — `pets.id`로 게시·좋아요·댓글·팔로우·챌린지·미션에 그대로 전달된다. 길동물 id를 담을 수 없다 | `pawcket-active-pet-id` | 약 10개 화면·서비스 호출부 |
| `activeAnimalId` | 우상단 스위처에서 고른 길동물 — **프로필 탭 표시·스위처 FAB 아바타만** 이 축을 따른다. 행위 주체는 여전히 마지막 활성 펫(공동 기록은 공동 프로필의 작성창) | `pawcket-active-animal-id` | `ProfileScreen`, `GlobalPetSwitcher` |
| `hydrated` | 두 키를 **모두** 로드한 뒤 true — 한 키만 먼저 반영되면 프로필 탭이 펫→길동물로 깜빡인다 | — | 화면은 hydrated 전 첫 펫 fallback을 쓰지 않는다 |

규칙: `setActivePetId(id)`는 `activeAnimalId`를 null로 지우고 animal 키를 삭제한다(명시적 펫 선택 = 프로필도 그 펫) + `active_pet_switched` 계측·`setAnalyticsPetId`. `setActiveAnimalId(id)`는 `active_animal_switched` 계측. 저장 완료를 기다리지 않는다(UI 즉시 전환).

`GlobalPetSwitcher` (`features/pets/components/GlobalPetSwitcher.tsx`, `app/navigation.tsx` `MainTabs`가 탭 네비게이터 **위** 루트에 배치):

| 요소 | 명세 |
|---|---|
| FAB | `testID="global-pet-switcher"`, `accessibilityLabel` = `` `활성 펫 전환 — 지금은 ${activeAnimal?.display_name ?? active.name}` ``, `top: insets.top + 8`, `right: 16`, 40×40. 길동물 선택 중이면 점선 primary 테두리 + 종 이모지(🐈/🐕), 아니면 펫 아바타(없으면 이름 첫 글자) |
| 시트 | **Modal이 아니라 절대 배치 오버레이**(`testID="pet-switcher-overlay"`, zIndex 30) — Modal을 닫은 직후 다른 Modal(공동 프로필 등)을 열면 iOS가 화면엔 그리지만 접근성 트리가 비는 UIKit 문제(E2E 흐름 14 + 수동 재현). 백드롭 Pressable은 `accessible={false}`(행 병합 방지). 제목 "누구로 활동할까요?" |
| 펫 행 | `testID="pet-switch-{id}"`, 라벨 `${name}(으)로 전환`, ✓는 `activeAnimalId == null && id === active.id`일 때만(✓는 항상 하나) |
| 길동물 행 | 푸터 "돌보는 길동물" 아래, `testID="cared-animal-{handle}"`, 라벨 alias ? `${alias} (공용 이름 ${name})(으)로 전환` : `${name}(으)로 전환`, 표시명 `display_name`, 점선 아바타(내 소유가 아니라 돌보는 아이 표시), ✓는 `id === activeAnimalId` |
| 데이터 | `['pets']`(active만) + `['my-cared-animals']`(`retry: 2`, 실패 throw → 직전 데이터 유지 §6.4). cared 로딩 중엔 activeAnimal null → 펫으로 폴백 |
| 렌더 조건 | `hydrated && (active \|\| cared.length > 0)` — 온보딩·로딩 중 오버레이 금지. 펫 없이 길동물만 돌보는 사용자도 전환기가 보인다(#29, FAB는 🐾) |

### 5.3 온보딩 v2

3단계 구조·연령 게이트·동의 4종·세션 처리 유지. **2단계(Pet Setup) 확장**:
- handle: 이름 기반 자동 제안(`choco` → 중복 시 `choco_2`) + onEndEditing 시 가용성 확인(타자마다 호출하지 않음 — 30/h rate limit이 사유). 규칙 `^[a-z0-9_.]{3,30}$`. **0034 개정(2026-08-25)**: 조회는 `handle_status(p_handle, p_scope)` 단일 RPC — scope='profile'은 `profiles`, 'pet'은 `pets`+`community_animals` 네임스페이스를 보고(프로필 힌트가 펫 네임스페이스만 보던 거짓 안내 교정), 중복이면 서버가 가용 확인한 추천안 최대 3개를 동봉한다. UI는 팝업 대신 인라인: "이미 사용 중인 아이디예요" + 추천 칩(`@…`) 탭 = 즉시 반영 → "사용할 수 있는 아이디예요" 전환, 입력값은 지우지 않는다(`handle-taken-hint`·`handle-suggest-*`). `signup_complete`는 형식 사전 검증 + unique 위반 → HANDLE_TAKEN 변환으로 서버 원문이 화면에 새지 않고, OTP·소셜 오류 문구도 전부 원문·원시 코드 미노출(친화 문구 + cause는 Sentry, 계정 유무 비노출 중립 문구)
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

### 5.5 리디자인 v2.3 (2026-08-22, P0~P6) — 토큰·프리미티브·화면 골격

PRD v2.3 전면 리디자인(시안 15장: 크림 배경·딥그린·코랄·민트 서피스·라운드 24 카드·부드러운 그림자)의 구현 명세. 이전 Figma "PawCare MVP" 토큰 **이름은 유지**하고 값만 교체했다 — 디자인 변경은 `apps/mobile/src/theme.ts` 한 파일만 수정한다.

#### 5.5.1 디자인 토큰 (`apps/mobile/src/theme.ts`)

| 그룹 | 토큰 | 값 |
|---|---|---|
| 라이트 서피스 | `bg` / `card` / `cardSoft` / `cardBorder` / `cardDone` / `cardDoneBorder` / `surfaceGreen` / `checkIdle` | `#f8f2e7`(크림) / `#ffffff` / `#fdf9f2`(시트·헤더 카드) / `#eadfcf` / `#e3ede4`(완료 미션) / `#cfe0d2` / `#e3ede4` / `#f1ebe0` |
| 텍스트 | `textPrimary` / `textSecondary` / `textDisabled` | `#22302a` / `#7b776d` / `#a7a399` |
| 브랜드 그린 | `primary` / `primaryDeep` / `primarySoft` / `progressTrack` | `#2f6f59` / `#245a47` / `#d9e8de` / `#e6e0d4` |
| 코랄 액센트 | `coral` / `coralDeep` / `coralSoft` / `coralText` / `streakBg` / `streakText` | `#ef7e69` / `#d9654f` / `#fbe1d9`(칩·아이콘 배경·선택 테두리) / `#c9553f` / `#fff1d2` / `#8c641a` |
| 다크(숏폼 오버레이) | `dark` / `darkCard` / `darkTextSub` / `reelSubtext` / `reelMusic` / `creamOverlay` | `#111714` / `#1d2521` / `#cfd5d1` / `#d2d8d4` / `#eee9df` / `rgba(247,244,238,0.96)` |
| 탭바 | `tabBar` / `tabActiveBg` / `tabInactive` / `tabBorder` | `#fbf7ef` / `#e3ede4` / `#8c8a82` / `#eadfcf` |
| `radius` | `card` 20 · `cardLg` 24 · `pill` 999 · `check` 15 · `tab` 18 | |
| `shadow` | `card`(색 `#5b4630`, opacity .08, radius 14, y 6, elevation 3) · `float`(.18, 16, y 8, elevation 6) | |
| `fonts` | `NotoSansKR_400Regular` / `NotoSansKR_500Medium` / `NotoSansKR_700Bold` — `@expo-google-fonts/noto-sans-kr`, `App.tsx` `useFonts` 로드. **Android는 `fontWeight` 대신 weight별 `fontFamily`** — 반드시 토큰 사용 | |

#### 5.5.2 UI 프리미티브·공통 래퍼·제스처·아이콘

`components/ui.tsx`:

| 컴포넌트 | 규칙 |
|---|---|
| `Card` | 흰 라운드(`cardLg`) + padding 16 + `shadow.card`; `soft`면 크림 톤(`cardSoft`); `testID` |
| `PillButton` | `tone` primary/coral(흰 글자)·outline(primary 테두리 1.5)·soft(`surfaceGreen`), `small`, `icon`(SvgProps FC 18px), `disabled` opacity .55, `accessibilityRole="button"`, `accessibilityLabel`, `testID` |
| `Chip` | `tone` coral(`coralSoft`/글자 `coralText`)·green(`surfaceGreen`/`primaryDeep`); `selected`면 primary 배경+흰 글자 + `accessibilityState.selected`; `onPress` 없으면 비활성 |
| `SectionTitle` | 20 bold |
| `IconCircle` | 틴트 원(coral/green/neutral) 안 SVG, 기본 44, 아이콘 = size×0.5 |
| `BottomSheet` | RN `Modal transparent animationType="slide"` · 백드롭 `rgba(34,48,42,0.35)` Pressable **`accessible={false}`**(시트 내용이 하나의 접근성 요소로 병합되지 않게) · 시트 `cardSoft`, 상단 라운드 28, 핸들 44×5, `paddingBottom = insets.bottom + 16` |
| `ScreenHeader` | ←(`IcArrowLeft` 24, 라벨 "뒤로", `backTestID`, hitSlop 10) · 중앙 제목 18 bold 1줄 · 우측 `right` 액션, 양측 폭 64 |

- **`Screen`** (`components/Screen.tsx`): 화면 루트. 네이티브 SafeAreaView가 아니라 **`useSafeAreaInsets`** 값으로 `paddingTop = insets.top + 6`(경계에 딱 붙으면 노치·다이내믹 아일랜드에 걸림 — 실기 QA) — RN Modal 안에서는 SafeAreaView가 인셋을 못 받아 헤더가 상태바 밑에 깔렸다(실기 "노치 겹침" + E2E 흐름 08·09의 헤더 탭이 상태바에 떨어져 무효). `withBottom`(모달)·`backdrop`(기본 on — 지도·영상은 off)·`testID`. 배경 `colors.bg`.
- **`PawBackdrop`** (`components/PawBackdrop.tsx`): 발자국 워터마크 4개(`IcPaw`, opacity .045, `pointerEvents="none"`).
- **`SwipeBack`** (`components/SwipeBack.tsx`): native-stack이 없어 iOS 뒤로 스와이프가 없다. 자식 ScrollView/FlatList가 터치를 먼저 가져가므로 **왼쪽 가장자리 20pt 스트립**(absolute, zIndex 50)을 위에 얹어 거기서 시작한 터치를 선점(`onStartShouldSetPanResponder`·`onMoveShouldSetPanResponder` true, `onPanResponderTerminationRequest` false). 릴리스 시 `dx > 80 && |dy| < 80` → `onBack`. 적용: `CommentsModal`·`PetPublicProfileModal`·`PostEditorScreen`·`ChallengeListScreen`·`ChallengeDetailModal`·`AnimalProfileScreen`·홈 검색 모달·프로필 편집/보호자 설정/알림 설정 모달.
- **아이콘 배럴** (`components/icons.ts`): `react-native-svg` 렌더, `currentColor` 틴팅. 탭바·레일 구세트(Figma 20:21) + `MenuIcon`(MenuAlt03 — 소유자 메뉴)·`SearchIcon` + 2026-08-22 리디자인 세트 `Ic*` 33종(`assets/icons/ic-*.svg`, 아웃라인 1.8: Home·Calendar·Play·Person·Bookmark·Bell·Gear·Camera·Video·Pencil·ChevronRight·ChevronDown·ArrowLeft·Hash·Trophy·PinOff·Send·Flag·Plus·Check·Close·Filter·Shield·Link·Users·Image·Heart·HeartFilled·Comment·Share·Paw·Fire·Xp).
- **탭바** (`app/navigation.tsx`): 아이콘 홈 `IcHome`·오늘 `IcCalendar`·숏폼 `IcPlay`·발견 `SearchIcon`·프로필 `IcPerson`; `tabBarStyle` 배경 `tabBar`, 상단 보더 `tabBorder`, 높이 84, paddingTop 8; 활성 아이콘은 44×30 필(`tabActiveBg`) + `primary`, 비활성 `tabInactive`; 라벨 11 medium. `TAB_TEST_IDS`(`tab-home`·`tab-today`·`tab-shorts`·`tab-discover`·`tab-profile`)·`headerShown:false`·초기 탭 홈(온보딩 Ready "첫 미션" 분기는 오늘) 불변. `GlobalPetSwitcher`가 네비게이터 위에 선다.

### 5.6 화면별 명세 (리디자인 후 — 코드가 정본)

#### 5.6.1 홈 `FeedScreen` (`features/feed/screens/FeedScreen.tsx`)

- **단일 피드**: `useInfiniteQuery(['feed', activePetId])` — 1단계 `following`(`listFollowing`, keyset `before`, 페이지가 20 미만이면 종료) → 2단계 `foryou`(`listForYou`, offset 누적) → 화면이 `id`로 dedupe(페이지 사이 새 글 유입 중복). 당겨서 새로고침은 `resetQueries(['feed'])` + likes·saves 무효화. 세그먼트 UI 없음(v2.0 §5.1의 "For You/팔로잉 세그먼트"는 단일 피드로 대체 — c5886a7).
- **헤더**: 돋보기 `home-search`(라벨 "펫·챌린지 검색") → 검색 Modal(`PetChallengeSection`, `ScreenHeader` "검색" back `home-search-close`; 추천 검색어 칩 산책·강아지·고양이·챌린지, 필터 칩 전체/챌린지/펫, `discover-search-input`, Founding 섹션 `discover-founding`, 펫 행 라벨 `{name} 프로필 보기`) · 인사말 `home-greeting` `안녕, {활성 펫}!`(펫 없으면 "안녕하세요!") · "진행 중인 챌린지" + `home-challenges-all` "모두 보기 ›" → `ChallengeListScreen`(`challenge-list`, back `challenge-list-back`, 세로 FlatList `ChallengeCard`, 빈 문구 "진행 중인 챌린지가 없어요. 곧 열려요!") · 가로 캐러셀 `ChallengeCard compact`(`challenge-join-{slug}` "참가하기"/"참가 중 ✓", 카드 탭 → `ChallengeDetailModal`).
- **`PostCard`**: 작성자 탭 → `PetPublicProfileModal`; 좋아요(라벨 `좋아요 N`)·댓글(`댓글 N`)·저장·`post-share` → `ShareSheet`·`post-report` → `ReportSheet`·소유자 `post-menu`(isOwn = `actor_user_id === authUid`) → Alert "내 게시물" → 수정(`EditPostModal`)/삭제(2차 확인). 본문 탭 → `CommentsModal`(게시물 상세형). 펫 없음 가드 `requirePet()` Alert "반려동물을 먼저 등록해 주세요".
- **작성 플로우**: `compose-fab`(코랄 64×64, 우하단, 라벨 "새 게시물") → `MediaSourceSheet`(`compose-sheet` "오늘의 순간을 남겨보세요", 타일 `compose-photo` 사진 선택 / `compose-video` 동영상 선택 / `compose-text` 기록만 남기기, 힌트 "사진·영상의 위치 정보는 올릴 때 지워져요", `compose-close`) → 사진: `pickPhoto` → `PostEditorScreen` / 동영상: `ImagePicker` videos ≤60s → `ShortUploadSheet`(§5.6.3) / 글만: `PostEditorScreen` 사진 없이.
- **`PostEditorScreen`** (`features/feed/compose/PostEditorScreen.tsx`, Modal+SwipeBack+`Screen withBottom testID="post-editor"`): `ScreenHeader` 제목 "게시물 만들기"(인증 모드 "미션 인증하기"), 우측 `composer-submit` "게시"/"게시 중…"; `composer-add-photo`("사진 추가 (선택)"/"인증샷을 추가해 주세요"); `composer-body-input`(placeholder "오늘의 순간을 공유해 보세요"/"오늘의 미션을 한 줄로 남겨보세요"); `composer-challenge-open` → `ChallengeSelectSheet`(`challenge-select-sheet` "챌린지에 연결하기", `challenge-select-search`, 행 `composer-challenge-{slug}`, `challenge-select-confirm`); `initial: ComposeInitial {kind, photoUri, body, challengeId}` → `createPost` → `onPosted({postId, kind, challengeTitle})`.
- **`PublishSuccessScreen`** (`publish-success`, Modal fade): "게시물이 등록되었어요!" + `{펫}의 오늘을 친구들과 나눴어요` + 칩 "게시 완료 🐾"/"미션 인증샷 🐾" (+ `{챌린지} 인증 완료`) + `publish-home` "홈으로"(outline) / `publish-view` "게시물 보기".
- **`ShareSheet`** (`share-sheet`): `share-send` 친구에게 보내기 · `share-link` 링크 복사(OS Share에 `https://pawcketapp.com/p/{id}`만 — 클립보드 네이티브 의존성 미추가) · `share-challenge` 챌린지에 공유 · `share-report` 신고하기(→ `ReportSheet`) + `share-save` "게시물 저장"/"저장 취소".
- **`ChallengeDetailModal`** (`challenge-detail`, back `challenge-detail-back`): 미참가 `challenge-detail-join` "참가하기" / 참가 후 `challenge-checkin` "오늘의 인증하기" + 타일 `challenge-checkin-photo`(사진으로 인증)·`challenge-checkin-text`(기록으로 인증) → `PostEditorScreen(challengeId 프리셋)`. 참가 성공 Alert "참가 완료! + 버튼으로 글을 쓸 때 '챌린지 연결'로 인증해 보세요."

#### 5.6.2 오늘 `TodayScreen` (`features/routines/screens/TodayScreen.tsx`, `components/RoutineCard.tsx`)

- **헤더**: 시간대 인사(`늦은 밤이에요`/`좋은 아침이에요`/`좋은 오후예요`/`좋은 저녁이에요`) + 스트릭 배지 `today-streak` `🔥 N일`(`get_streak` > 0일 때) + 오프라인 배지 `today-offline-badge` "오프라인 기록 N건 — 연결되면 자동 전송돼요"(큐 적재 시). 우상단 스위처 자리(`marginRight`) 비움.
- **펫 카드**(Pressable — 다두면 탭해서 펫 전환): 그린 띠 + 아바타 + `today-pet-name` + **세그먼트 진행바**(루틴 수만큼 7px 바 — 완료 `primary`, 다음 `coral`, 나머지 `progressTrack`; 끝 ✓ 원은 전부 완료 시 `coral`) + `오늘 미션 ` `today-progress` `{done} / {total} 완료`(다두 ` · 탭해서 전환`). testID가 붙는 Text는 중첩하지 않는다(iOS 라벨 병합으로 안쪽 testID 소실 — 흐름 01·02).
- **미션 그리드**: `FlatList numColumns={2}` `RoutineCard`(`routine-card-{index}`, `accessibilityRole="checkbox"`, `accessibilityState.checked`, 라벨 = 미션명): 완료 = 민트 카드(`cardDone`) + 그린 체크 원 / 미완료 = 흰 카드 + 코랄 테두리 1.5 + 코랄 링 + "+10"; 하단 "완료 · 탭해서 취소" / 시간 라벨 / "탭해서 완료". 낙관적 UI·오프라인 큐·가족 동시성·undo(24h)는 v0.1 엔진 그대로.
- **완료 시트** `proof-modal`(RN Modal, 하단 카드 — 완료마다 "오늘 기록하기/건너뛰기"를 묻는다, 2026-08-21 결정): 🎉 + 종 이모지 + `{미션} 미션 완료!` + `today-xp-toast`(+10 XP) "획득" — **별도 XP 토스트 없음**(게임화 실행 근거 assert가 여기 실린다) + `proof-confirm` "오늘 기록하기" → `PostEditorScreen`(`kind:'routine_proof'`, 본문 프리필) → `PublishSuccessScreen(isProof)` / `proof-skip` "건너뛰기". 표시 조건 `result.isNew && !result.offline` — **오프라인 큐 완료에는 팝업을 띄우지 않는다**(사진 업로드가 어차피 안 되고 기내 모드 연타를 팝업이 가로막는다). 신규 완료 후 `['streak']` 무효화 + `claimBadges` → 신규 배지 시 Alert "🏅 배지 획득!". 가족 선완료는 Alert "이미 완료됐어요".
- 인증 게시 후 `routine_proof_posted{routine_label}` 계측, `['feed']`·`['pet-posts', petId]` 무효화.

#### 5.6.3 숏폼 `ShortsScreen` + `ShortUploadSheet` (`features/shorts/`)

- 검은 컨테이너(`backdrop` 없음) `FlatList pagingEnabled snapToInterval={높이} decelerationRate="fast"`, `itemVisiblePercentThreshold 60` → `activeIndex`만 재생, 탭 이탈 시 `useIsFocused()`가 false가 되어 정지(점검 추가 위험 1). `expo-video` `useVideoPlayer`(기본 `muted=true`) · `short-video` 탭 → 음소거 토글(라벨 "소리 켜기/끄기"). 헤더 오버레이 "숏폼" + `short-upload` "영상 올리기"(ImagePicker videos, 우상단 스위처 자리 비움). 빈 상태 "아직 숏폼이 없어요. 우리 아이의 첫 순간을 영상으로 올려보세요!"
- **액션 레일**: `short-like`(라벨 `좋아요 N` — 카운트 포함, iOS 라벨 병합 규약) · `short-comments`(→ `CommentsModal` post 없이 댓글만) · `short-share`("이 영상 공유") · `short-report`("이 영상 신고") · 소유자 `short-menu`("내 영상 관리" → Alert "내 영상" → 삭제 = `feedService.deletePost`). 작성자 라벨 `{name} @{handle}`/"삭제된 프로필".
- **`ShortEditorScreen`**(2026-09-02 — 트림·커버·음소거, `short-editor`): 갤러리 선택 뒤 곧바로 열리는 전체화면 Modal(`PostEditorScreen` 골격: `SwipeBack`·`Screen`·`ScreenHeader "영상 편집"`, 우측 `short-editor-next` "다음"). 미리보기는 `expo-video`(탭으로 재생/정지, 선택 구간 안에서만 루프 — `timeUpdate`로 끝에 닿으면 시작으로). **구간**: 12칸 프레임 스트립(`react-native-video-trim getFrameAt` 저해상 JPEG, 순차 추출) 위에 시작/끝 핸들(`short-editor-trim-start/end`, 44×44 터치, `PanResponder`)·선택 테두리(`primary`)·플레이헤드. 규칙은 순수 함수 `src/domain/video-trim.ts`(vitest 14): 3초 ≤ 길이 ≤ 60초, 상한에서 **움직인 핸들이 멈춘다**(반대 핸들을 끌고 가지 않음), 라벨 "0:03 – 0:48 · 45초"(상한이면 `coralText` "(최대 60초)"). **커버**: 같은 스트립을 탭/드래그(`short-editor-cover-strip`)해 `coverMs` 선택(항상 구간 안으로 clamp, 좌측 44×56 미리보기). **소리**: `Chip` green `short-editor-mute`("소리 끄기"↔"소리 끔"), 미리보기 `player.muted` 연동. 출력은 `ShortDraft{sourceUri,durationMs,range,mute,coverMs}` — **이 화면은 파일을 만들지 않는다**(FFmpeg는 업로드 시점 1회). 갤러리 선택기의 `videoMaxDuration`은 제거(긴 원본도 골라 60초로 자른다). 3단계(선택→편집→시트)는 `ShortComposeFlow`(`useShortCompose` 훅 + 렌더)가 잇고, 편집 Modal이 닫힌 250ms 뒤 시트를 연다(순서형 Modal 규약). 홈 FAB·숏폼 탭 진입점 모두 이 흐름.
- **엔진**: `react-native-video-trim@8.2` — `src/lib/video-edit.ts`가 lazy import로 감싼다(`video-transcode.ts`와 같은 이유: 미포함 빌드 즉사 방지). `trimVideo`(정밀 트림 = 하드웨어 재인코딩, `removeAudio`로 음소거)·`extractFrame`·`probeDurationMs`·`discardTemp`. **FFmpeg-kit 관리자 포크(`ffmpeg-mobile-min`)를 번들해 앱 용량 +30~40MB** — 사용자 승인 결정(2026-09-02). 네이티브 의존이라 dev-client·EAS 재빌드 필수; `pod install`은 UTF-8 로케일이 아니면 오류 리포트 단계에서 Ruby가 죽는다(`LANG=en_US.UTF-8`).
- **`shortsService.upload({draft, petId, body, challengeId})`**: (0) `needsTrim || mute`일 때만 `trimVideo` → (1) `transcodeForShorts`(메타데이터 소거·720p — 기존 그대로, 편집이 없으면 인코딩 1회로 기존과 동일) → (2) `video-ingest`(기존 계약 무변경) → (2.5) 커버: 편집 결과 파일에서 `extractFrame(coverTimeInOutput, 720px JPEG)` → `media-ingest`(EXIF 소거) → `poster_path`; **커버 실패는 업로드를 막지 않는다**(null, `reported`) → (3) `posts` + `post_media(poster_path)` → `finally` 임시 파일 `discardTemp`. 트림 실패 문구 "영상을 자르지 못했어요. 구간을 조금 바꿔 다시 시도해 주세요."(원문 노출 금지 관례). **poster_path가 이제 채워진다**(§4 Act-1의 "클라이언트가 채운다" 사양 실현): `PostGridCell`은 커버 이미지 + ▶ 배지(없으면 기존 플레이스홀더), `ShortsScreen` 셀은 `readyToPlay` 전까지 커버를 깔아 첫 프레임 공백을 가린다.
- **`ShortUploadSheet`**(`BottomSheet` `short-upload-sheet`): `short-upload-body`(placeholder "영상에 한 줄을 더해보세요", `coralSoft`) · 참가 중 챌린지 `Chip` green `short-upload-challenge-{slug}`(없으면 "참가 중인 챌린지가 없어요") · "공개 설정 ▾" 표시(정적) · 상단 요약 `short-upload-summary`("0:45 · 잘라냄 · 소리 끔") · `short-upload-submit` "공유하기"/"업로드 중…" → `shortsService.upload({draft, petId, body, challengeId})`(편집 → 재인코딩 → `video-ingest` → 커버 → `posts kind='short'`, 위 항목) → 완료 시 `['shorts']`·`['pet-posts']` 무효화(홈 FAB 경로는 Alert "업로드 완료! 숏폼 탭에서 볼 수 있어요.").

#### 5.6.4 발견 `DiscoverScreen` (`features/discover/screens/DiscoverScreen.tsx` + `features/care/`)

- 제목 "발견" / 부제 "우리 동네의 새로운 친구들". 위치 순서 불변: 탭 최초 진입(lazy) → `useCareLocation`(사전 설명 → 법정 동의 `consents.location` → OS 권한 → 좌표). 동의 전엔 서버가 조회 거부(0030).
- **지도 카드**(라운드 28, `shadow.card`) `AnimalMapSection`(`care-map`, `rn-maps` `PROVIDER_DEFAULT`): 셀마다 `Circle`(중심 `cell_lat/lng`, `radiusMeters(radius_bucket)`, 그린 stroke .45 / fill .14) + **`WanderingMarker`**(`MarkerAnimated` + `AnimatedRegion` — 원 안을 배회: 경유점은 `scatterInCircle(`${animal.id}#${걸음}`)` 해시 파생 **결정적 경로**(모든 관찰자가 같은 좌표), WALK/PAUSE 리듬, 시작 위상 `seedFraction(id)`; `useNativeDriver:false`) — `title = display_name`, `testID="animal-pin-{handle}"`, 라벨 `{display_name} 프로필 보기` → `AnimalProfileScreen`. 캡션(IcShield) "이 근처에서 자주 발견돼요 · 정확한 위치는 공개되지 않아요". 원좌표는 화면에 도달하지 않는다.
- **조회** `['care-nearby', lat, lng]`(`retry: 3`, 좌표 없으면 서울시청 기본): `CONSENT_REQUIRED` → `needsConsent` 오버레이 `care-nearby-empty` "주변 아이들을 보려면 위치 사용에 동의해 주세요." + "위치 사용 동의하기"(동의 완료 시 `care-nearby` 무효화) / 그 외 실패 → throw → 재시도 소진 후 `isError && !isFetching` → 오버레이 **`care-nearby-error`** "주변 아이들을 불러오지 못했어요." + "다시 시도"(`refetch`).
- **하단 카드 "새 친구를 기록해요"**(크림 시트, 핸들): 사진 타일(`pickPhoto`, 라벨 "발견한 아이 사진 추가", 선택 시 그린 점) · 종 선택 `🐈 고양이`/`🐕 강아지`(`accessibilityState.selected`) · 프라이버시 행 "내 정확한 위치는 공개되지 않아요" · **`care-register-entry` "발견 기록하기"**(라벨 "새 동물 발견하기"; 좌표 없으면 `requestLocation` 후 열기) → `RegisterAnimalScreen`(`register-animal`; **`initialSpecies`·`initialPhoto`를 카드 상태로 전달**; `register-photo`·`register-species-{s}`·`register-name`·`register-features`·`register-next`·`register-retry`·후보 `candidate-{handle}`/`candidate-same-{handle}`/`candidate-diff-{handle}`·`register-dog-ack`·`register-cancel`).
- 등록 완료 `onRegistered(id)`: `care-nearby`·`my-cared-animals` 무효화 + 공동 프로필 열기 / "같은 동물이에요" `onSameAnimal(id)`: 프로필 열기 + `confirmSighting({community_animal,id}, ['sighted'], coords)` → `care-nearby`·`care-log`·`care-animal`·`my-cared-animals` 무효화(실패 Alert "목격을 기록하지 못했어요").

#### 5.6.5 프로필 `ProfileScreen` (`features/pets/screens/ProfileScreen.tsx`)

- **TopBar**: 워드마크 "Pawcket" + `profile-bell`(IcBell, 라벨 "알림 설정" → `ConsentSettingsScreen` Modal) + `profile-manage`(IcGear, "프로필 관리" → `ManageSheet`). 우상단 FAB 자리 비움.
- **`ManageSheet`**(`BottomSheet` `profile-manage-sheet` "프로필 관리" + ✕): 행 `profile-edit` 프로필 편집·`profile-invite-friend` 친구 초대하기(memorial 펫은 둘 다 숨김)·`profile-guardian-settings` 보호자 설정·`profile-consents` 알림 설정. **행 탭 → `onClose()` 후 `setTimeout(onPress, 250)`** — 시트 해제 애니메이션과 다음 Modal 경합 방지. 보호자 설정(`GuardianSettingsSheet`, Modal+SwipeBack): 포인트 `profile-point-balance`, 펫 추가 `profile-new-pet-name-input`·`profile-add-dog`/`profile-add-cat`, 초대 코드 `profile-invite-code-input`·`profile-invite-accept`, 펫 행 `pet-row-{i}(-name/-invite/-memorial/-undo-memorial)`, `profile-open-consents`·`profile-signout`·`profile-delete-account`·`profile-settings-close`. 프로필 편집(Modal+SwipeBack): `edit-profile-avatar`·`-handle`·`-breed`·`-bio`·`-save`·`-close`.
- **펫 헤더**(`ProfileHeader`): 큰 아바타 프레임 → `profile-pet-name`(+🕊 memorial) · `profile-pet-handle` `@handle` · 메타 종·품종 · bio · 추모 안내 "추모 프로필이에요. 기록과 추억은 그대로 보존돼요." · 통계 줄 `팔로워 {profile-follower-count} · 팔로잉 N · {profile-pet-level} Lv.N · 🔥 N일`(memorial·0은 숨김) · **XP 카드** `XP {xp}/{next}` + 진행바(`domain/xp-level.ts` `levelProgress` — 서버 `level_for_xp`와 같은 식 `floor((1+sqrt(1+xp/12.5))/2)`, 역함수 `xpForLevel(L)=((2L-1)²-1)·12.5`) · **배지 카드**(첫 배지 이름 또는 "첫 배지를 모아보세요") · 탭 `profile-tab-posts` "Post" / `profile-tab-friends` "친구"(`accessibilityRole="tab"`). 전환 UI는 헤더에 두지 않는다(전부 `GlobalPetSwitcher`).
- **그리드**: 3열 `PostGridCell`(`profile-post-{id}`, 라벨 "게시물 크게 보기"; `media_type='video'`면 ▶ "숏폼" 표식, 미디어 없으면 본문 4줄) → **`CommentsModal` 게시물 상세**(`viewPost`). `listPetPosts`는 숏폼 포함(2026-08-21 결정 — 프로필에 게시글·숏폼 전부). 친구 탭 = 팔로잉 펫 공개 프로필 목록.
- **길동물 변형**(`activeAnimalId`가 `my-cared-animals`에 있을 때): `AnimalHeader` — 아바타 = 최신 이미지 게시물(공용 카드에 사진 컬럼이 없음, 0026) 또는 종 이모지 · `profile-animal-name` `display_name`(+` ✔`) · `@handle` · 메타(§3.5.3) · `Contributors N · 기록 N` · **`profile-open-communal` "공동 프로필 · 돌봄 기록"** → `AnimalProfileScreen` · 탭 "Post" 단일 · 그리드(`listAnimalPosts`) 셀 탭도 공동 프로필 · 빈 문구 `{display_name}의 첫 순간을 공동 프로필에서 기록해보세요` · `ManageSheet`는 보호자 설정·알림 설정만. XP·팔로워 축 없음(펫 전용).

#### 5.6.6 모달 공통 — 공개 프로필·게시물 상세·챌린지 상세

| 모달 | 명세 |
|---|---|
| `PetPublicProfileModal` (`features/pets/components/`) | Modal + `SwipeBack` + `ScreenHeader(title=펫 이름, back testID="public-profile-close")` — 닫기 버튼 대신 **좌상단 뒤로 화살표**(2026-08-22, testID는 E2E 호환 유지). `public-profile-name`·`public-profile-follow`·`public-profile-report`, 3열 그리드 → `CommentsModal` |
| `CommentsModal` (`features/feed/components/`) — **게시물 상세형** | Modal slide → `SwipeBack` → `Screen withBottom` → `KeyboardAvoidingView`(iOS `padding` — 입력 바가 키보드에 가려져 전송 탭이 받아쓰기 키에 떨어지던 흐름 09 결함) → `ScreenHeader` 제목 "게시물"(post 있음)/"댓글" + 우측 "닫기". `post`를 주면 상단에 게시물 카드(작성자 아바타·이름·@handle, 이미지 또는 `PostVideo`(video — 커버 + 탭 재생), 본문, `♥ N · 💬 N`), "댓글 N"(`post.comment_count`), 최신 50개 페이지 + "이전 댓글 더 보기"(`comments-load-older`, #26), 댓글 행 우측에 남의 댓글은 신고(`comment-report-{id}` → `ReportSheet` → `report('comment')`)·내 댓글은 삭제(`comment-delete-{id}` → 확인 → `deleteComment`) (#33), 입력 `comment-input`(placeholder "따뜻한 댓글을 남겨주세요") + `comment-submit`(코랄 `IcSend`). 숏폼은 `post` 없이 연다. 펫 없으면 Alert "반려동물을 먼저 등록해 주세요 — 댓글은 내 펫 명의로 남아요." |
| `ChallengeDetailModal` | §5.6.1 |
| `ChallengeListScreen` | §5.6.1 — 홈 "모두 보기" |
| `AnimalProfileScreen` (`features/care/screens/`) | `animal-profile`, back `animal-profile-close`, `SwipeBack`; 헤더 표기 §3.5.3; 탭 일상/돌봄(`animal-tab-care`, `care-log-fed`·`care-log-watered`)/정보(`animal-tab-info`, `animal-info-*`, `info-edit-sheet/submit/clear`, `animal-edit-mine-*`/`animal-edit-approve-*`); 작성창 `animal-composer(-body/-submit)` — 본체는 pawcket-care.design §4 |

#### 5.6.7 로그인·온보딩 (2026-08-23 재디자인 — `features/auth/screens/OnboardingScreen.tsx`)

**2026-08-24 개정(가입 3단계 시안)**: ⑤·⑥·준비 화면을 새 시안으로 교체. 공통: `StepProgress`("N/3" 라벨+진행바 한 줄). ⑤ "프로필 만들기" — **생년월일은 하이픈 타이핑 대신 연·월·일 드롭다운**(`onboarding-birth-{year,month,day}` 알약 → `BottomSheet` 목록 `birth-{year,month,day}-{n}`; 연도는 올해−14부터 내림차순, 만 14세 미만은 선택지에 없다; 네이티브 피커 의존성 없음), 핸들·표시 이름 알약(`formPill`), 동의 4행은 스위치 토글(`Toggle` — role=switch, 필수 행 라벨 탭=전문 보기), CTA "다음". 흐름 01은 2010-01-01을 드롭다운 탭으로 선택한다(첫 화면에 보이는 연도라 스크롤 불필요). ⑥ "우리 아이를 소개해 주세요" — 사진 미리보기+추가 타일 2분할(`onboarding-pet-avatar`), 이름·Pawcket ID 알약, 종은 라디오 점+이모지 알약, 품종·한 줄 소개, CTA "등록하고 다음". 준비(3/3) — 진행바 100%, 일러스트(hero-pets), CTA "첫 미션 하러 가기" + outline "친구들 구경하기"(`onboarding-ready-explore`가 텍스트 링크→outline 알약). 기존 testID 계약은 생년월일 입력(`onboarding-birthdate-input` 삭제 → 드롭다운 3종)만 바뀌었다.

시안 6장("로그인 화면 재디자인 요청")을 한 파일의 단계(phase)로 구현했다. E2E 흐름 01의 testID·단계 계약은 그대로다.

| 화면 | 구성 | 계약·구현 메모 |
|---|---|---|
| ① 메인 | 로고 타일(IcPaw) + "반가워요, Pawcket" + 부제, 강아지·고양이 일러스트(`assets/illustrations/hero-pets.png` — 시안에서 크롭·배경 투명, 연녹 원 포함; 약관 1/3·코드 2/2에도 재사용), 흰 카드 "3초 만에 시작하기": Apple(네이티브 WHITE_OUTLINE, r26)·카카오(#fee500)·Google(outline) 알약, "또는 이메일로" 구분선, 이메일 입력(IcMail·지우기 X), CTA "이메일로 계속하기", 약관/처리방침 링크(legal.pawcketapp.com), "이미 계정이 있으신가요? 로그인"(2026-08-29: "로그인"만 버튼 — `onboarding-go-login`, 라벨 "로그인 화면으로 이동", hitSlop으로 44×44 확보. 별도 로그인 라우트가 없는 구조라 기존 이메일 화면 ②를 재사용하되 이 문으로 들어오면 제목 "로그인"·부제 "가입할 때 사용한 이메일을 입력해 주세요"로 갈린다(emailIntent — 가입 CTA 경로는 "이메일로 시작하기" 유지; 코드 확인 ②′의 제목·부제는 OTP 확인이라는 본질 그대로 중립 유지하되 CTA만 "로그인하기"/"인증하고 계속하기"로 갈린다): 키보드 닫고 입력값·상태 비운 뒤 250ms 크로스페이드로 전환, 자동 포커스. phase 상태 머신이라 중복 전환 원천 불가, Android 하드웨어 뒤로가기는 BackHandler로 ①·복귀) | `onboarding-title`(제목)·`onboarding-email-input`·`onboarding-login-submit`. 소셜 버튼은 키가 있을 때만 렌더(로컬 env는 Apple만) |
| ② 이메일 입력 1/2 | 뒤로·"1 / 2"·"이메일로 시작하기", 입력 + 형식 검증 줄("사용 가능한 이메일이에요"/"이메일 형식을 확인해 주세요"), 방패 안내 "이메일은 계정 확인에만 사용돼요", CTA "인증 코드 받기"(형식 맞을 때만 활성), "다른 방법으로 계속하기" | 메인 CTA를 이메일이 비었거나 형식이 틀린 채 누르면 진입 — 형식이 맞으면 메인에서 바로 코드 발송(흐름 01 경로) |
| ③ 코드 확인 2/2 | "이메일을 확인해 주세요", `{email}로 보낸 6자리 코드`, 6칸 표시(입력 칸 강조·캐럿), 재전송 타이머 180s("MM:SS 후 다시 보내기" → "다시 보내기"), "이메일 주소 수정", 스팸함 안내 카드, CTA "인증하고 계속하기" | 6칸 위에 투명 글자 `TextInput`(`onboarding-otp-input`, opacity는 1 — 0이면 접근성 트리에서 빠져 E2E가 못 찾는다). 자동 제출 없음(흐름 01이 제목 탭 → 제출 탭을 한다) |
| ④ 소셜 연결 중 | 발자국 원 + 제공자 배지, "안전하게 계정을 연결하고 있어요" | `busy` 동안 절대 배치 오버레이(`onboarding-social-handoff`), 제공자 시트 뒤에 깔린다 |
| ⑤ 약관·프로필 1/3 | "Pawcket에 오신 걸 환영해요", 카드: 전체 동의 / (필수) 이용약관·처리방침(› 전문 링크) / (선택) 사진·영상 AI 분석·혜택 및 소식; 안내문; 카드 "프로필": 생년월일·핸들·표시 이름(라벨 내장 필드); CTA "동의하고 시작하기"(코랄 링) | 체크박스는 `accessibilityRole="switch"` + `accessibilityState.checked` — iOS가 값을 "1"/"0"으로 노출해 Maestro `checked:` 단언이 통한다(role=checkbox는 "checkbox, checked" 문자열이라 실패). testID 동일: `onboarding-consent-{all,tos,privacy,media-ai,marketing}`, `onboarding-profile-title/-submit`, 입력 3종 |
| ⑥ 펫 2/3 | "2 / 3" + 진행바, "함께할 친구를 소개해주세요", 카드: 아바타 원 + 코랄 카메라 배지(`onboarding-pet-avatar`), 이름, 강아지/고양이 세그먼트(`onboarding-species-*`, radio selected), handle·품종·소개 필드; "나중에 프로필에서 언제든 수정할 수 있어요"; CTA "다음으로"; "나중에 등록할게요" | 기존 검증·제출 로직 동일(`onboarding-pet-submit/-skip`) |
| 준비 3/3 | 진행바 100% + 발자국 원 + "준비 완료!" + CTA "첫 미션 하러 가기" / "친구들 구경하기" | `onboarding-ready`, `onboarding-ready-start/-explore` |

#### 5.6.9 무한 피드·숏폼 리사이클 + 시청 강등 (2026-08-25, 0036)

SNS에서 콘텐츠가 끊기면 흥미가 즉시 떨어진다 — **본 것을 다시 보여주더라도 끊기지 않는다**, 단 본 것은 후순위(사용자 결정).

- **서버 (0036)**: `for_you_feed`에 `p_seen_ids uuid[] default '{}'` 추가(시그니처 변경 = DROP 후 재생성, 0023 선례). 강등은 점수 페널티가 아니라 **ORDER BY 첫 정렬 키의 2단 티어** `(p.id = any(p_seen_ids)) asc` — ln(likes) 항이 무한대라 고정 페널티로는 "미시청 항상 우선"을 보장 못 한다. 제외가 아니라 후순위(전부 seen이어도 전부 반환 — 리사이클의 전제). 기본값 '{}'로 기존 3~4인자 호출(pgTAP 10/14·구버전 앱) 무수정 호환 → 마이그레이션을 앱보다 먼저 배포해도 안전.
- **클라 시청 기록**: `src/lib/seen-store.ts` — Map(id→lastSeenTs), LRU 500, expo-sqlite KV(`pawcket-seen-content`) 2초 디바운스 persist, 실패는 in-memory 폴백. `markSeen`은 신규 id만 반환(=`post_viewed` 계측 게이트). 서버 전송은 최근 300개.
- **홈 피드**: `FeedPageParam`에 `recycle{offset, cycle}` 3상 추가 — 전이는 순수 함수 `src/domain/feed-paging.ts`(vitest 8). For You 소진 시 **고유 fresh ≥ 20일 때만** 리사이클 진입(한 페이지도 안 되는 코퍼스의 무한 반복은 더 나쁜 UX + E2E 시드 안정). seen 스냅샷은 For You offset 0 **최초 fetch에서 한 번만** 캡처해 동결(null일 때만 캡처) — 중간에 바뀌면 offset이 밀리고, 좋아요의 invalidateQueries가 전 페이지를 다시 돌 때 재캡처하면 화면의 리사이클 바퀴가 통째로 재정렬된다(시뮬레이터 실측). pullRefresh와 펫 전환에서만 null로 되돌려 재캡처. 좋아요로 인한 점수 변화의 1칸 스왑은 잔존(기존 refresh 패턴의 성질). 리사이클 복제본은 `listKey=${id}:r${cycle}`로 dedupe·keyExtractor를 통과, 좋아요/저장 상태는 post id 공유. 첫 리사이클 행 위에 디바이더 "이미 본 게시물을 다시 보여드려요"(`feed-recycle-divider`), `ListFooterComponent` 스피너. 뷰어빌리티 60%·`minimumViewTime 800ms`로 `markSeen`+`post_viewed`.
- **숏폼**: 단일 useQuery 10개 하드캡 → `useInfiniteQuery` keyset(`listShorts(before)` — 커서는 있었고 호출자만 없었다) + 소진 후 스와이프마다 `cycles+1`. 배열 구성은 순수 함수 `src/domain/shorts-loop.ts`(vitest 4): 각 바퀴를 **미시청 우선 → 본 지 오래된 순**(tiebreak 원래 인덱스)으로 재정렬, `listKey=${id}:r{cycle}`. 고유 숏폼 < 5면 리사이클 없음(E2E 시드 1개 = 기존 동작). `short_viewed` 발행 시 체류 ≥ 1초만 `markSeen`. 당겨서 새로고침은 범위 밖(pagingEnabled 전체화면 리스트의 제스처 설계는 별건).
- **테스트**: pgTAP 25(8 ok — 티어>점수·고정 seen 오프셋 워크 무중복/무누락·전부 seen 전부 반환·'{}'=4인자), 10·14 무수정 green(하위 호환 증거), vitest seen-store 6·feed-paging 8·shorts-loop 4. E2E에는 리사이클 단언을 넣지 않는다 — 임계값(20/5) 미만 시드에서 비활성이 곧 안정성.

#### 5.6.8 알림함 (2026-08-25, 0035 — 종 아이콘 재배선)

프로필 탭 종(`profile-bell`)은 동의 관리가 아니라 **알림함**을 연다(동의 진입은 기어 → 알림 설정·보호자 설정 → 동의 관리로 유지, 흐름 03 무영향). 배지 점은 하드코딩에서 실제 미읽음 수(`['notifications-unread']`)로 바뀌었다.

- **저장소**: `public.notifications` (0035) — 계정 축(`recipient_user_id`), category `like·comment·follow·invite_accepted`(확장형), `actor_pet_id`/`target_pet_id`/`post_id`/`body_preview`/`read_at`/`pushed_at`(향후 푸시 소비 마커). 쓰기는 definer 트리거(`tg_notify_{like,comment,follow}` — 보호자 전원 fan-out, 자기반응 억제(0025 술어), 길동물 게시물 skip)와 `accept_invite` 재정의(수신자=초대자)뿐 — INSERT/UPDATE/DELETE는 authenticated에서 명시 revoke(0009 default privileges 차단). 읽기 RLS는 수신자 본인 + 차단 양방향 필터(read-time — 배지 카운트와 목록이 같은 정책). dedupe unique로 언좋아요→재좋아요 재알림 없음. 읽음은 `mark_notifications_read(p_before)` RPC.
- **화면**: `NotificationInboxScreen` — ChallengeListScreen 뼈대(Modal>SwipeBack>Screen>ScreenHeader "알림">FlatList), keyset 무한 스크롤(PAGE_SIZE 20). 행 카피: `{펫}님이 회원님의 게시물을 좋아해요` / `…댓글을 남겼어요: "{80자 미리보기}"` / `…{내 펫}님을 팔로우하기 시작했어요` / `새 가족이 {내 펫}의 보호자로 함께하게 됐어요`. 상대시간은 `domain/relative-time.ts`(순수 함수, vitest 8). 탭스루는 like/comment → `CommentsModal(post_id)`, follow/invite → `PetPublicProfileModal` — **인박스 Modal 안에 children으로 중첩**(iOS 형제 Modal 미표시 함정). 열람 시 첫 페이지 최신 `created_at`까지 읽음 처리 후 배지만 무효화(목록의 미읽음 점은 이번 세션 유지).
- **서비스**: `notification-service.ts` — actor 표시는 **2단계 조회**(`pet_public_profiles .in('id', …)` 병합 — pets embed는 RLS로 남의 펫 null, 뷰는 FK 힌트 불가). `unreadCount`는 테이블 count(RLS 동일 적용).
- **testID**: `profile-bell`(재용도) · `notification-inbox` · `notification-inbox-back` · `notification-empty` · `notification-row-{id}`.
- **검증**: pgTAP 24(16 ok — fan-out·자기반응·RLS·직접쓰기 42501·차단 소급·dedupe·mark_read), 흐름 16(빈 상태 — 단일 계정 하네스라 인박스는 결정적으로 비어 있음; 채워진 상태는 pgTAP·시뮬레이터 시드 실측).

### 5.7 E2E testID 계약 표

코드가 고정한 선택자 목록. **★ = 현재 `.maestro/flows/*.yaml`이 `id:`로 단언하는 것**(변경 시 흐름 동시 수정), 무표시 = 코드에 있으나 흐름이 아직 쓰지 않는 것(placeholder·라벨 텍스트로 탭하거나 미검증 — 예: 댓글 입력은 placeholder "따뜻한 댓글을 남겨주세요"로 탭). 흐름 03은 `SWITCH_ID`, 02·06은 `CARD_ID` 변수로 같은 id를 주입한다.

| 영역 | testID | 단언 흐름 |
|---|---|---|
| 탭바 | ★`tab-home` · ★`tab-today` · ★`tab-shorts` · ★`tab-discover` · ★`tab-profile` | 01~14 |
| 온보딩 | ★`onboarding-title` · ★`-email-input` · ★`-otp-input` · ★`-login-submit` · ★`-profile-title` · ★`-displayname-input` · `birth-year-sheet`/`birth-month-sheet`/`birth-day-sheet`(생년월일 3단 시트, 옛 ★`-birthdate-input`은 코드에 없음) · ★`-consent-tos`/★`-consent-privacy` · ★`-profile-submit` · ★`-pet-title` · ★`-pet-name-input` · ★`-handle-input` · ★`-species-dog` · ★`-pet-submit` · ★`-ready` · ★`-ready-start` | 01 |
| 점검 대응·최근 추가 (v2.2) | `post-video` · `time-sheet` · `time-sheet-hour-{h}` · `time-sheet-minute-{m}` · `time-sheet-save` · `time-sheet-clear` · `profile-check-failed` · `profile-check-retry` · `shared-post` · `shared-post-close` · `care-reminder` | — (흐름 미사용; 15·16은 `profile-manage`·`profile-bell` 경유) |
| 인벤토리 보강 (v2.2 — 코드 전수 208개 대조, 2026-09-27) | `onboarding-{kakao,google,apple}-signin` · `onboarding-consent-{media-ai,marketing}` · `onboarding-pet-{bio,breed,handle}-input` · `onboarding-pet-skip` · `onboarding-species-{sp}` · `handle-suggest-{sg}` · `edit-profile-{bio,handle,breed,save,close}` · `profile-tab-{key}` · `profile-post-{id}` · `profile-pet-level` · `profile-follower-count` · `pet-row-{index}(-name/-invite/-undo-memorial)` · `pet-switch-{id}` · `notification-row-{id}` · `consent-switch-{type}` · `report-reason-{reason}` · `report-block-author` · `share-{key}` · `composer-challenge-{slug}` · `short-upload-challenge-{slug}` · `short-editor-{preview,range-label,trim-start,trim-end}` · `comment-report-{id}` · `comment-delete-{id}` · `animal-care` · `animal-daily` · `animal-info` · `animal-report` · `animal-composer-body` · `animal-composer-photo` · `animal-composer-submit` · `animal-profile-name` · `animal-tab-{key}` · `animal-edit-{field}` · `animal-edit-approve-{field}` · `animal-edit-reject-{field}` · `animal-edit-mine-{field}` · `care-log-{kind}` · `candidate-{handle}` · `candidate-same-{handle}` · `candidate-diff-{handle}` · `info-edit-sheet` · `info-edit-input` · `info-edit-submit` · `info-edit-cancel` · `info-edit-clear` · `edit-profile-bio` · `edit-profile-handle` · `edit-profile-breed` · `edit-profile-save` · `edit-profile-close` · `short-editor-preview` · `short-editor-range-label` · `short-editor-trim-start` · `short-editor-trim-end` · `today-dropped-badge`(Batch 6 폐기/미확인 기록 배너) | — (흐름 미사용 또는 라벨 텍스트로 탭) |
| 오늘 | ★`routine-card-{0..4}` · ★`today-progress` · ★`today-xp-toast` · ★`today-streak` · ★`today-pet-name` · ★`today-offline-badge` · ★`proof-modal` · ★`proof-skip` · `proof-confirm` | 01·02·06·08 |
| 홈·작성 | `home-greeting` · ★`home-search` · ★`home-search-close` · `home-challenges-all` · ★`compose-fab` · `compose-sheet` · `compose-photo`/`compose-video`/★`compose-text` · `compose-close` · ★`post-editor` · ★`composer-body-input` · `composer-add-photo` · ★`composer-challenge-open` · ★`challenge-select-sheet` · `challenge-select-search` · ★`composer-challenge-{slug}` · `challenge-select-confirm` · ★`composer-submit` · ★`publish-success` · ★`publish-home` · `publish-view` · ★`post-menu` · `post-share` · `post-report` · `share-sheet`/`share-{send,link,challenge,report,save}` · `edit-post-sheet`/`-input`/`-save`/`-cancel` | 08 |
| 챌린지 | ★`challenge-join-{slug}` · `challenge-list(-back)` · `challenge-detail(-back/-join)` · `challenge-checkin(-photo/-text)` | 08 |
| 검색 | `discover-search-input` · ★`discover-founding` | 08 |
| 공개 프로필·댓글 | ★`public-profile-name` · ★`public-profile-follow` · `public-profile-report` · ★`public-profile-close` · `comment-input` · `comment-submit` | 07·09 |
| 숏폼 | `short-upload` · ★`short-video` · ★`short-like` · ★`short-comments` · `short-share` · ★`short-report` · ★`short-menu` · `short-upload-sheet(-body/-challenge-{slug}/-submit)` · ★`report-sheet` · ★`report-reason-{code}` · ★`report-cancel` | 09 |
| 프로필 | ★`global-pet-switcher` · `pet-switcher-overlay` · `pet-switch-{id}` · ★`cared-animal-{handle}` · ★`profile-manage` · `profile-manage-sheet` · `profile-bell` · `profile-edit` · `profile-invite-friend` · ★`profile-guardian-settings` · `profile-consents` · ★`profile-point-balance` · ★`profile-open-consents` · ★`profile-signout` · ★`profile-delete-account` · ★`pet-row-0(-invite)` · ★`profile-animal-name` · ★`profile-open-communal` · `profile-pet-name`/`-handle`/`-level`/`-follower-count` · `profile-tab-{posts,friends}` · `profile-post-{id}` · `edit-profile-*` · ★`consent-settings` · ★`consent-switch-{tos/privacy/marketing}` · ★`consent-close` | 03·04·05·14 |
| 발견(길동물) | `care-map` · ★`animal-pin-{handle}` · `care-nearby-empty` · `care-nearby-error` · ★`care-register-entry` · `register-animal` · `register-photo` · ★`register-name` · ★`register-features` · ★`register-species-{dog/cat}` · ★`register-next` · `register-retry` · ★`register-dog-ack` · `register-cancel` · ★`candidate-same-{handle}` · ★`candidate-diff-{handle}` · ★`animal-profile(-close)` · ★`animal-tab-care`/★`animal-tab-info` · ★`care-log-fed`/★`care-log-watered` · ★`animal-info-alias` · ★`animal-info-{field}` · ★`info-edit-sheet/-submit/-clear` · ★`animal-edit-mine-{field}` · ★`animal-edit-approve-{field}` · ★`animal-composer(-body/-submit)` | 10~14 |

---

## 6. Error Handling

### 6.1 Error Code Definition (v0.1 7종 + v2.0 신규 3종 + v2.1~2.2 추가 — 정본은 `apps/mobile/src/domain/result.ts`의 `SERVER_CODES`)

| Code | 의미 | 클라이언트 처리 |
|------|------|----------------|
| (기존) `AGE_RESTRICTED`, `DUPLICATE_SLOT`, `GUARDIAN_LIMIT`, `INVALID_TRANSITION`, `MEDIA_REJECTED`, `CONSENT_REQUIRED`, `AUTH_REVERIFY` | v0.1 §6.1 승계 | 〃 |
| `HANDLE_TAKEN` ★ | 펫 handle 중복 | 인라인 검증 메시지 + 대안 제안 |
| `CHALLENGE_CLOSED` ★ | 챌린지 기간 외 참가 시도 | "종료된 챌린지예요" 안내, 목록 갱신 |
| `VIDEO_REJECTED` ★ | 영상 검증 실패(크기·길이·위치 메타 잔존·재생 트랙 부재) | 사유별 안내(재인코딩 유도), Sentry 미보고(USER_FACING) |
| `FORBIDDEN`, `NOT_FOUND`, `RATE_LIMITED` | 공통 — 권한·부재·속도 제한. 0038부터 `complete_routine`의 루틴 소속·slot_key·날짜 창 위반도 `FORBIDDEN` | 안내 후 재시도 없음(큐 flush에서는 폐기 + `queue_item_dropped`) |
| `INVITE_INVALID`, `INVITE_SELF` (0024) | 초대 코드 미존재·만료 / 자기 초대 | 클레임 종결 → 저장 코드 삭제. 그 외 오류는 코드 보존 후 재시도(#28) |
| `DUPLICATE_REVIEW_REQUIRED`, `ANIMAL_NOT_ACTIVE`, `ANIMAL_SUSPENDED`, `NOT_CONTRIBUTOR`, `SELF_APPROVE_FORBIDDEN`, `EDIT_CONFLICT` (0026·0027) | 길동물 등록·기록·Wiki 규약 위반 | 화면별 안내 (§5.6.4~§5.6.6) |
| `INVALID_TIMEZONE` (0039) | `profiles.timezone`이 IANA 이름이 아님 | 가입: "기기의 시간대 설정을 확인해 주세요" |

### 6.2 클라이언트 규약 (v0.1 승계)

서비스 계층 `Result<T, AppError>`(throw 금지 — ESLint·CI 강제), SERVER_CODES 매핑, 오프라인 큐 백오프. 신규 서비스(`follow-service`, `challenge-service`, `shorts-service`, `xp-service`, `discover-service`)에 동일 적용.

### 6.3 계정·펫 삭제 시 데이터 처리 (v0.1 승계 + v2.0 추가)

| 데이터 | 처리 |
|---|---|
| (기존 항목) | v0.1 §6.3 승계 |
| 펫 삭제 시 posts | `author_pet_id` set null — "삭제된 프로필" 표시. 보존/삭제는 보호자 선택 |
| 펫 삭제 시 follows·likes·challenge_participants·xp·badges | cascade 삭제 |
| 계정 삭제 시 공동 보호자 잔존 펫 | 펫·타임라인 승계 보존 (기존 `delete_sole_guardian_pets` 동작 유지) |

### 6.4 v2.1 보강 — 조회 실패·모달·문구 규약

| 규칙 | 내용 | 근거 코드 |
|---|---|---|
| **조회 쿼리는 실패를 삼키지 않는다** | `useQuery` queryFn에서 Result 실패 시 `throw new Error(result.error.message)` — react-query가 **직전 데이터를 유지**하고 `retry`를 탄다. `[]`로 삼키면 방금 보이던 행이 사라진다(E2E 흐름 14로 확인). 서비스 계층의 `Result` 규약(throw 금지)은 그대로 — throw는 화면의 queryFn에서만 | `GlobalPetSwitcher`·`ProfileScreen` `['my-cared-animals']` **retry 2** / `DiscoverScreen` `['care-nearby']` **retry 3** / `FeedScreen` `['feed']` / `CommentsModal` `['comments']` / `GuardianSettingsSheet` `['pets']` |
| 끝내 실패 시 재시도 오버레이 | `isError && !isFetching` → `care-nearby-error` "주변 아이들을 불러오지 못했어요." + "다시 시도"(`refetch`). `CONSENT_REQUIRED`는 오류가 아니라 `needsConsent` 상태(`care-nearby-empty`) | `DiscoverScreen` |
| Modal-in-Modal 인셋 | `Screen`이 `useSafeAreaInsets`로 `paddingTop = insets.top + 6`(+`withBottom`) — RN Modal 서브트리에서도 루트 `SafeAreaProvider` 컨텍스트 값이 유효. `BottomSheet`·`PublishSuccessScreen`·홈 검색 모달도 insets 직접 적용 | `components/Screen.tsx`, `components/ui.tsx`, `PublishSuccessScreen.tsx`, `FeedScreen.tsx` |
| 시트 닫힘 → 다음 Modal 250ms | `ManageSheet` 행 탭: `onClose()` 후 `setTimeout(onPress, 250)` — 해제 애니메이션과 다음 Modal 경합 방지 | `ProfileScreen` `ManageSheet` |
| Modal 연속 열기 금지(iOS 접근성) | 스위처 시트는 Modal이 아닌 절대 배치 오버레이 — Modal을 닫은 직후 다른 Modal을 열면 iOS가 화면엔 그리지만 접근성 트리가 빈다(흐름 14·수동 재현) | `GlobalPetSwitcher` |
| 백드롭 접근성 | 시트 백드롭 Pressable은 `accessible={false}` — 시트 내용이 하나의 접근성 요소로 병합돼 개별 행이 보조기술·Maestro에서 사라지는 것을 막는다 | `ui.tsx` `BottomSheet`, `GlobalPetSwitcher` |
| testID Text 중첩 금지 | iOS는 중첩 Text를 하나의 라벨로 합쳐 안쪽 testID가 트리에서 사라진다 — testID Text는 형제로 둔다 | `TodayScreen` 펫 카드 |
| 키보드 위 입력 바 | 댓글 입력은 `KeyboardAvoidingView(padding)` — 가려지면 전송 탭이 키보드(받아쓰기 키)에 떨어져 iOS 시스템 대화상자가 뜬다(흐름 09) | `CommentsModal` |
| 서비스 오류 문구 한국어 | `createPost` `MEDIA_REJECTED` 2종 한국어 고정(§4.1). 이외 `NETWORK`는 서버 message를 Alert로 노출 | `feed-service.ts` |
| 오프라인 완료 팝업 생략 | `complete` 결과 `offline=true`면 `proof-modal` 미표시(큐 적재는 그대로) | `TodayScreen` |
| 길동물 표기 폴백 | 별명 맵 조회 실패 시 빈 맵 → 공용 이름으로 표기(기능 저하 없이 폴백) | `care-service.ts` `listAliasMap` |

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
- [x] 스트릭: 어제+오늘 완료=2, 하루 공백=1로 리셋, 가족이 완료해도 유지, 타임존 경계(23:50/00:10) — pgTAP 12 (0033 `p_as_of`)
- [ ] 영상: 위치 atom·XMP GPS·loci 포함 MP4 → `VIDEO_REJECTED`, 61초·61MB·재생 트랙/mdat 없음 거부, 정상본 저장(poster는 클라 편집 화면이 media-ingest로 올린다)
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

### 8.4 v2.1 실측 테스트 자산 (2026-08-23 기준 — §8.3 개정 계획의 결과물)

#### 8.4.1 Maestro 흐름 (`.maestro/flows/*.yaml`, `scripts/e2e.sh`)

iOS 스위트 15흐름 = 01~05·07~16 (`e2e.sh ios` FLOWS — 06은 Android 전용), Android 스위트 = 01~06 (`e2e.sh android`). 2026-09-13 실측 15/15 green(iOS 시뮬 + 로컬 Supabase, 15-profile-edit는 단독 재실행) — 2026-08-23 13/13 — **Act-7이 15(신규)를 추가하고 01·02·08을 확장했다. 15와 확장분은 아직 실기 재실행 전(다음 QA 사이클에서 확인)**.

| 흐름 | 목적(한 줄) | 비고 |
|---|---|---|
| 01 `onboarding-signup` | 신규 가입(OTP) → 프로필·동의 → 펫 등록(handle) → Ready → 탭 진입 | 세션 생성 — 02~14의 전제 |
| 02 `routine-complete-undo` | 미션 완료(낙관적 UI·`complete_routine`) → `today-xp-toast`/`proof-skip` → 완료 취소(`undo_routine`) | 반복 실행 가능 |
| 03 `consent-toggle` | 선택 동의(마케팅) 철회·재동의 → 이력 트리거, 필수 동의 잠금 | |
| 04 `account-delete-guard` | 계정 삭제 진입 가드 — 게시물 처리 선택지 2개·취소 가능(스토어 심사) | 실제 삭제·`AUTH_REVERIFY`는 수동 QA |
| 05 `family-invite` | 가족 초대 코드 발급(`invite_guardian`, 1일 5회 제한) | |
| 06 `offline-resync-android` | 기내 모드 미션 기록 → 큐 배지 → 재연결 flush | Android 전용(`setAirplaneMode`) |
| 07 `follow` | For You 콜드스타트(공식 시드) → 작성자 탭 → 공개 프로필 → 활성 펫 명의 팔로우 버튼 전환 | |
| 08 `challenge` | 캐러셀 `join_challenge` 멱등 → "참가 중 ✓" → 돋보기 모달 Founding → FAB 작성 플로우(챌린지 연결·게시·완료 화면) → 피드 최상단 인증 라벨 → **소유자 삭제**(멱등 정리) | 리디자인 개정판 |
| 09 `shorts` | 숏폼 레일 실탭 — 좋아요 토글(카운트 라벨) · 댓글 작성 반영 · 업로드 진입(시스템 피커) · 신고 시트 T1 | 재생·업로드 완주는 실기 QA(storage 제약) |
| 10 `care-discover` | 발견 탭 지도 원·캡션·핀 → 공동 프로필 3탭 → 돌봄 기록 | simctl 위치 서울시청 + 위치 권한 사전 부여 |
| 11 `care-register` | 등록 → 사전 중복 비교 → "같은 동물이에요" 합류(새 프로필 미생성·기록 +1) | |
| 12 `care-register-new` | 등록 완주 — "전부 다른 아이" → 강아지 지자체 안내(필수) → 프로필 생성 | 사진 없음(로컬 storage 부재) |
| 13 `care-wiki` | Wiki 제안 → 다른 발견자 승인 → 반영 / 자기 제안엔 승인 버튼 없음 | |
| 14 `care-alias` | 개인 별명 즉시 반영 · 공용 이름 불변 · 스위처에 길동물 행(별명 표기) | 10 선행(contributor 자격) |
| 15 `profile-edit` | `profile-edit` → `edit-profile-*`(handle·breed·bio·avatar·save) → `updateProfile` 왕복 → 헤더 반영 | Act-7 신규(C-21) |
| 16 `notification-inbox` | `profile-bell` → `notification-inbox` 열림 → 빈 상태 `notification-empty`("아직 알림이 없어요") → `notification-inbox-back` 복귀 (0035 알림함) | 01 세션 |
| `qa-switcher` | 전역 스위처 전환 동작 일회성 QA(둘째 펫 픽스처) — **스위트 목록 밖** | |

**실행 규약** (`scripts/e2e.sh <ios|android>`, `.maestro/README.md`):
1. `reset-test-data.sql`(psql `DATABASE_URL` 또는 `docker exec supabase_db_pawcket`) — 계정·길동물 3마리·제안 시드·`walk-7days` active 강제
2. `reset-app-session.sh` — 인증 SQLite(`pawcket-auth.db*`)만 삭제(`clearState`는 dev-client 서버 주소까지 지워 런처가 뜬다). **앱 프로세스가 살아 있으면 무효**라 스크립트가 먼저 `simctl terminate`한다(스위트 중 앱을 수동으로 띄우지 말 것)
3. 시뮬레이터 위치 `37.5665,126.9780` + `simctl privacy grant location`(흐름 10~14)
4. OTP 서버(`E2E_OTP_PORT` 8474, `otp-server.py`) → 흐름 순차 실행
5. **부분 실행** `E2E_FLOWS="01-onboarding-signup 09-shorts" ./scripts/e2e.sh ios` — **01을 맨 앞에**(02~15는 01 세션 의존; 빼면 전부 로그인 화면에서 `tab-*` 단언 실패)
6. 로컬 스택에 storage-api·edge-runtime이 없어(colima x86_64) 사진·영상 업로드 완주는 preview 빌드 실기 QA. 08·12는 로컬 DB 과부하 시 statement timeout(환경 이슈 — 재시작으로 해소)

#### 8.4.2 pgTAP (`supabase/tests/` — 31파일, `select plan()` 합계 343 — 2026-09-20 전 파일 실행 343 ok / 0 not ok. 0043부터 사용자 데이터 INSERT가 프로필을 요구하므로 각 파일이 `auth.users` 시드 직후 테스트 사용자 프로필을 시드한다)

| 파일 | plan | 고정하는 계약 |
|---|---|---|
| 17 `community_animals` | 39 | 원좌표 차단 3계층(일반 권한 거부·본인·trusted)·스냅 서버 계산·register 멱등·후보 미검토 거부·dog ack·confirm 멱등·is_guardian 비간섭 |
| 18 `care_log_wiki` | 25 | log_care 임계 soft 에러·force / Wiki 자기 승인 금지·pending 유니크·반영 / suspended 마스킹·기록 차단 / trusted 승격 조건·미성년 제외 |
| 19 `care_task_reminders` | 16 | 돌봄 알림 — Contributor만·길동물에만·살아 있는 아이에만, 펫 루틴 알림 무회귀 |
| 20 `location_leak_audit` | 12 | 읽을 수 있는 면 전체를 허용목록과 대조 — 뷰·RPC에 좌표 컬럼이 추가되면 여기서 터진다 |
| 21 `animal_aliases` | 12 | 0031(별명은 나만 본다·caretaker 게이트·anon 0권한·피드 내용 잠금) + **0032 규약**: 등록 때 적은 이름은 등록자의 별명으로 들어간다, 별명을 바꿔도 공용 이름(= handle)은 그대로, `create_pet`과 namespace 공존 |
| 22 `handle_reports_media` | 18 | `check_handle` 가용성·중복·형식 / `comments.author_pet_id` RLS / `reports target_type='pet'` / 0019 숏폼 DDL(`media_type` check·`duration_seconds` range·`posts.kind`) |
| 12 `streak` | 8 | get_streak 4대 시나리오(연속·오늘 유예·공백 리셋·가족 완료) + **0033**: `p_as_of` 인자로 23:50/00:10 Asia/Seoul 자정 경계를 결정적으로 재현(연속 유지 대조군 + 완전 공백 리셋 대조군) |
| 23 `handle_status` · 24 `notifications` · 25 `for_you_seen` | 10 · 16 · 8 | 0034 핸들 상태 / 0035 활동 알림 / 0036 시청 강등 2단 티어 |
| 26 `xp_ledger_pet_key` | 7 | **0037** — 유니크키 `(pet_id, source_type, source_id, reason)`: 두 펫 같은 챌린지 참가 → 원장 2행, 재참가 멱등, 옛 키 부재, undo 정정 |
| 27 `complete_routine_guard` | 13 | **0038** — 남의 펫·비활성 루틴·정의 밖 slot_key·±3일 밖 날짜 거부, 거부 경로는 기록·XP 없음, 멱등키 재전송은 비활성화 뒤에도 흡수 |
| 28 `integrity_batch2` | 15 | **0039** — timezone 트리거·`due_notifications` 깨진 timezone 격리·reports status/resolved_at 강제·`create_post` 원자성(미디어 정책 위반 시 게시물 롤백) |
| 29 `set_care_reminder` | 7 | **0040** — 설정/재설정 1행 유지·null 해제·caretaker 아니면 42501 |
| 31 `content_integrity` | 14 | **0043** — 카운터·featured·재공개 거부 + 좋아요 경로 정상 / 양방향 차단(글 0행·댓글·좋아요 42501·차단 행 비노출) / 프로필 없는 create_pet 거부 / suspended 원좌표 거부 |
| 30 `profiles_update_policy` | 7 | **0041** — authenticated UPDATE 재귀 없음, 생년월일 불변 트리거, 남의 행·user_id 바꿔치기 차단 |
| 01~11·13~16 | — | v2.0 §8.2 승계(RLS·동시성·상태머신·신고·XP·챌린지·For You·페이지네이션·초대·first_reaction·badges). 18 ㉑~㉓은 0042(길동물 T1 킬스위치 복원)의 회귀 단언이다 |

#### 8.4.3 vitest

루트 `npm test`(vitest 2.x) — **169 passed / 8 skipped (177)**, 2026-09-20 실행. 테스트 파일 26개(2026-08-23 기준 18개에 `date`·`video-trim`·`auth-service.profile`·`queue-flush`·`shorts-loop`·`feed-paging` 등 추가): 도메인 10(`animal-distance`·`deep-link`·`pet-handle`·`pet-lifecycle`·`pin-scatter`·`report-tiers`·`result`·`routine-slots`·`xp-level`·`xp-levels`) · 서비스 4(`auth-service.social`·`care-service`·`routine-service`·`session`) · lib 4(`offline-queue`·`uuid`·`media-ingest-exif.integration`·`video-og.integration`).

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

### 11.4 v2.1 선행 구현 완료 표 (2026-08-20 ~ 08-23, main 브랜치)

§11.2의 P1~P6(전환 Phase)은 analysis v2.5.0(2026-08-16) 시점에 구현 완료로 측정됐다. 그 이후 반영된 것:

| 구분 | 커밋 | 내용 | 본 문서 |
|---|---|---|---|
| 리디자인 P0·P1 | `e9a61fb` | 토큰(`theme.ts`)·SVG 탭바·홈 단일 피드(팔로잉→추천)·작성 플로우(FAB → 소스 시트 → 편집 → 완료) | §5.5·§5.6.1 |
| 리디자인 P2 | `8b20ffd` | 오늘 탭 — 미션 2열 타일·펫 카드 세그먼트 진행바·완료 시트(오늘 기록하기/건너뛰기) | §5.6.2 |
| 리디자인 P3~P6 | `4bd7fea` | 숏폼·발견·프로필·검색·게시물 상세·챌린지 상세 | §5.6.3~§5.6.6 |
| E2E 안정화 | `7424d72` | 13흐름 green — `Screen` 인셋(useSafeAreaInsets)·댓글 키보드·테스트 계약 정리·`reset-app-session` 선종료 | §6.4·§8.4 |
| 후속 ① | `9135487` | 챌린지 모두 보기(`ChallengeListScreen`)·`SwipeBack`·게시물 크게 보기(`PostGridCell` → 상세)·공개 프로필 뒤로 화살표(`ScreenHeader`) | §5.5.2·§5.6 |
| 후속 ② | `a25e6e2` | `SwipeBack` 가장자리 스트립이 터치를 선점(리스트 위에서도 동작) | §5.5.2 |
| 후속 ③ | `61acd39` | 길동물도 우상단 스위처에서 전환되는 1급 프로필(`activeAnimalId`·`AnimalHeader`) | §5.2.1·§5.6.5 |
| care V1.1 P1 | `827b27e` | 0031 `animal_aliases` + 공동 피드 내용 잠금 + pgTAP 21 | §3.5.1 |
| care V1.1 P2~P4 | `537a219` | 개인 별명·"내가 돌보는 아이들"·피드 내용 잠금 완주·Maestro 14 | §3.5·§8.4 |
| 0032 | `b01c309` | 길동물 공용 이름 = 자동 ID, 발견자 이름은 개인 별명, `due_notifications` 별명 우선 (로컬·preview·production 적용) | §3.5.2 |
| 후속 ④ | `af01e4e` | 등록·목격·돌봄 기록 직후 `my-cared-animals` 무효화 — 스위처에 새 아이가 바로 별명으로 | §3.5.4 |
| (그 사이) | `87986a3`·`c8278ac`·`2b4bab8`·`29bc966`·`c5886a7` | 게시물·숏폼 소유자 삭제(soft delete)·게시물 수정·프로필 그리드 통합·미션 완료 인증 팝업/routine_proof·createPost 한국어화·단일 피드 | §4.1·§5.6 |
| Act-7 (0033) | 미커밋 | `get_streak`에 `p_as_of` 인자 추가(DROP + 재정의, 기존 시그니처 무회귀) — 스트릭 타임존 자정 경계(E-15·FR-22)를 pgTAP에서 결정적으로 재현. Maestro 02(인증 게시 왕복)·08(게시물 수정 왕복)·15(프로필 편집 왕복, 신규)·01(이메일 분기·재전송 타이머 단언) 확장 | §3.2·§8.4·§8.2 |

**미구현·제약 (v2.1 시점)**:
- EAS Free plan iOS 빌드 쿼터 소진 — preview 바이너리 갱신은 2026-09-01 리셋(또는 플랜 업그레이드) 후 가능. 위 커밋은 main에만 있고 preview 바이너리엔 미반영.
- 로컬 스택 media-ingest·storage-api·edge-runtime 미실행(colima x86_64) — 사진·영상 업로드 완주는 preview 실기 QA 범위(Maestro 09·12 주석).
- v2.0 항목의 잔여 ⚠️/❌(화면 완성도·FR 일부·실기 QA 항목)은 [analysis v2.5.0](../../03-analysis/pawcket.analysis.md) 참조 — 본 v2.1은 다음 `/pdca analyze pawcket` 재산정의 기준선이다.

### 11.5 v2.2 외부 점검 대응 (2026-09-12 ~ 09-20, main 브랜치)

계획: [pawcket-audit-2026-09.plan.md](../../01-plan/features/pawcket-audit-2026-09.plan.md) (#13~#33 + 추가 위험 4건, #18 FCM 제외). 마이그레이션은 전부 로컬·preview·production 적용, 함수 md5 3환경 대조.

| 구분 | 커밋 | 내용 | 본 문서 |
|---|---|---|---|
| Batch 1 (P1) | `985c450` | 0037 XP 원장 키 pet_id + 소급 적립 / 0038 `complete_routine` 검증(±3일 창) / `hasProfile(userId)` + `ProfileCheckFailedScreen` / flush 폐기 계측 / push-dispatch `{sent:0, would_send}` | §3.2·§3.4·§4·§6.1 |
| Batch 2 (서버 P2) | `939fa4c` | 0039 timezone 트리거·`local_time_safe`·reports 서버 소유·`create_post` / `toLocalISODate` / video-ingest `mp4.ts` 박스 워크 | §3.4·§4·§8.4.2 |
| Batch 3 (클라 UX) | `3fb6124` | 0040 `set_care_reminder` / `TimeInputSheet` / `PostVideo` / 댓글 페이지·신고·삭제 / 공유 뷰어 액션 / 프로필 그리드 무한 스크롤 / 전환기 / flush 배치 반복·`later`·backoff / 동의 위치 노출 / 숏폼 포커스 / sqlite 폴백 안내 / 인증샷 펫 고정 | §4·§5.6·§6.2 |
| 잠재 결함 | `42f13be` | 0041 `profiles_update_own` 자기 서브쿼리 재귀 제거, 생년월일 불변 트리거 | §3.4 |
| Check v2.9.0 G1·G5 | `397d2dc` | **0042** 0039가 지운 길동물 T1 킬스위치(0027) 복원 — pgTAP 18 ㉑~㉓ 재green, 전 파일 329 ok / MAX_ATTEMPTS 폐기도 `queue_item_dropped` + Sentry | §3.4·§6.2·§8.4.2 |
| Batch 4 (#1~#5) | `b16d214` | **0043** posts 서버 소유 열 가드 + 비음수 제약 / 양방향 차단 헬퍼 정책 / `require_profile` 14테이블 / `get_sighting_coords` 상태 검사 — pgTAP 31, 전 파일 343 ok. 기존 30파일에 프로필 시드 추가 | §3.4·§4·§8.4.2 |
| Batch 6 (#9~#12) | `f012b2e` | App: 사용자 변경 시 `queryClient.clear()` + 큐 재시도 타이머 취소(#9) / 큐 항목 `userId`(sqlite v2 `user_id` 열, 레거시 null) + flush는 로컬 세션 계정 소유 항목만(#10) / hint 없는 네트워크성 오류는 `later`(attempts 미소모), PostgREST·SQL 코드만 `retry`(#11) / `log_care` `logged:false`는 `needs_confirm`으로 내려 오늘 탭 배너 `today-dropped-badge`가 알림(#12) — vitest 큐 15 | §5.6.2·§6.2 |
| Batch 5 (#6~#8) | `7e642ca` | video-ingest 위치 탐지 확장(XMP GPS·loci 박스) / account-delete 미디어 전량 순회·오류 중단·keep_posts 보존 — deno test 17, 두 함수 preview·production 재배포(sha 일치) | §4 |
| 실기기 확인 | preview `f2099ff5` | [device-qa-audit-2026-09.md](../../qa/device-qa-audit-2026-09.md) | §8.4 |

**규약 추가**: 함수·트리거를 `create or replace`로 재정의할 때는 **마지막 마이그레이션의 본문**에서 시작하고(`grep -n "function public.<name>" supabase/migrations/*.sql`), 적용 후엔 그 이름을 단언하는 pgTAP 파일을 전부 돌린다(`grep -l "<name>" supabase/tests`). 0042의 교훈.

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 2.3 | 2026-09-27 | **추가 전달분 #1~#12 대응(Batch 4~6) 반영** — §3.4 posts 가드·양방향 차단·require_profile / §4 `get_sighting_coords` 상태 검사, video-ingest 위치 탐지 확장, account-delete 미디어 정리 / §5.6.2 폐기·미확인 배너 / §6.2 큐 소유자·`later` 분류 / §5.7 인벤토리 전수(208) / §8.4 pgTAP 31파일 343·Maestro 15흐름·vitest 169 / §11.5 Batch 4~6 커밋. 마이그레이션 0043 | baedeul + Claude (메인 세션) |
| 2.2 | 2026-09-20 | **2026-09 외부 점검 대응(#13~#33) 반영** — §3.2 `complete_routine` v3 검증 / §3.4 RLS 표(profiles UPDATE·timezone·reports·pet_xp_ledger 키) / §4 신규 RPC `create_post`·`set_care_reminder`, push-dispatch 응답, video-ingest 박스 워크 / §5.6·§6.1 코드 정본·§6.2 큐 `later`·backoff / §8.4.2 pgTAP 30파일 329 / §11.5 대응 커밋 표 + 재정의 규약. 마이그레이션 0037~0042 | baedeul + Claude (메인 세션) |
| 2.1 | 2026-08-23 | **리디자인·길동물 1급 프로필·이름 규약 반영(구현 기준선 갱신)** — §3.5 길동물 개인 별명·공용 이름 규약(0031 `animal_aliases`·0032 `animal_name_is_handle`: 공용 이름 := handle, `p_name` → 별명, `due_notifications` 별명 우선, 표기 규칙·캐시 무효화 규칙) / §4.1 게시물 소유자 soft delete·본문 수정·`routine_proof` 인증 게시물·`createPost` 오류 한국어화·`listFollowing` 내 글 포함·`listForYou` 오프셋 / §5.2.1 `activePetId`(행위 주체) vs `activeAnimalId`(표시 축) 계약 + `GlobalPetSwitcher`(절대 배치 오버레이·라벨 템플릿) / §5.5 디자인 토큰·UI 프리미티브·`Screen`·`SwipeBack`·아이콘·탭바 / §5.6 홈·오늘·숏폼·발견·프로필·모달 화면별 명세(단일 피드, FAB 작성 플로우, 완료 시트, 세그먼트 진행바, 배회 핀, ManageSheet, 길동물 변형) / §5.7 testID 계약 표(★ 흐름 단언) / §6.4 조회 실패 throw·retry·재시도 오버레이·Modal 인셋·250ms·접근성 규약 / §8.4 Maestro 13흐름·실행 규약·pgTAP 17~21(plan 224)·vitest 113 / §11.4 선행 구현 커밋 표·제약(EAS 쿼터·로컬 media-ingest). v2.0 본문은 전량 보존 | baedeul + Claude (메인 세션) |
| 2.0 | 2026-08-13 | **Animal SNS 전환 설계** — 전환 마이그레이션 0013~0020 DDL(펫 프로필 승격·follows pet↔pet·콘텐츠 주체 전환·XP/배지/스트릭·챌린지·For You·숏폼·시드), RPC v2·신규 7종+EF 2종, 5탭 화면·재사용 매핑, 활성 펫 컨텍스트 규칙, 에러 코드 3종 추가, pgTAP·Maestro 개정 계획, 태소노미 v2(관계 형성 퍼널). v0.1의 게이트 1 설계(§3 원 DDL·상태 머신·EXIF 파이프라인)는 구현 완료 상태로 승계 | baedeul + Claude (메인 세션) |
| 0.1 | 2026-08-06 | Initial draft — 게이트 1 스키마·상태 머신·파이프라인 설계 | baedeul |
