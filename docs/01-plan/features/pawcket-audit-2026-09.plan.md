# Pawcket 외부 점검(2026-09) 결함 처리 계획

> 상태: **검토 확정, Batch 1·2·3 완료 + 실기기 확인** (2026-09-20, preview 빌드 f2099ff5). 남은 것은 제외·보류 항목(#18 FCM, 의존성, 토큰 저장)뿐.
>
> Batch 1 결과: 0037(XP 키 + 소급 적립, pgTAP 26 7건) · 0038(complete_routine 검증, pgTAP 27 13건) · `hasProfile(userId)` + 확인 실패 재시도 화면(vitest 3건) · flush 폐기 계측 `queue_item_dropped` · push-dispatch `{sent:0, would_send}`. 날짜 창은 ±3일로 시작(계획 §5). 0037·0038은 preview·production에 적용 완료(함수 md5 3환경 일치).
>
> Batch 2 결과: 0039(timezone 트리거 + `local_time_safe` + reports 강제 + `create_post` RPC, pgTAP 28 15건) · 생년월일 `toLocalISODate`(vitest 4건) · video-ingest `mp4.ts` 박스 워크(deno test 7건, 통합 픽스처 갱신) · 클라 게시물/숏폼 생성이 RPC 사용. 발견: `profiles_update_own` 정책의 자기 서브쿼리가 authenticated UPDATE에서 42P17 재귀 — 앱은 직접 UPDATE를 안 해 잠재, 별도 작업으로 분리.
>
> Batch 3 결과: #23 숏폼 신고 결과 검사 · #28 초대 클레임 일시 오류 시 코드 보존 + 5s/10s/20s 재시도 · #20 0040 `set_care_reminder` RPC(pgTAP 29 7건) · #19 `TimeInputSheet`(시·분 칩, iOS/Android 공통) · #24 공유 뷰어에 좋아요·저장·댓글·작성자 프로필 · #25 `PostVideo`(expo-video, 커버+탭 재생)로 카드·상세의 영상 · #26 프로필 그리드 keyset 무한 스크롤 + 댓글 50개 페이지 '이전 댓글 더 보기' · #29 펫 없이 길동물만 돌봐도 전환기 표시 · #30 flush가 큐를 비울 때까지 반복 + 오프라인은 `later`(attempts 미소모) + backoff 타이머 재시도(vitest 4건) · #21 동의 관리에 위치 계열 노출 · #33 댓글 신고·본인 삭제 · 추가1 숏폼 `useIsFocused` · 추가3 sqlite 폴백 Sentry 보고 + 1회 안내 · 추가4 미션 인증샷은 완료한 펫 명의 고정.
> 대상: 전달받은 점검 보고서의 #13~#33 + 의존성 경고 + "추가 검증 필요" 4건. **#1~#12는 2026-09-20에 추가 전달됨 — §6 참조.**

## 1. 교차 확인 결과

보고서 항목을 저장소 코드로 대조했다. 아래 표의 "확인"은 이 계획을 쓰며 코드를 직접 읽어 사실임을 본 것이다.

| # | 심각도 | 요지 | 확인 | 근거 |
|---|---|---|---|---|
| 13 | P1 | `complete_routine`이 guardian만 검사 — 루틴 소속·활성·slot_key·날짜 미검증 → 임의 slot_key로 포인트/XP farming | ✅ | 0016:195~ |
| 14 | P1 | `hasProfile`이 user_id 필터 없이 `maybeSingle()` — 공동 보호자면 2행 → 오류 → false → 가입 화면 | ✅ | auth-service.ts:45 |
| 15 | P2 | 같은 함수가 네트워크/서버 오류도 false로 → 미가입 오인 | ✅ | auth-service.ts:46 |
| 16 | P2 | 생년월일 `toISOString().slice(0,10)` → KST 자정이 UTC 전날 | ✅ | auth-service.ts:258 |
| 17 | P1 | `pet_xp_ledger unique(source_type, source_id, reason)`에 pet_id 없음 → 챌린지 참가 XP가 첫 펫만 | ✅ | 0016:19, 0017:104 |
| 18 | P1 | push-dispatch가 `console.log`만 하고 sent 증가 | ✅ (TODO 명시) | push-dispatch:23 |
| 19 | P2 | 돌봄 알림 시간 편집이 `Alert.prompt`(iOS 전용) | ✅ | AnimalProfileScreen:165 |
| 20 | P2 | 알림 교체가 DELETE→INSERT 2요청, 실패 시 기존 소실 | ✅ | care-service.ts:574 |
| 21 | P2 | 위치 동의를 받지만 동의 관리 화면이 location 계열을 항상 숨김 | ✅ | ConsentSettingsScreen:45 |
| 22 | P2 | `profiles.timezone` 무제약 text → `due_notifications`의 `at time zone` 전체 오류 | ✅ | 0032:155 |
| 23 | P2 | 숏폼 신고 `.then`이 `result.ok` 미검사 → 실패도 "접수" | ✅ | ShortsScreen:229 |
| 24 | P2 | 공유 링크 PostCard의 좋아요·댓글·작성자 이동이 빈 함수 | ✅ | SharedLinkViewer:94 |
| 25 | P2 | PostCard·CommentsModal이 video를 `<Image>`로 그림 | ✅ | PostCard:86 |
| 26 | P2 | 프로필 게시물 20개·댓글 100개 이후 미로드 | ✅ | feed-service.ts:144,361 |
| 27 | P2 | posts INSERT 뒤 post_media INSERT 실패 시 빈 게시물 잔존(숏폼 동일) | ✅ | feed-service.ts:202 |
| 28 | P2 | 초대 클레임 일시 오류에도 pending 코드 삭제 | ✅ | PendingInviteClaimer:49 |
| 29 | P2 | 반려동물 없이 길동물만 돌보면 전환기 숨김 | ✅ | GlobalPetSwitcher:61 |
| 30 | P2 | 오프라인 큐 flush가 앱 활성 전환에서만, 20개 1배치, backoff 미연결 | ✅ | App.tsx:59, offline-queue.ts |
| 31 | P2 | video-ingest 파서가 ftyp offset·첫 `mvhd` 문자열만 봄 | ✅ | video-ingest:81 |
| 32 | P2 | reports INSERT 정책이 reporter_id만 → status/resolved_at 위조 가능 | ✅ | 0003:252 |
| 33 | P2 | 댓글 신고·본인 댓글 삭제 UI 부재 | ✅ | CommentsModal:120 |

## 2. 배치와 순서

원칙: **서버 무결성(돈·XP·권한) → 인증/온보딩 → 클라 UX** 순. 각 배치는 독립 커밋 + 마이그레이션 번호 고정 + pgTAP/vitest/E2E 회귀 후 다음 배치.

### Batch 1 — P1 (마이그레이션 0037·0038, 하루)

**#13 complete_routine 검증 강화 (0037)**
- `routines`(=`pet_routines`) 조회로 `routine_id`가 `p_pet_id` 소속이고 `active`인지 확인, 아니면 `FORBIDDEN`.
- `p_slot_key`는 루틴의 슬롯 정의(0002/0016의 `slots` 배열 또는 시간대 키)에 포함될 때만 허용 — 허용 집합은 루틴 행에서 읽는다. 자유 문자열 금지.
- `p_slot_date`는 `current_date` 기준 ±1일(사용자 timezone 반영)만 허용 — 과거 대량 삽입 차단.
- 멱등키는 `(pet, routine, date, slot)` 유니크가 이미 있으므로 유지. 검증 실패는 `P0001/FORBIDDEN`.
- pgTAP 26: 타 펫 루틴·비활성 루틴·정의 밖 slot_key·이틀 전 날짜 각각 거부, 정상 경로 유지, 포인트 원장 증가 없음.
- 클라 영향: TodayScreen이 보내는 slot_key/날짜가 규칙 안인지 확인(오프라인 큐가 며칠 뒤 flush하는 경우 ±1일 창을 넘길 수 있다 → **큐 항목은 기록 당시 날짜를 보내므로 창을 넘기면 서버가 거부** — 이 경우 큐가 영구 실패로 남지 않게 클라가 `FORBIDDEN`을 폐기 처리해야 한다. 기존 flush 로직의 오류 분류 확인 필요).

**#17 XP 원장 유니크키에 pet_id (0038)**
- `alter table pet_xp_ledger drop constraint …_source_type_source_id_reason_key; add unique (pet_id, source_type, source_id, reason)`.
- `join_challenge`의 `on conflict` 절을 새 키로. `complete_routine`/`undo_routine`의 XP insert도 동일 절 수정(source_id가 log id라 실질 영향 없지만 절이 키와 일치해야 컴파일된다).
- **데이터 보정**: 이미 참가했지만 XP를 못 받은 펫(참가 행은 있고 원장 행이 없는 조합)에 `challenge_join` 원장을 소급 삽입 — 마이그레이션에 포함(idempotent).
- point_transactions 유니크는 user 단위라 무관(확인).
- pgTAP: 두 펫이 같은 챌린지 참가 → 원장 2행, 같은 펫 재참가 → 1행.

**#14/#15 hasProfile**
- `.eq('user_id', uid).maybeSingle()`로 본인 행만. 오류는 `null`(미확정)로 반환하고 App.tsx가 `hasProfile === null`일 때 온보딩으로 보내지 않고 **재시도/대기 상태**를 유지(현재도 null 동안은 온보딩에 머무는 구조라, 오류 시 "연결을 확인해 주세요 · 다시 시도" 화면 필요 — OnboardingScreen 앞단의 얇은 상태).
- vitest: auth-service 테스트에 2행/오류 케이스. E2E 05(가족 초대) 뒤 공동 보호자 재로그인 시나리오는 두 계정이 필요해 E2E 범위 밖 → 시뮬레이터 실측으로 대체.

### Batch 2 — 서버 무결성 P2 (0039, 하루)

- **#16 생년월일**: 로컬 날짜 → `YYYY-MM-DD` 직렬화 유틸(`src/domain/date.ts`, vitest: KST 자정 케이스). 서버 `is_minor`도 date라 형식만 맞추면 된다.
- **#22 timezone**: `profiles.timezone`에 `check (timezone in (select name from pg_timezone_names))`는 불가(함수 호출 비결정) → `signup_complete`/`update_profile`에서 `perform now() at time zone p_timezone` 시도로 검증하고 실패 시 `INVALID_TIMEZONE`. `due_notifications`는 `pr.timezone`을 `coalesce(nullif(valid, ''), 'UTC')`로 감싸고, 계산을 사용자별 서브쿼리로 분리해 한 행 오류가 전체를 죽이지 않게(`exception when others` 래핑 함수).
- **#32 reports**: INSERT 정책 `with check (reporter_id = auth.uid() and status = 'pending' and resolved_at is null and resolved_by is null)` + BEFORE INSERT 트리거에서 강제 초기화(정책이 못 잡는 default 우회 대비). pgTAP: actioned로 넣으면 거부.
- **#27 게시물+미디어 원자성**: RPC `create_post(p_body, p_kind, p_challenge_id, p_media jsonb)` 한 트랜잭션. 클라 `feedService.createPost`·`shortsService.upload`가 RPC 호출로 교체(영상은 EF 저장 후 RPC). 기존 INSERT 정책은 유지(RPC는 definer 아님, invoker로 RLS 통과).
- **#31 MP4 파서**: 최상위 box 워크(size/type, 64bit size 지원) → `moov` 안의 `mvhd`에서만 duration, `trak/mdia/hdlr = 'vide'` 트랙 1개 이상 필수, `mdat` 존재. 위치 스캔은 유지. vitest 통합 테스트에 48바이트 가짜 입력 거부 케이스 추가.

### Batch 3 — 클라 UX P2 (여러 커밋, 2~3일)

- **#23** 숏폼 신고 `result.ok` 검사(홈 피드와 동일 처리).
- **#28** 클레임 성공·`INVITE_INVALID`·`INVITE_SELF`일 때만 저장 코드 삭제, 일시 오류는 보존 + 다음 활성화에 재시도.
- **#20** 알림 교체를 RPC(`set_care_reminder`)로 한 트랜잭션, 화면에서 HH:MM 검증.
- **#19** Android 시간 입력: `Alert.prompt` 대신 공용 `TimeInputSheet`(BottomSheet + 시/분 피커) — iOS도 통일.
- **#24/#25** SharedLinkViewer에 likes/saves 조회·토글·댓글 모달·작성자 프로필 연결; PostCard·CommentsModal에 `media_type === 'video'`면 `VideoView`(muted, 탭 재생) — poster_path 우선 표시.
- **#26** `listPetPosts` keyset 페이지네이션 + 프로필 그리드 `onEndReached`; 댓글은 최신순 + "이전 댓글 더 보기".
- **#29** 전환기는 `active || activeAnimal || cared.length > 0`이면 표시.
- **#30** `@react-native-community/netinfo` 없이: 큐 flush 실패 시 `backoffMs`로 재예약(타이머), flush는 큐가 빌 때까지 배치 반복. 네이티브 의존성 추가는 하지 않는다.
- **#21** 동의 관리에서 location 계열 표시(돌봄 기능이 열렸으므로) — 철회 시 `useCareLocation`이 좌표 사용을 멈추는지 확인.
- **#33** 댓글 행에 신고(`report('comment')`)·본인 삭제 메뉴.

### 제외·보류

- **#18 푸시 발송**: FCM 프로젝트·서비스 계정·APNs 키가 필요(외부). 코드는 `sent` 대신 `would_send`로 정직하게 바꾸는 최소 수정만 Batch 1에 포함.
- **의존성 경고**: `npm audit`의 fixAvailable 자동 적용 금지. Vitest 2→3, Vite 5→6은 별도 브랜치에서 테스트 스위트 전체 통과를 조건으로 승격. image-size/postcss는 Expo 상위 버전에 묶여 있어 Expo SDK 업그레이드 트랙에서 처리.

## 3. "추가 검증 필요" 4건 — 확인 방법

1. **숏폼 탭 이탈 시 재생 지속**: `useIsFocused()`를 재생 조건에 AND — 실측: 소리 켠 채 탭 전환. 저비용이라 Batch 3에 포함.
2. **토큰 평문 저장**: `expo-secure-store`로 세션 KV 이전은 네이티브 의존성 추가(재빌드) → 별도 결정. 현재는 OS 샌드박스에 의존.
3. **SQLite 실패 시 메모리 큐 폴백**: 폴백 진입 시 사용자 배너("오프라인 기록이 이 세션에만 저장돼요") + Sentry 보고. 실기기 DB 실패 주입은 어렵고, vitest로 폴백 분기만 검증.
4. **미션 대상 vs 게시 주체 불일치**: TodayScreen의 fallback 펫을 PostEditor 초기값으로 명시 전달(`initial.petId`) — Batch 3.

## 4. 회귀 시나리오(보고서 제안 순)

가족 공동 보호자 재로그인(#14) · 계정 A→B 전환 · 오프라인 5회 복귀/돌봄 중복(#13 창 규칙과 충돌 여부) · 두 펫 동일 챌린지 참가(#17) · 신고 후 작성자 재공개(#32) · 첨부 저장 실패(#27) · 계정 삭제 1,001개 미디어 보존.

## 5. 리스크

- 0037의 slot_key/날짜 검증은 **오프라인 큐의 늦은 flush를 거부**할 수 있다 — 창을 ±1일이 아니라 ±3일로 시작하고 계측(`routine_complete_rejected`)으로 실제 분포를 본 뒤 조인다.
- 0038 유니크키 교체는 production 원장에 중복이 없어야 한다(현재 구조상 중복 불가 — 마이그레이션에 사전 assert).
- RPC로의 전환(#27·#20)은 클라 배포와 서버 적용 순서가 자유롭도록 기존 INSERT 경로를 한 버전 동안 유지한다.

## 6. 추가 전달분 #1~#12 (2026-09-20 접수, 코드 대조 완료) — 상태: **검토 확정, Batch 4·5·6 완료 (2026-09-20)**

보고서 기준일(09-10) 이후 Batch 1~3이 들어갔지만 #1~#12는 그대로 남아 있음을 현재 코드로 확인했다. #11만 부분 완화(`later` 결과·onDrop 계측).

| # | 심각도 | 요지 | 확인 | 근거 |
|---|---|---|---|---|
| 1 | P1 | 작성자가 like_count/comment_count를 음수로 UPDATE 가능 → `for_you_feed`의 `ln(1+x)` 오류로 추천 전체 실패 | ✅ | 0015:47 정책이 열을 제한하지 않음, 0009 테이블 전체 UPDATE grant, 0036:34 |
| 2 | P1 | hidden_pending/removed 자기 글을 published로 되돌리고 featured=true 가능 | ✅ | 0015:47 `with check status in ('published','deleted')`, 이전 상태 미검사 |
| 3 | P1 | 차단이 한 방향만 — blocks RLS가 본인 행만 보여 B 세션의 양방향 NOT EXISTS가 A→B 행을 못 봄 | ✅ | 0003:210 `blocks_own`, 0015:37 |
| 4 | P1 | 프로필 없이(가입 미완·연령·동의 미검증) `create_pet` 등 핵심 RPC 사용 가능 | ✅ | 0026:989 auth.uid만 검사 |
| 5 | P1 | `get_sighting_coords`가 suspended 동물 원좌표를 trusted에게 계속 반환 | ✅ | 0026:849 |
| 6 | P1 | video-ingest 위치 스캔이 ©xyz·quicktime 키 2패턴뿐 — XMP GPS 미탐지 | ✅ | video-ingest/index.ts `findLocationMetadata` |
| 7 | P1 | account-delete 미디어 list limit 1000 1회, list/remove 오류 무시 | ✅ | account-delete/index.ts:60 |
| 8 | P1 | keep_posts=true여도 미디어 전부 삭제 | ✅ | account-delete/index.ts:54 |
| 9 | P1 | 계정 전환 시 QueryClient 미초기화, `['auth-uid']` staleTime Infinity로 이전 UID 재사용 | ✅ | App.tsx:48, use-auth-user-id.ts:14 |
| 10 | P1 | 오프라인 큐에 소유 userId 없음 → 다른 계정 세션에서 flush | ✅ | offline-queue.ts, queue-singleton.ts |
| 11 | P1 | 5회 재시도 후 영구 삭제, 사용자 미고지 | 부분 완화 | Batch 3: TIMED_OUT은 `later`(attempts 미소모), MAX_ATTEMPTS 폐기는 계측+Sentry. **비타임아웃 네트워크 오류('retry')는 여전히 소모, 사용자 고지 없음** |
| 12 | P1 | log_care `logged:false`(90분 중복 확인 필요)를 flush가 done으로 처리 → 기록 소실 | ✅ | queue-flush.ts 핸들러가 error만 검사, 0027:100 |

### Batch 4 — 서버 정책·RPC (마이그레이션 0043, pgTAP 31) — ✅ 완료 (2026-09-20)

구현 차이: #1·#2 가드는 `pawcket.internal` 플래그 대신 `current_user = 'authenticated'` 판정(definer 함수는 current_user가 달라 자동 통과, auth.uid()는 definer 안에서도 같아 기준 불가). #4는 RPC 재정의 대신 14테이블 BEFORE INSERT 트리거. #3 정책 서브쿼리가 RLS를 타는 문제로 `post_author_blocked` definer 헬퍼 추가. `for_you_feed` 방어 항은 비음수 제약으로 대체.

- **#1 카운터 보호**: `posts` BEFORE UPDATE 트리거에서 `like_count`·`comment_count`·`featured`가 `auth.uid()` 세션(=일반 사용자)에서 바뀌면 거부(`FORBIDDEN`). 카운터 트리거(`tg_like_count`·`tg_comment_count`)는 definer라 `auth.uid()`가 있어도 통과해야 하므로 **세션 변수 `pawcket.counter_update`를 세우는 방식** 대신 단순 규칙: 카운터 트리거 함수가 `set_config('pawcket.internal','1',true)`를 켜고, 보호 트리거는 그 값이 없을 때만 막는다. 추가로 `check (like_count >= 0 and comment_count >= 0)` 제약. `for_you_feed`는 `ln(1+greatest(like_count,0))`로 방어.
- **#2 상태 되돌림 차단**: 같은 트리거에서 `old.status in ('hidden_pending','removed')`이면 일반 세션의 status 변경 거부, `featured` 변경 거부. 정책의 `status in ('published','deleted')`는 유지.
- **#3 양방향 차단**: `blocks`에 `blocks_see_blocked_by` SELECT 정책(`blocked_id = auth.uid()`)을 열면 B 세션에서 A→B 행이 보여 기존 NOT EXISTS가 동작한다 — 단 **차단당했음을 노출**하는 부작용이 있으므로, 대신 `is_blocked_either(a uuid, b uuid)` security definer 함수를 만들고 posts/comments SELECT·comments/likes INSERT 정책이 이를 호출하도록 교체(0015·0003 정책 재정의 — 최신 본문 기준, 규약 준수). pgTAP: B 세션에서 A 글 0행, B의 댓글·좋아요 INSERT 42501.
- **#4 가입 완료 강제**: `require_profile()`(profiles 행 존재 검사, 없으면 `CONSENT_REQUIRED` 힌트) 헬퍼를 `create_pet`·`create_post`·`join_challenge`·`register_community_animal`·`log_care`·`confirm_sighting`·`complete_routine` 진입부에 추가. posts/comments/likes INSERT 정책에도 `exists (select 1 from profiles where user_id = auth.uid())` 병기. 클라: `CONSENT_REQUIRED` 수신 시 온보딩 프로필 단계로 이동(App 게이트가 이미 hasProfile로 막고 있어 정상 경로 영향 없음).
- **#5 suspended 좌표 차단**: `get_sighting_coords`에 동물 status 검사 — `suspended`·종결 상태면 본인 기록이라도 `ANIMAL_SUSPENDED`. pgTAP 18에 케이스 추가.

### Batch 5 — Edge Functions (#6·#7·#8, 재배포) — ✅ 완료 (2026-09-20)

구현 차이: `loci`는 부분열이 아니라 udta 박스 워크로만 판정(“velocity” 같은 본문 오탐 방지). 삭제 순서는 pets → 보존 경로 → 미디어 → 게시물 → auth. EF 통합 테스트(로컬 storage)는 여전히 CI 잡 범위.

- **#6 위치 메타 스캔 확장**: 패턴 목록으로 정리 — `©xyz`, `com.apple.quicktime.location`, XMP `GPSLatitude`/`GPSLongitude`/`exif:GPS`, `<location`(XMP dc), `loci` atom(3GPP), `uuid` 박스 안 XMP. mp4.ts에 `udta`/`meta` 박스 워크 추가는 후속. deno test에 각 패턴 거부 케이스. 보수적 거부 원칙 유지(오탐은 거부).
- **#7 미디어 삭제 완결**: `list`를 `offset` 페이지로 전량 순회, list/remove error는 500으로 중단(auth 삭제 전에). 순서를 **미디어 → 게시물 → auth**로 두고 각 단계 실패 시 중단(부분 삭제 상태를 로그에 남김).
- **#8 keep_posts 미디어 보존**: keep_posts면 `post_media.storage_path`(보존 게시물 소속)와 `pets.avatar_path`(공동 펫)를 제외 목록으로 만들어 나머지만 삭제. pgTAP 05 + EF 통합 테스트(로컬 storage 필요 — CI 잡).

### Batch 6 — 클라이언트 세션·큐 (#9~#12) — ✅ 완료 (2026-09-20)

구현 차이: #12는 큐에 `needs_confirm` 상태로 남기는 대신 큐에서 내리고 오늘 탭 배너로 "최근 같은 기록이 있어 저장되지 않았어요, 필요하면 다시 기록"을 알린다(온라인 경로의 확인 시트를 큐에서 재현하려면 화면 간 상태 전달이 필요해 후속). #11의 폐기 배너도 같은 배너(`today-dropped-badge`, 세션 메모리, 탭하여 닫기). 큐 소유자는 네트워크 없는 `getSession`으로 적는다.

- **#9 계정 전환 캐시**: `onAuthStateChange`에서 사용자 id가 바뀌거나 null이면 `queryClient.clear()` + `['auth-uid']` 키에 userId 포함(`['auth-uid', session.user.id]`) 또는 `useAuthUserId`가 세션 이벤트를 구독. vitest: A→B 전환 시 B 조회 실행.
- **#10 큐 소유자**: `QueueItem.userId` 추가(sqlite 컬럼 마이그레이션 v2, 기존 행은 null=레거시), enqueue 시 현재 uid 기록, flush는 현재 세션 uid와 같은 항목만 전송하고 다른 uid 항목은 보류(로그아웃 시 삭제하지 않음 — 그 계정이 다시 로그인하면 전송). 로그아웃 시 flush 타이머 취소.
- **#11 재시도 소모·고지**: 네트워크성 오류(hint 없음)도 `later`로 분류(attempts 미소모), attempts는 **서버가 응답한 실패**에만 증가. MAX_ATTEMPTS 폐기 시 `onDrop`이 오늘 탭 배너("전송하지 못한 기록 N건")로 노출 — `['queue-dropped']` 캐시.
- **#12 logged:false**: flush 핸들러가 `log_care` 응답의 `logged`를 확인 — false면 항목을 큐에 남기고 `needs_confirm` 표시, 오늘/돌봄 화면이 확인 시트(기존 온라인 경로와 동일)로 `p_force` 재전송 또는 폐기.

### 순서와 검증

Batch 4(서버 P1) → Batch 5(EF) → Batch 6(클라). 각 배치: pgTAP 전 파일(`grep -l` 회귀 포함) + vitest + iOS E2E(01·02·06 오프라인·07·09) → 커밋 → 원격 적용(md5/sha 대조). #4는 기존 사용자 중 프로필 없는 계정이 있으면 차단되므로 적용 전 `select count(*) from auth.users u where not exists (select 1 from profiles p where p.user_id = u.id)`로 실측.

