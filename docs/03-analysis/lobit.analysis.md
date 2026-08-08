# lobit Analysis Report

> **Analysis Type**: Gap Analysis (PDCA Check)
>
> **Project**: lobit
> **Version**: 0.1.0 (pre-release)
> **Analyst**: gap-detector agent (Claude)
> **Date**: 2026-08-07
> **Design Doc**: [lobit.design.md](../02-design/features/lobit.design.md)
> **Plan Doc**: [lobit.plan.md](../01-plan/features/lobit.plan.md)
> **Overall Match Rate**: **61.0%** (✅39 / ⚠️44 / ❌17, 100항목)

---

## 0. 총괄 Match Rate

| 카테고리 | 항목 수 | ✅ | ⚠️ | ❌ | Match Rate | 상태 |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| A. §3 데이터 모델 (테이블·제약·트리거·RLS) | 22 | 17 | 3 | 2 | **84.1%** | ✅ |
| B. §4 API (RPC 8 + EF 3 + 에러 규약) | 12 | 5 | 6 | 1 | **66.7%** | ⚠️ |
| C. §5 화면 | 11 | 0 | 9 | 2 | **40.9%** | ❌ |
| D. §6 에러 처리 | 7 | 2 | 4 | 1 | **57.1%** | ⚠️ |
| E. §7 보안 체크리스트 | 7 | 3 | 2 | 2 | **57.1%** | ⚠️ |
| F. §8 테스트 계획 | 11 | 0 | 4 | 7 | **18.2%** | ❌ |
| G. §9 레이어 규칙 | 5 | 2 | 1 | 2 | **50.0%** | ❌ |
| H. Plan FR-01~16 | 16 | 4 | 12 | 0 | **62.5%** | ⚠️ |
| I. 컨벤션 | 9 | 6 | 3 | 0 | **83.3%** | ✅ |
| **전체** | **100** | **39** | **44** | **17** | **61.0%** | ⚠️ |

> **핵심 판단**: 백엔드(스키마·제약·트리거·RLS·RPC)는 설계 충실도가 높고(84%), 프런트엔드 화면(41%)과 테스트(18%)가 전체 점수를 끌어내린다.
> 의도된 미구현(TODO 5건: 소셜 로그인·FCM 실발송·Apple revoke·sqlite 큐 연결·Admin 앱)을 분모에서 제외해도 61.6% — 갭의 원인은 외부 의존성 대기가 아니라 **UI 완성도와 검증 부재**다.

---

## A. Design §3 데이터 모델 (84.1%)

| 항목 | 설계 근거 | 구현 위치 | 판정 | 비고 |
|---|---|---|:---:|---|
| `pet_status` enum | §3.2 | `0001_core_identity.sql:64` | ✅ | 3값 동일 |
| `pets` 컬럼 10종 | §3.2 | `0001:66-77` | ✅ | `updated_at` 유지 트리거는 없음(값 고정) |
| `pet_guardians` | §3.2 | `0001:79-85` | ✅ | PK·role check 동일 |
| `pet_routines` | §3.2 | `0002_routines_points.sql:7-19` | ✅ | `per_time_needs_slots` check 추가(설계보다 강함) |
| `routine_logs` 멱등키 unique | §3.2 | `0002:26` | ✅ | ★ 오프라인 재전송 흡수 |
| `routine_logs` 슬롯 unique | §3.2 | `0002:33` | ✅ | ★ 가족 동시 체크 차단 |
| `point_transactions` 이중적립 unique | §3.2 | `0002:49` | ✅ | `(source_type, source_id, reason)` 일치 |
| `consents` (6유형) | §3.2 | `0001:30-38` | ✅ | check로 6유형 고정 |
| `consents_history` + append 트리거 | §3.2 | `0001:40-59` | ✅ | insert/update 모두 append |
| `profiles` + `is_minor()` STABLE | §3.2 | `0001:9-25` | ✅ | `age_years()` 추가. `is_minor` 소비처 없음 |
| `posts.author_id not null` | §3.2 | `0003_feed_safety.sql:37` | ⚠️ | **nullable로 구현** — §6.3 익명화 요구와 정합, 설계 문서가 상충 |
| `post_media` | §3.2 | `0003:52-59` | ✅ | 동일 |
| `reports` + `report_tier` | §3.2 | `0003:116-146` | ✅ | 동일 |
| 기타 테이블 9종 | §3.2 | `0001`, `0002`, `0003` | ✅ | blocks/follows/comments/likes/saves/guardian_invites/care_schedules/push_tokens/notification_schedules 전부 존재 |
| `user_settings` | §3.2 | — | ❌ | 미생성 |
| `feed_events` | §3.2 | — | ❌ | 미생성 (계측은 PostHog 전송만) |
| `pets_status_guard` 트리거 | §3.3 | `0001:100-122` | ✅ | 전이 규칙 DB 강제 |
| memorial 즉시효과 4항목 | §3.3 | `0002:77-93` | ⚠️ | 알림·루틴 비활성 ✅ / `pet_memorialized` 계측이 클라이언트(`pet-service.ts:48`)로 이탈 — 직접 UPDATE 우회 시 미발행 |
| T1 신고 즉시 숨김 + SLA | §2.2·§3.2 | `0003:151-174` | ✅ | 1h/24h/72h + `hidden_pending` |
| 카운터 캐시 트리거 | §3.2 | `0003:86-110` | ✅ | |
| 전 테이블 RLS ON | §3.4 | 전 마이그레이션 | ✅ | 20개 테이블 전부 |
| RLS 정책표 준수 | §3.4 | 각 정책부 | ⚠️ | 2건 위반: ① `pet_guardians` 삽입 정책 결함(🔴 A-1) ② `comments_select`가 blocks 미상속 |

### 🔴 A-1. 보안 결함 (출시 차단급)

```sql
-- 0001_core_identity.sql:259-260
create policy guardians_insert_self_owner on public.pet_guardians
  for insert with check (user_id = auth.uid() and role = 'owner');
```

`pet_id` 조건이 없다. 임의 사용자가 **타인의 `pets.id`를 알면 자신을 owner로 삽입**할 수 있고, `is_guardian()`이 true가 되어 해당 반려동물의 전 데이터에 읽기·쓰기 권한을 얻는다. RLS를 유일한 인가 경계로 삼은 설계 §1.2 원칙을 무력화한다.

---

## B. Design §4 API (66.7%)

| 항목 | 판정 | 비고 |
|---|:---:|---|
| `complete_routine` | ✅ | 시그니처·반환·멱등 순서 완전 일치 (`0002:99-147`) |
| `undo_routine` | ⚠️ | 설계 "당일" → 구현 "24시간 창" (`0002:161`) |
| `signup_complete` | ✅ | 파라미터 superset, 서버 강제 완비 |
| `invite_guardian` | ⚠️ | invitee 지정 → 코드 링크 방식으로 변경. LIMIT 검사 이중 ✅ |
| `accept_invite` | ✅ | `for update` 잠금 포함 |
| `transfer_pet` | ❌ | **전무** — 트리거는 전이를 허용하나 guardians 이관 로직 없음(고아 위험) |
| `set_memorial`/`undo_memorial` | ⚠️ | RPC 대신 클라 UPDATE + DB 트리거 강제 — **설계 취지는 충족**, 계측만 클라 이탈 |
| EF `media-ingest` | ✅ | 재인코딩 EXIF 소거, raw body 수신(설계 multipart와 상이하나 정합) |
| EF `account-delete` | ⚠️ | 재인증 확인 없음, Apple revoke TODO |
| EF `push-dispatch` | ⚠️ | 대상 산출 ✅, 실발송 TODO, pg_cron 스케줄 부재 |
| 에러 규약 | ✅ | `hint` → `codeFromRpcHint` 매핑 |

---

## C. Design §5 화면 (40.9%)

| 화면 | 판정 | 주요 갭 |
|---|:---:|---|
| 온보딩 | ⚠️ | 소셜 로그인 TODO, 동의 토글 묶임(tos+privacy), Pet Setup·알림 설명·Ready 단계 없음 |
| 오늘 탭 | ⚠️ | 연속일(streak)·일정 표시 없음, 완료자 이름 미표시 |
| 피드 탭 | ⚠️ | **게시물 작성 UI 없음**(createPost 호출자 0), 저장·공유·댓글 UI 없음, 페이지네이션 미연결 |
| 프로필 탭 | ⚠️ | 내 프로필·포인트 내역·동의 관리 없음 |
| 추모 플로우 | ⚠️ | 다이얼로그 ✅, 추모 프로필 뷰는 라벨 수준 |
| 가족 초대 | ⚠️ | 코드 생성 ✅, **수락 UI 없음**(acceptInvite 호출자 0), 멤버 목록 없음 |
| 릴스·돌봄 셸 | ⚠️ | "준비 중" ✅, 대기 신청 없음 |
| 낙관적 UI | ⚠️ | 즉시 표시 없이 await 후 invalidate |
| 오프라인 배지 | ❌ | 미구현 |
| memorial 분리 섹션 | ❌ | 목록에서 제거(설계는 분리 섹션 요구) |

### 🔴 C-1. 루틴 생성 경로 전무 (핵심 루프 미완)

`pet_routines`에 행을 만드는 코드가 앱·마이그레이션 어디에도 없다. 신규 사용자는 오늘 탭이 영구히 빈 상태가 되어 게이트 1의 핵심 루프(루틴 체크 → 포인트 → 가족 공유)가 실사용상 동작하지 않는다.

---

## D~G. 에러 처리(57%) · 보안(57%) · 테스트(18%) · 레이어(50%)

- **에러 처리**: 코드 7종 정의 ✅ / **Sentry 초기화 0줄**(`report:true` 도달점 없음) / `routine-service`가 `slotFor` throw 전파(Result 계약 위반) / 큐 `backoffMs` 미사용·`flush()` 호출자 0
- **보안**: EXIF 소거 ✅, birthdate 차단 ✅, security definer ✅ / **Rate limit 전무**, CI(advisor·번들 스캔) 전무, comments blocks 미필터
- **테스트**: 유닛 24케이스 ✅ / **DB·통합·E2E 테스트 코드 자체가 없음** — §8.2 필수 7 시나리오 중 완전 자동화 0건. `report_tier_for`(SQL) ↔ `report-tiers.ts` 동기화가 주석 규약에만 의존
- **레이어**: domain 순수성 ✅(grep 검증) / **Presentation → lib/supabase 직접 import 3건**(TodayScreen·ProfileScreen·App) / **ESLint 설정 파일 자체가 없음**

## H. Plan FR-01~16 (62.5%)

✅ FR-02(연령 게이트), FR-05(수명주기), FR-06(멱등 루틴), FR-12(EXIF)
⚠️ 나머지 12건 — 대표 갭: FR-07(메모리 큐 사용·flush 미배선), FR-08(Realtime 0건·수락 UI 없음), FR-16(**`routine_completed` 계측 미발행** — D7/D30 산출 근거인데 track 호출 0줄), FR-13(Apple revoke TODO), FR-14(푸시 토큰 등록 0줄), FR-15(테이블만 존재)

## I. 컨벤션 (83.3%)

kebab-case·snake_case·이벤트명 ✅ / Import 순서 위반 3건 / `.env.example` 부재

---

## 발견된 결함 요약 (설계 대조 외)

| # | 결함 | 위치 | 영향 |
|:---:|---|---|:---:|
| 1 | `pet_guardians` 삽입 정책에 `pet_id` 조건 부재 → 타인 반려동물 탈취 | `0001:259-260` | **치명** |
| 2 | 루틴 생성 경로 전무 | — | 높음 |
| 3 | `toggleLike` 인자 역전(항상 liked=false) → 재좋아요 PK 충돌·취소 불가 | `FeedScreen.tsx:58` | 높음 |
| 4 | `due_notifications` 자정 wrap-around 미처리 | `0004:28-30` | 중간 |
| 5 | `routine-service.complete()` throw 전파 | `routine-service.ts:41` | 중간 |
| 6 | memorial 복원 시 알림 스케줄 미복원 | `0002:84-87` | 낮음 |
| 7 | 클라가 reports.tier placeholder 전송 | `feed-service.ts:117-119` | 낮음 |
| 8 | media-ingest 전 포맷 JPEG화(PNG 투명도 손실) | `media-ingest:49` | 낮음 |
| 9 | i18n 하드코딩 100% | 전 화면 | 중간 |

## 권고 — 우선순위

**즉시(출시 차단 해제)**: ① pet_guardians RLS 수정(create_pet RPC 통합) ② 루틴 생성 경로(종별 기본 루틴 시드+편집 UI) ③ routine_completed 계측 ④ 오프라인 큐 실배선(sqlite+flush 트리거) ⑤ DB 테스트 하네스 작성(동시성·추모·T1·연령·티어 동기화) ⑥ Sentry 초기화 ⑦ complete() throw 제거

**단기(QA 전)**: ⑧ 레이어 위반 3건 제거+ESLint 신설 ⑨ 미구현 화면(작성·수락·포인트·동의 관리) ⑩ 낙관적 UI·완료자 이름·오프라인 배지·추모 섹션 ⑪ .env.example+CI ⑫ toggleLike 수정 ⑬ transfer_pet 구현 또는 이관 명시 ⑭ comments blocks 필터 ⑮ 자정 wrap-around ⑯ 재인증+keep_posts UI

**백로그**: i18n, Realtime, rate limit, E2E, admin, user_settings/feed_events, 외부 의존(소셜 로그인·FCM·Apple revoke)

## 설계 문서 갱신 필요 (10건)

posts.author_id nullable 정정 / set·undo_memorial "클라 UPDATE+트리거 강제" 방식 확정 / invite 코드 링크 방식 정정 / undo 24h 창 확정 / 익명화="completed_by NULL" 정정 / imagescript·raw body 확정 기록 / 5탭 IA·테마 토큰·아이콘 반영 / user_settings·feed_events 범위 재확정 / DB 테스트 실행 계획 / Pipeline Phase 2 상태 갱신

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-08-07 | Initial gap analysis — Match Rate 61.0% | gap-detector |
