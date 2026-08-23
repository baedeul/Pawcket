# Pawcket Analysis Report

> **Analysis Type**: Gap Analysis (PDCA Check)
>
> **Project**: Pawcket
> **Version**: 0.1.0 (pre-release)
> **Analyst**: gap-detector agent — 핵심 판정은 메인 세션에서 코드 재확인
> **Date**: 2026-08-24 (v2.8.0 — Act-7 반영)
> **Design Doc**: [pawcket.design.md](../02-design/features/pawcket.design.md) (**v2.1** — §3.5·§4.1·§5.2.1·§5.5~§5.7·§6.4·§8.4·§11.4 신설 / Act-7에서 §3.2 `p_as_of`·§5.3 `onEndEditing`·§8.4 14흐름·22파일 246·§11.4 Act-7 행 갱신)
> **Plan Doc**: [pawcket.plan.md](../01-plan/features/pawcket.plan.md) (v2.0)
> **Overall Match Rate**: **92.8%** (✅144 / ⚠️22 / ❌1, 167항목) — **90% 게이트 유지**
> **산정 이력**: baseline 리셋 → 61.5% → 70.1% → 79.1% → 82.9% → 81.2% (전면 재스캔 하향) → 82.5% (v2.5.0 QA 대행) → 86.8% (v2.6.0 — Design v2.1 기준 재산정) → 90.4% (v2.7.0 — Act-6) → **92.5% (v2.8.0 — Act-7: 흐름 15 신설·흐름 02/08 왕복 완주·`get_streak` as-of 인자 + pgTAP 12 경계 2, ⚠️→✅ 7건 / 분모 불변 167)** → **92.8% (v2.8.1 — H-49 흐름 01 재전송·스팸 카드 단언을 실제로 추가하고 재실행 green, ⚠️→✅ 1건)**

---

## 0. 총괄 Match Rate (v2.8.0 — Act-7 반영)

| 카테고리 | 항목 | ✅ | ⚠️ | ❌ | 비율 | v2.7 | v2.6 |
|---|:--:|:--:|:--:|:--:|:--:|:--:|:--:|
| A. 전환 스키마 (0013~0023) | 20 | 20 | 0 | 0 | **100%** | 100% | 92.5% |
| B. API (RPC v2·신규·EF) | 11 | 9 | 2 | 0 | **90.9%** | 90.9% | 90.9% |
| C. 화면·컨텍스트 (§5.1~§5.4) | 26 | 23 | 3 | 0 | **94.2%** | 90.4% | 86.5% |
| D. 에러 처리 (§6.1~§6.3) | 6 | 5 | 1 | 0 | **91.7%** | 91.7% | 83.3% |
| E. 테스트 계획 (§8.1~§8.3) | 17 | 13 | 4 | 0 | **88.2%** | 85.3% | 85.3% |
| F. Plan FR-01~28 | 28 | 21 | 6 | 1 | **85.7%** | 83.9% | 82.1% |
| G. 레이어·컨벤션 (§9) | 9 | 9 | 0 | 0 | **100%** | 100% | 94.4% |
| **H. v2.1 보강 (§3.5·§4.1·§5.2.1·§5.5~§5.7·§6.4·§8.4)** | **50** | **44** | **6** | **0** | **94.0%** | 90.0% | 85.9% |
| **전체** | **167** | **144** | **22** | **1** | **92.8%** | 90.4% | 86.8% |

산식(v0.1부터 동일): `(✅ + ⚠️×0.5) / 전체` = (144 + 11) / 167 = 155 / 167 = **92.8%** (v2.8.1 — H-49 반영; v2.8.0 시점은 154.5/167 = 92.5%).

**분모 불변(167)**: v2.8.0은 항목을 신설하지 않았다 — v2.7.0과 **항목 단위 비교가 그대로 유효**하다.

**분모 변경(163 → 167)**: Design v2.1 §5.6.7(로그인·온보딩 재디자인)을 H-47~H-50 4항목으로 추가했다. 그 밖의 항목 구성은 v2.6.0과 동일하므로 **v2.6.0과의 비교는 항목 단위로 그대로 유효하다**.

**앞선 분모 변경(117 → 163, v2.6.0)**: Design v2.1이 신설한 §3.5·§4.1·§5.2.1·§5.5~§5.7·§6.4·§8.4를 카테고리 H로 추가한 결과다. v2.5.0 이전과의 비교는 **카테고리 비율로** 하는 것이 정확하다.

### Act-7 반영 내역 (v2.8.0 — 90.4% → 92.5%, ① 코드 축을 거의 비웠다)

**이번 사이클의 실행 근거 (2026-08-24)**
- **Maestro iOS 14흐름 green** — 스위트가 13 → 14로 늘었다(신규 `15-profile-edit`, `scripts/e2e.sh:35` 등록). 전체 실행 11 green + 순서 의존 13·14·15는 지정 순서 재실행(`01 10 11 13 14`·`01 13 14 15`)에서 green. 이 순서 의존(13·14가 10·11의 contributor 상태를 전제)은 `.maestro/README.md:493`에 규약으로 올라갔고, GoTrue `/otp` 10초 타임아웃은 환경 이슈로 `:494`에 명시됐다
- **pgTAP 22파일 plan 합계 246** — 12가 6 → 8(타임존 경계 2). `select plan(`를 22개 파일에서 실측 합산해 246 확인
- **vitest 114 passed**(H-11 폴백 1건 합류) · 0033 로컬·preview 적용 — **production 미적용**

**⚠️→✅ 7건 (근거 확보)**

| 항목 | 근거 |
|---|---|
| C-21 프로필 편집 저장 경로 | 신규 `15-profile-edit.yaml` — `profile-manage`(:24) → `profile-edit`(:26-31) → `edit-profile-bio` 입력(:38-47) → `edit-profile-save`(:49) → 시트 닫힘(:53-56) → **본문 'E2E 프로필 편집 테스트' 가시(:57)**. `updateProfile` 왕복이 처음 실행됐다 |
| H-13 본문 수정 `EditPostModal` | 흐름 08:155-181 — `post-menu` → '수정' → `edit-post-sheet`·`edit-post-input`·`edit-post-save` → **'산책 인증 완료! 수정판' 가시**. 이어서 :184-196이 같은 글을 삭제해 **수정 → 삭제가 한 흐름에서 순차 검증**된다 |
| H-14 `routine_proof` 인증 게시물 | 흐름 02:60이 `proof-confirm`을 **탭해** `post-editor`(:62) → `composer-body-input`(:72-77) → `composer-submit`(:80) → `publish-success` + '미션 인증샷 🐾'(:82-86) → `publish-home`(:87) → `1 / 5 완료`(:89-91)·`🔥 1일`(:93-97), undo 후 `0 / 5 완료` 복원(:111-113). **존재 단언이 왕복 실행으로 교체됐다** |
| E-15 스트릭 타임존 경계 | `0033:13`이 `get_streak(uuid)`를 DROP하고 `:15`가 `get_streak(p_pet_id uuid, p_as_of timestamptz default now())`로 재정의(`:22` `(p_as_of at time zone tz)::date`) → `12_streak.test.sql:81-96`이 23:50 완료 후 **00:10(+09) 조회에서 연속 2 유지**를, `:98-108`이 하루 공백 시 0을 assert. **v2.7.0이 "함수 시그니처 변경이 선행 조건"이라고 적은 그 선행 조건이 이번에 실행됐다** |
| FR-22 스트릭 | E-15 해소로 마지막 사유 소멸 — pgTAP 12(plan 8) + 흐름 02의 `🔥 1일` 단언 |
| H-11 별명 맵 실패 폴백 | `care-service.test.ts:253` `describe('careService.listNearby — 별명 맵 실패 폴백 (H-11)')` — 설계대로 빈 맵으로 폴백하는 경로가 처음 테스트를 받았다 |
| C-25 온보딩 handle "실시간" 검사 | **설계가 코드로 역동기화됐다** — `pawcket.design.md:529`가 "`check_handle` onEndEditing 시 가용성 확인(타자마다 호출하지 않음 — 30/h rate limit이 사유)"으로 확정. 코드 변경 없이 "설계≠구현" 사유가 소멸한 유일한 유형 |

**호환성 확인**: 시그니처 교체에도 앱 호출부는 무수정 — `xp-service.ts:29`가 `{ p_pet_id }`만 넘기고 기본 인자로 해소된다. `12_streak.test.sql:115`가 1인자 호출을 함께 assert해 기존 계약의 무회귀를 가드한다.

**Act-7 주장 1건이 파일에 없다 (H-49 ⚠️ 유지)**

`.claude/agent-memory/bkit-pdca-iterator/pawcket-act7-gap-closure.md:44`는 흐름 01 verify 단계에 `.*후 다시 보내기`·'메일이 보이지 않나요?' 단언을 추가했다고 기록하지만, **`.maestro/` 전체에 두 문자열이 0건**이다(문자열은 `OnboardingScreen.tsx:437,457`과 설계 `:642`에만 존재). 흐름 01은 `onboarding-otp-input` 단언(:86-87) 직후 곧바로 `runScript`(:92)로 넘어간다 — 반영 누락 또는 되돌림이다. **H-49는 ⚠️로 유지하고 ①에 남긴다.** "코드가 있다는 것은 ✅의 근거가 아니다"의 이번 변형은 **"기록이 있다는 것도 근거가 아니다"**였다.

**⚠️ 유지하되 사유가 좁아진 것 3건**
- **H-50**: ② 이메일 1/2가 실행됐다 — 흐름 01:47-73(빈 제출 → '이메일로 시작하기' → `bad@x` → '이메일 형식을 확인해 주세요' → '이메일 지우기' → hideKeyboard → '다른 방법으로 계속하기' → main). 잔여는 ④ 소셜 연결 오버레이뿐이고 실계정 의존이라 **항목 축이 ①에서 ②로 완전히 옮겨졌다**
- **H-29**: `EditPostModal` 절반이 닫혔다(H-13). 잔여는 ShareSheet 6종 + `edit-post-cancel` — 숏폼 공유가 **네이티브 Share 시트**라 앱 testID로 잡히지 않는다(②)
- **H-44**: 설계 §8.4.2 헤더가 **22파일 plan 246**으로 실측과 일치(`pawcket.design.md:790`), §8.4.1도 14흐름으로 갱신(`:761`·15행 `:779`). 잔여 ⓐ `:796`의 19행이 아직 `14`(실제 16 — 헤더 합계만 맞고 항목 행이 2 어긋난다) ⓑ `supabase test db` 전 파일 회귀는 여전히 docker 마운트로 막힘(②)

**미해소로 남긴 것 (사유 명시)**
- **0033 production 미적용** — 로컬·preview까지. 점수 항목은 아니지만 **3환경 정합(H-7의 규약)이 이 마이그레이션에서만 깨져 있다**. 배포 시 `get_streak(uuid)` DROP이 선행되므로 순서 주의
- 기기·EAS 벨트(🔴#15) · 푸시(#8) · 실계정 로그인(#11) · 법무·운영(#12) — **Act-7은 한 건도 건드리지 않았다**
- ShareSheet(네이티브 시트) · For You 무한 스크롤(시드가 페이지 크기 미만) · `care-nearby-error`(결정적 트리거 없음)

**설계 역동기화 백로그 (신규 2건)**: §8.4.2 19행 `14` → `16` · §5.7의 `proof-skip`이 흐름에서 사라졌다(흐름 02가 `proof-confirm` 2회 탭으로 교체) — ★ 표기 99종 중 실제 단언은 97종

### Act-6 반영 내역 (v2.7.0 — 86.8% → 90.4%, 90% 게이트 통과)

**이번 사이클의 실행 근거 (2026-08-23)**
- **Maestro iOS 13/13 green** — 최종 회귀는 11흐름 green + 08·10 재실행 green(10의 1차 실패는 로컬 DB 지연, 코드 무관)
- **pgTAP 22 신설 18 ok**(`supabase/tests/22_handle_reports_media.test.sql`) + **19 확장 16 ok**(별명 우선 분기 포함) — psql 직접 실행. `supabase test db` 전 파일 회귀는 여전히 docker 마운트로 막혀 있다
- tsc(strict)·eslint 클린 — **신규 룰 2종을 포함한 상태로** 통과

**⚠️→✅ 13건 (근거 확보)**

| 항목 | 근거 |
|---|---|
| A-18 `check_handle` | pgTAP 22 ① — 가용/중복/형식 + `pets`↔`community_animals` 교차 네임스페이스 |
| A-19 comments `author_pet_id` 정책 | pgTAP 22 ② — 필수 + 내 펫만(0015 정책 자체를 겨눈 첫 assert) |
| A-20 reports pet 대상 + 0019 숏폼 DDL | pgTAP 22 ③④ — `target_type='pet'` 수용 · `media_type` check · `duration_seconds` 범위 · `posts.kind` |
| C-22 펫·게시물 신고 진입점 | `PostCard.tsx:143-151`이 `onShare` 유무와 무관하게 신고 버튼을 항상 렌더(배타 조건 제거) + `SharedLinkViewer.tsx:98,110-121`이 실제 `ReportSheet` + `submitReport`를 마운트(무동작 해소). 같은 ReportSheet 경로는 흐름 09가 실행 |
| C-26 챌린지 상세·목록 화면 | 흐름 08:44-82가 `challenge-list`·`-list-back`·`-detail`·`-detail-back`·`-checkin-photo`·`-checkin-text`·`-checkin` **7종을 단언**하고 SwipeBack으로 상세를 닫는다 |
| D-6 §6.2 throw 금지 강제 | `eslint.config.js:72-78` `no-restricted-syntax` ThrowStatement @ `**/services/**` — **문서에만 있던 규약이 실제 게이트가 됐다** |
| G boundary 커버리지 | `eslint.config.js:40-44` — `features/**/components/**`가 supabase 직접 import 금지 대상에 합류(위반 0을 가드가 지킨다) |
| FR-11 신고 3티어·차단·숨기기 | 진입점 결함 해소(C-22) + pgTAP 22 ③이 `target_type='pet'` 수용을 실증. 잔여 T2 **운영 판정 규칙은 코드 밖**(③축, 🔴#12) |
| H-6 `due_notifications` 별명 우선 | `19_care_task_reminders.test.sql:141-157` — 별명 부여 시 별명이 실리고, 삭제하면 공용 이름으로 폴백 |
| H-15 `MEDIA_REJECTED` Sentry 보고 | `feed-service.ts:177,183-187` · `care-service.ts:224,231-236,239` — `report: true` + `reported()`. **설계 §4.1과 코드가 처음으로 같은 말을 한다** |
| H-25 `SwipeBack` 제스처 | 흐름 08:70-76 — 좌측 2%(20pt 캡처 스트립)에서 시작해 dx>80pt를 넘기고 `challenge-detail` notVisible까지 |
| H-35 모달 공통(챌린지 상세·목록) | C-26과 동일 근거 |
| H-38 조회 실패 throw + retry(§6.4) | `GlobalPetSwitcher.tsx:30-40` — `['pets']`가 `throw` + `retry: 2`. **§6.4 위반 0건** |

**신규 항목 4건 — Design v2.1 §5.6.7 로그인·온보딩 재디자인**: 시안 6화면 + 준비 3/3을 H-47~H-50(✅2 / ⚠️2)으로 분해했다. 상세는 아래 **H-10** 절.

**실행이 찾은 실결함 1건 (수정 완료)**
- **챌린지 목록 → 상세가 열리지 않았다.** iOS에서 형제 Modal은 뜨지 않는다. `FeedScreen.tsx:331-356`이 목록이 열려 있는 동안에는 `ChallengeDetailModal`을 `ChallengeListScreen`의 Modal **안에 중첩**하도록 바꾸고(`ChallengeListScreen`이 children을 받는다), 목록이 닫혀 있을 때는 기존 형제 배치를 유지한다(`:381-`). **흐름 08의 신규 단언 7종이 아니었으면 드러나지 않았을 경로다** — "코드가 있다는 것은 ✅의 근거가 아니다"의 이번 사이클 사례.

**미해소로 남긴 것 (사유 명시)**
- **스트릭 타임존 경계(E-15·FR-22)**: `get_streak`에 기준 시각 파라미터가 없어 23:50/00:10을 pgTAP에서 결정적으로 만들 수 없다. **함수 시그니처 변경(as-of 인자)이 선행 조건** — 테스트만으로는 닫히지 않는다.
- **C-25 온보딩 handle 검사**: ProfileStep에도 가용성 힌트가 붙었지만(`OnboardingScreen.tsx:621-637,750`) 여전히 `onEndEditing`이다. `check_handle` rate limit(30/시간) 때문에 매 키 입력 조회를 피한 **의도적 선택** — 설계 §5.3의 "실시간" 문구를 코드에 맞춰 역동기화해야 한다.
- ShareSheet 6종(흐름 09) — 숏폼 공유는 **네이티브 Share 시트**라 앱 testID로 잡히지 않는다 · For You 스크롤(시드가 페이지 크기 미만) · `care-nearby-error`(결정적 트리거 없음) · 기기·EAS 의존 전부(🔴#15).

**설계 역동기화 백로그 추가**: §5.3 handle "실시간 검사" → `onEndEditing`(rate limit 사유) · §8.4 pgTAP 목록 "21파일 plan 224" → **22파일 244**(22 신설 18 + 19가 14→16).

### v2.6.0 재산정 (Design v2.1 기준)

**이번 세션의 실행 근거 (2026-08-23)**
- **Maestro iOS 13/13 green** — 흐름 01~05·07~14 (`scripts/e2e.sh:37-42`), iOS 시뮬 + 로컬 Supabase
- **pgTAP 17~21 psql 직접 실행 — 102 ok / 0 not ok** (17=39·18=25·19=14·20=12·21=12). **21파일 전체(plan 합계 224) 회귀는 이번에 돌지 않았다** — `supabase test db`가 docker 마운트 문제로 막혀 있다(01~16의 마지막 실행 근거는 Act-5)
- **vitest 113 passed / 8 skipped (18파일)**, tsc(strict)·eslint 클린
- **0032 3환경 적용 확인** — 로컬·preview(`yuowtahjkfzqhcgqluoi`)·production(`obvptavokimkssaxdmdf`)
- **시뮬레이터 수동 확인** — 고양이 등록 시 헤더 `까망이 · @animal_d575499ede · 공용 이름 animal_d575499ede`, 지도 핀 title = 별명, 스위처 행 = 별명

**⚠️→✅ 9건 (근거 확보)**

| 항목 | 근거 |
|---|---|
| A 팔로우 카운터 감소 | pgTAP `09_social_graph.test.sql:120-129` — 언팔로우 시 `follower_count` 감소 assert (Act-1에 추가됐는데 판정이 갱신되지 않았다) |
| A For You 커서 | 0023 오프셋 전환 + pgTAP `14_for_you_pagination.test.sql`(6 assert, ⑤ 숏폼 제외 가드) + 설계 §4.1이 오프셋을 정본으로 역동기화 — "설계≠구현" 사유 소멸 |
| C 행위 주체 인지 | 설계 §5.2.1이 "○○(으)로 활동 중" 4시점 표시를 **스위처 FAB 라벨**로 재정의 → `GlobalPetSwitcher.tsx:64`, 인사말 `FeedScreen.tsx:206-208`, 흐름 14가 전환 후 표기까지 단언 |
| C Today 컨텍스트 | 설계 §5.2·§5.6.2가 "미션은 활성 펫과 독립 + 펫 카드 탭 전환"을 확정 — 코드와 일치, 흐름 01·02 실행 |
| C 발견 검색 | 종 검색 구현(`discover-service.ts:26-30` SPECIES_TERMS) + 홈 돋보기 모달 실행(흐름 08 `home-search`·`discover-founding`) |
| C 숏폼 음소거·레일 | 흐름 09 실탭 — 좋아요 0→1 라벨 전이·댓글 작성 반영·신고 시트 T1·비소유자 `short-menu` 부재 |
| C 펫 공개 프로필 헤더 | 설계 §5.6.5 명세(XP 카드·배지 카드·통계 줄)와 코드 일치(`ProfileScreen.tsx` `ProfileHeader`), 흐름 03·04·05·14가 프로필 탭 경유 |
| F FR-10 피드 | soft delete·본문 수정·공유 시트 합류 + 흐름 08이 소유자 삭제를 실행(`post-menu` → 2차 확인 → notVisible) |
| F FR-18·26·27 | 활성 펫 컨텍스트(§5.2.1 + 흐름 14·qa-switcher) / 발견(검색·추천·Founding, 흐름 08) / 공식 시드(0021 원격 + 흐름 07 콜드스타트) |

**이번 재검증이 찾은 신규 결함 3건 (전부 코드로 닫힌다)** → **Act-6에서 3건 전부 해소**
1. **`GlobalPetSwitcher.tsx:34`의 `['pets']` 쿼리만 실패를 삼킨다** — `result.ok ? result.value : []`, retry 미지정. 설계 §6.4 "조회 쿼리는 실패를 삼키지 않는다"의 유일한 위반이다. 같은 파일 `['my-cared-animals']`(:44·:47)은 throw + retry 2로 규약을 지킨다 — **스위처가 펫 목록을 못 받으면 조용히 빈 목록이 되고 FAB이 사라진다.**
2. **`routine_proof_posted{routine_label}`에 미션명이 아니라 챌린지 제목이 실린다** — `TodayScreen.tsx:452`가 `info.challengeTitle`을 넘기는데 미션 인증 경로는 `challengeId`를 세우지 않아 **항상 null**이고, 실제 라벨(`proofRoutine`)은 :248에서 버려진다. 인증 게시 계측이 구조적으로 측정 불가다.
3. **`post-report`가 피드에서 렌더되지 않는다** — `PostCard.tsx:140-149`는 `onShare`가 없을 때만 신고 버튼을 그리는데 피드는 항상 `onShare`를 넘긴다(신고는 `share-report` 경유로만 가능). 유일하게 버튼이 뜨는 `SharedLinkViewer.tsx:93`은 `onReport={() => {}}`로 **무동작**이다.

**설계 역동기화 백로그 (코드가 정본)**: §5.5.2 `SwipeBack` 적용 목록에 `RegisterAnimalScreen` 누락 · §3.5.3 공동 프로필의 "공용 이름" 병기는 이름 헤더가 아니라 `@handle` 줄에 붙는다 · §6.4 throw 목록 6곳 → 실제 13곳 · §10 태소노미에 신규 7종(`post_deleted`·`post_edited`·`routine_proof_posted`·`active_animal_switched`·`animal_alias_set`·`animal_registered`·`care_logged`) 미기재 · §4.1 "MEDIA_REJECTED Sentry 보고 유지"는 실제 no-op(USER_FACING이라 `report=false`) · `radius.tab`·`radius.check` 사문화(탭바가 `borderRadius: 15`를 하드코딩).

### QA 대행 수행 (v2.5.0 — 시뮬레이터·로컬 인프라로 19항목 중 8항목 실행)

상세는 [device-qa-act5.md](../qa/device-qa-act5.md) 1차 수행 결과 표. 판정 이동:

**⚠️→✅ 3건 (실행 근거 확보)**
- **FR-16 계측**: PostHog 실이벤트에 공통 속성 4종(app_version·env·locale·pet_id — 펫 전환
  반영까지) 부착 + Identify 수신 + 서버 발행 share_card_opened ×5 실수신. 잔여 조건 전부 충족.
- **C-22 전역 스위처**: 전환 동작 실행 — 시트 오픈 → 두부 선택 → "두부(으)로 활동 중" 반영
  (Maestro qa-switcher + 스크린샷 2장). 부수 결함 수정: 시트 backdrop 접근성 병합
  (accessible=false — 보조기술에서 시트 내용이 통째로 사라지던 실결함).
- **FR-28 초대 게임화**: 딥링크 클레임 전 구간 실행 — 스킴 수신 → 클레임 → 상호 팔로우
  DB 2행 → "친구가 되었어요!" Alert. '가입 직후 클레임' 타이밍 변형만 실기 잔여(비고).

**신규 결함 — 🔴#14 (C-1 실행이 발견) → 발견 직후 해소**
- **해소(같은 날)**: 공유 카드 HTML을 랜딩의 Vercel API 함수(`/api/og`)로 이전 — og-card EF
  본문을 받아 `text/html`로 재서빙하는 얇은 프록시(EF는 데이터·계측 소유권 유지, 경로
  화이트리스트로 개방 프록시 차단). 라이브 검증: 프로필·게시물 200+text/html+OG,
  404, 프록시 차단, 랜딩 무회귀. FR-25 잔여는 실기(카톡 크롤러·universal link)뿐.

**원 결함 기록 (첫 배포부터)**
- **og-card HTML 서빙이 플랫폼에서 불가**: Supabase가 EF의 text/html 응답을 text/plain으로
  강제 재작성(정책 — Pro+함수 커스텀 도메인만 예외). 사람용 폴백 페이지가 소스 텍스트로
  보이고 딥링크 리다이렉트 스크립트가 실행되지 않는다. **첫 배포부터 결함** — 기존 검증이
  status·본문만 봤다("검증 없는 통과"의 재사례). 수정: HTML 렌더를 Vercel(랜딩) API 함수로
  이전, EF는 데이터 공급으로 강등. OG 크롤러의 text/plain 파싱 여부는 실기(카톡 공유) 확인.

**시뮬레이터 한계로 잔여**: universal link 앱 오픈(⚠️ — SWC 캐시 가능성, 실기 재설치 후),
소셜 로그인 A군(실계정), 영상 B군(storage). 이 세 묶음이 마지막 ⚠️ 벨트다.

### Act-5 반영 내역 (v2.4.2 — 점수 불변, 재스캔 하향 4건의 사유 축소 + 🔴 3건 해소)

**Maestro 8/8 재통과 + pgTAP 16파일 122 assertion green + CI 재검증 대상 push.**

- **태소노미 v2 완결 (재스캔 지적 7종 전부)**: 클라 `challenge_post_created`·`xp_granted`·
  `badge_granted`·`handle_check` + 페이로드 정합(`short_viewed{watched_ms}` 체류 측정,
  `challenge_joined{challenge_slug}`) / **서버 발행 2종** — `first_reaction_received`
  (0025 pg_net 트리거, **pgTAP 16 6/6**: 자기 반응 제외·첫 1회만·수신 주체·키 미설정 no-op),
  `share_card_opened`(og-card v2 재배포·라이브 200). **🔴#13 해소** — 관계 형성 퍼널이
  전 단계 측정 가능해졌다. §10 역동기화 완료(개명 2건 코드 정본 확정).
- **계측 환경 분리 해소**: 공통 속성 `env` + Sentry `environment` 태그 —
  eas.json 4개 프로필에 `EXPO_PUBLIC_APP_ENV` 주입, 서버 발행분은 analytics_config
  환경 라벨(preview/production 원격 시드 완료). 별도 프로젝트 없이 속성 필터로 분리.
- **흐름 09 재작성 (E-17 ⚠️ 사유 축소)**: 존재-확인을 실탭으로 교체 — 좋아요 0→1
  서버 왕복(라벨에 카운트 노출), 댓글 작성→목록 반영, 업로드 진입점→시스템 피커
  실기동, 신고 T1. **잔여: 재생·업로드 완주(storage 제약 — 실기 QA B-1)**.
- **0022 회귀 가드 신설**: kind='short' 홈 제외를 pgTAP 14-⑤가 지킨다 (재스캔 지적).
  14 파일명도 실체에 맞게 `for_you_pagination`으로 정정. 11은 E2E 잔류 스코프 보강.
- **트래커 정리**: 🔴#9(초대·Founding — Act-4 구현+pgTAP)·#10(Maestro 07~09 작성·통과)은
  실질 해소였는데 갱신 누락 — 해소 표기. **잔여 🔴: #6(영상 신고 QA·펫 신고 UI)·
  #8(푸시=FCM 외부)·#11(Apple revoke 실기)·#12(법무·운영) 4건.**
- **FR-16이 그래도 ⚠️인 이유**: 공통 속성 3종+env의 실기 부착 확인(QA E-1)만 남았다.
  C-22(전환 동작)·주체 표시(4개 시점)·E-17(재생·업로드)도 실기 QA로만 오른다 —
  **다음 점수 이동은 전부 기기에서 나온다.**

### 전면 재스캔 (v2.4.1 — gap-detector 전수 대조, Act-4 직후)

4번의 targeted 재산정이 쌓인 판정을 pgTAP 15파일·Maestro 9흐름·앱 소스 전수 대조로
검증했다. **결과: ✅ 4건이 "코드가 있다는 것은 ✅의 근거가 아니다"의 변형에 걸려 하향.**

**✅→⚠️ 하향 4건**
- **FR-16 계측**: 9종 실수신 실증(v2.3.3)은 공통 속성 코드(cd0bbc3) **이전** 빌드의 것 —
  공통 속성 부착은 실기 미확인(QA E-1). §10 신규 이벤트 16종 중 **7종 미구현**
  (`first_reaction_received`·`challenge_post_created`·`share_card_opened`·`xp_granted`·
  `badge_granted` + 개명 2), 페이로드 불일치 4종.
- **C-22 전역 스위처**: E2E assert는 FAB 존재 1줄 — **전환 동작은 미검증**
  (픽스처가 펫 1마리라 전환 대상 자체가 없다).
- **C 주체 표시**: "○○(으)로 활동 중"이 홈 1곳뿐 — 설계 §5.2의 팔로우·좋아요·댓글·챌린지
  4개 시점 표시는 전무. E2E는 컨테이너 id만 봐서 잘못된 이름이 떠도 통과한다.
- **E-17 흐름 09**: 시드 미디어 파일이 실존하지 않아 **영상이 재생되지 않는 상태로 전
  assert 통과** — 재생·업로드(§8.3 정의) 둘 다 미검증. 액션 레일 절반(좋아요·댓글 testID 없음).

**신규 🔴#13 (트래커 밖 출시 차단 갭)**: `first_reaction_received` 부재로
**Plan §4.1 DoD의 관계 형성 퍼널이 구조적으로 측정 불가.**

**구조적 사실 2건 (점수 밖, 최우선 처리 대상)**
- ~~Act-1~4 커밋 31개 미푸시~~ → **해소(직후)**: origin/main과 rebase 정리 후 push
  (`df09d69..fe748fa`, 32커밋). **CI #9 green (2m 24s, completed successfully)** —
  Act-1~4 전체 코드가 CI를 처음 통과했다. EXIF 게이트(🔴#2) 포함 전 잡 성공.
  잔여: 흐름 07~09가 CI 경로에 없고, 9개 흐름을 한 번에 도는 플랫폼이 없다
  (iOS 목록엔 06이 없고 Android 목록엔 07~09가 없다) — e2e.yml 개편 백로그.
- **eas.json이 preview·production에 동일 PostHog/Sentry 키** — 내부 테스트 이벤트가
  운영 분석에 섞인다. 환경 분리 필요.

**엄격 적용 시 추가 하향 후보 4건 (✅ 유지하되 근거 폭 좁힘, 보강 백로그)**:
02 XP 재완료 경로 미실행 · get_streak 타임존 경계 0건 · 10 공식(is_official) 부스트 미분리 ·
claim_badges 5/9종만 커버(founding_pet 부여 로직 실행 0 — C-15는 "배지가 있으면 렌더"만 실증).

**문서 역동기화 백로그 (코드가 정본)**: §5.4 keyset→오프셋(0023) · §5.2 미션-활성 펫
독립 원칙(코드는 연동으로 확정) · 0019 poster(클라 위임 확정인데 클라도 미구현 — 100% NULL) ·
§10 개명 2건 · §6.2 "throw 금지 ESLint 강제" 문구(룰 부재) · .maestro/README 전면 ·
create_pet 인자 순서. + eslint boundary가 `features/*/components/**`를 미커버.

### Act-4 반영 내역 (v2.4.0 — targeted)

**❌ 5건 중 4건 정리, 잔여 ❌은 FR-14 푸시 1건** (Maestro 8/8 재통과 + pgTAP 15파일 115 assertion):

- **E-7 ❌→✅ + 실결함 수정**: keyset 정합 pgTAP(14)를 쓰자 초기 버전이 **실손실을 재현**
  (have 0/want 7) — 점수순 1페이지의 created_at 커서가 부스트 받은 옛 시드를 가리키면
  2페이지가 그보다 새로운 글을 전부 잃는다. 0023 오프셋+안정 정렬로 교체(3환경 적용),
  화면 id dedupe. 검증 없는 근사가 실은 결함이었다 — 이 사이클의 교훈 재확인.
- **C-22 ❌→✅**: 전역 펫 아바타 스위처(플로팅 + 전환 시트) — E2E 07 assert 통과.
- **C-15 ❌→✅**: 발견 탭 Founding Pets 섹션(founding_pet 배지 기반) — E2E 08 assert 통과.
- **FR-28 ❌→⚠️**: 초대 게임화 서버 코어(0024 pet_invites + create/claim RPC, 상호 팔로우
  자동 연결·actor 감사 축·파밍 차단) pgTAP 9/9 + 앱(프로필 공유 버튼·딥링크 클레임 리스너·
  INVITE_* 에러 코드·invite_shared/claimed 이벤트). 딥링크 전 구간(링크→가입→맞팔)
  실기 검증이 남아 ⚠️.
- **FR-16 ⚠️→✅**: 공통 속성 3종(pet_id·app_version·locale) register + 세션 identify/reset
  배선 — 태소노미 21종 전부 발행 지점 보유, 재빌드 회귀에서 9종 실수신 실증(v2.3.3).
- **G ⚠️→✅ 1건**: **preflight 필수 변수 7종 전부 통과** — Kakao/Google 키 3종이 루트 .env에
  실물로 있었고(콘솔 실값 대조 확인) eas.json 주입만 빠져 있었다. Google 콘솔에 Android
  OAuth 클라이언트(EAS 키스토어 SHA-1) 신규 생성으로 3플랫폼 정합.
- **FR-14 ❌ 유지 (마지막 ❌)**: push-dispatch는 발송 대상 산출까지 구현 —
  실발송은 외부 3종 대기: ① Firebase 프로젝트+FCM 서비스 계정 키 ② APNs 인증 키(.p8)
  ③ pg_cron 스케줄+CRON_SECRET.

**82.9% → 90%의 잔여 구조**: ⚠️38 중 대부분이 실기 QA(소셜 로그인 2종·영상 업로드·
universal link 실기)·운영 판단(모더레이션·법무)·FCM 계열 — 코드 신규 작성으로 오르는
항목은 거의 소진됐다. 다음 레버는 **TestFlight 실기 QA 사이클**이다.

### Act-2 반영 내역 (v2.3.0 — 전면 재스캔 아님, 해당 항목만 갱신)

**Maestro iOS 8개 흐름 전부 통과** (01~05 + 신규 07·08·09, iPhone 17 Pro·iOS 26.3):

**⚠️→✅ 13건 + ❌→✅ 4건 (E2E 실행 근거 확보)**
- E-13(flow02 XP·스트릭 assert)·E-15·16·17(흐름 07·08·09) — ❌ 4건 전부 ✅
- C: For You/팔로잉 세그먼트·챌린지 카드 참가·게시물 작성·스트릭 헤더·XP 토스트·
  숏폼 액션 레일·팔로우 모달·Today 컨텍스트 연동·주체 표시 — 9건 ✅
- F: FR-19(팔로우)·FR-20(For You — 콜드스타트 렌더까지)·FR-21(게임화)·FR-23(챌린지) ✅

**실행이 찾은 결함 2건 (수정 완료)**
- **홈 For You에 숏폼 혼입** — kind='short'가 사진 카드로 렌더(video 미디어를 Image로).
  0022로 서버 제외 + listFollowing .neq 동일 규칙
- **iOS 접근성 라벨 병합** — Pressable의 accessibilityLabel이 자식 텍스트를 덮어
  Maestro 전체 일치 매칭이 화면에 보이는 텍스트를 못 찾는다(흐름 07·08이 이 형태로 2회
  실패). 매처를 라벨 문자열로 통일. + Composer 입력 포커스 레이스(01의 retry 패턴 적용),
  공식 부스트가 새 글보다 위인 점수식 실측(스크롤 매처)

**잔여 ❌ 5건**: C-15 Founding 섹션 · C-22 전역 펫 스위처 · E-7 keyset 테스트 ·
FR-14 푸시 · FR-28 초대 게임화.

**79.1%에서 90%까지의 구조**: 잔여 ⚠️39 중 26건이 외부 의존(계측 키·소셜 키·AASA·
FCM·CI 첫 실행·실기 QA)에 묶여 있다 — Act-3는 외부 값 합류가 본체다.

### Act-3 반영 내역 1차 (v2.3.1 — 점수 변동 없음, 🔴 트래커 갱신)

**Match Rate 79.1% 유지** — 이번 합류분은 체크리스트 항목이 아니라 출시 차단 갭(🔴) 해소다.
계측 키(PostHog·Sentry)·소셜 키가 남은 점수 이동의 본체다.

- **🔴#3 완전 해소**: 0021 공식 게시물 6건 + 0022 숏폼 제외를 **preview·production 양쪽 적용**
  (Supabase MCP 경유 — 키체인 불필요). 실조회 검증: 시드 6건·schema_migrations 2행·
  `kind <> 'short'` 함수 반영, 양쪽 동일.
- **🔴#7 iOS측 해소**: AASA `TEAMID_TODO` → `D77K3TG9LL` 실값, 랜딩 저장소(Pawcket_Web
  78b548e) 배포 — `https://pawcketapp.com/.well-known/apple-app-site-association` 200 +
  `application/json` 실확인. `app.json`에 `associatedDomains` 엔타이틀먼트 배선(다음
  재빌드부터 반영). **assetlinks SHA256은 계속 대기**(Android측 잔여).
- **공유 체인 전 구간 실검증**: `pawcketapp.com/@pawcket_daily`·`/p/{0021 시드 id}` →
  vercel rewrite → production og-card EF → DB, 둘 다 200 + OG 태그 정상 (🟡 "og-card
  /p/{id} 실검증" production까지 종결).
- **🔴#7 완결 (2차)**: Android 키스토어가 EAS에 없어 **production 프로필로 신규 생성**
  (EAS 관리, JKS). SHA256 지문을 assetlinks.json에 배선, 랜딩 배포·라이브 확인
  (`C6:53:CC:D0:…:6C:7E:8F`). **주의**: Play App Signing 등록 시 Google 서명 키 지문을
  배열에 추가해야 한다.
- **계측 키(🔴#4·#5)는 차단**: PostHog·Sentry 모두 브라우저 로그아웃 상태 — 로그인/계정
  생성은 자동화 범위 밖. 사용자 로그인 또는 키 값 직접 제공 대기.

### Act-3 반영 내역 3차 (v2.3.2 — 계측 합류, 🔴#4·#5 해소)

- **🔴#4·#5 해소**: 사용자 로그인 후 브라우저 이어받아 PostHog 프로젝트(557851, US)
  키 확보 + Sentry `pawcketapp/pawcket-mobile`(react-native) 생성·DSN 확보.
  `eas.json` preview·production 주입(공개 클라이언트 키 규격), dev 프로필은 의도된 no-op 유지.
  **수집 경로 실검증**: capture `{status:Ok}`·store 이벤트 id 발급 — 키·프로젝트·리전 전부 실동작.
  앱 발화 검증은 다음 재빌드 회귀에서(계측 코드는 App 마운트 init + 서비스 track 기배선).
- **태소노미 v2 완결**: 마지막 미발행 이벤트 `short_viewed`를 ShortsScreen 활성 전환에 발행
  (post_id 속성). 정의 21종 전부 발행 지점 보유.
- **preflight 부분 통과**: PostHog·Sentry·Supabase 검사 통과. 잔여 실패는
  Kakao·Google 3종(🔴#11) — Kakao Developers·Google Cloud 콘솔 작업 필요.
- 통합 테스트 fetch body TS 5.9 lib.dom 비호환(기존 오류) 캐스트 수정 — typecheck green 복구.

### Act-3 재빌드 회귀 (v2.3.3 — 계측 발화 실증, 점수 변동 없음)

- **재빌드**: associated-domains 엔타이틀먼트(applinks 2종)를 네이티브에 반영하고
  dev-client 재빌드 — 시뮬레이터 바이너리 `__TEXT,__entitlements` 섹션에 구워진 것 실확인.
- **Maestro iOS 8개 흐름 재통과** (01~05·07·08·09) — 재빌드 후 회귀 무결.
- **계측 발화 실증**: E2E 회귀 중 PostHog Activity에 앱 발신(`posthog-react-native`)
  이벤트 실시간 수신 확인 — short_viewed·post_created·challenge_joined·follow_created·
  guardian_invited·consent_decided·routine_completed/undone·active_pet_switched.
  관계 형성 퍼널이 실제로 흐른다.
- **FR-16이 ⚠️로 남는 이유(사유 갱신)**: 키·발화·수신은 전부 실증됐으나 설계 §10의
  **공통 속성 3종(`pet_id?`·`app_version`·`locale`) 미부착**. identify() 호출 검증도 미실시.
  이 두 개가 FR-16 ✅ 전환의 잔여 조건이다.

### Act-1 반영 내역 (v2.2.0 — 전면 재스캔 아님, 해당 항목만 갱신)

**⚠️→✅ 9건 (실행 근거 확보)**
- get_streak — pgTAP 12 신설: 연속·오늘 유예·공백 리셋·가족 완료 유지·무기록 6 assertion (A·B·E·FR-22)
- claim_badges — pgTAP 13 신설: first_post·편팔≠친구·맞팔 friends_1·streak_7·challenge_finisher 8 assertion + 설계 §4 목록 역동기화 (A·B)
- og-card — 통합 테스트 자동화: /@handle 200·**/p/{id} 200**·미존재 404 실행 (B·E)
- video-ingest 통합 테스트 — **위치 atom(©xyz) 거부·60초 초과 거부·비MP4 거부 실행 검증** (E-9), `VIDEO_REJECTED` 분기 실행 (D-3)
- 펫 삭제 시 v2 소셜 자산 — pgTAP 05 확장: posts 익명화·follows/likes cascade (D-5)
- conventions.md v2.0 규칙 4항목 반영 (G-7 ❌→✅)

**❌→⚠️ 6건 (구현 완료, E2E 근거 대기)**
- For You 무한 스크롤(useInfiniteQuery+커서) · XP 토스트 · "○○(으)로 활동 중" 주체 표시 ·
  프로필 편집 시트(updateProfile 배선 — 데드 코드 해소) · 펫 프로필 신고 진입점(ReportSheet 일반화) ·
  영상 검증 테스트(E-8: 통합이 atom·61s·비mp4 커버, 61MB·poster 미커버)

**인프라 복구 (🔴#1·#2 해소)**
- 근본 원인: **Colima가 /Volumes/DevSSD를 미마운트** — 컨테이너에서 저장소가 빈 디렉터리
  (pg_prove NOTESTS·edge_runtime entrypoint 실패·storage 잔여 이슈의 공통 뿌리).
  마운트 추가 + functions/main 라우터 + 함수별 선언으로 `supabase functions serve` 동작.
- CI EXIF 스텝을 serve 경로로 교체 (게이트 1부터 이월된 의도적 실패 상태 종료 — CI 실행은 다음 push)
- pgTAP **13파일 101 assertion, 3회 연속 green** (90 → 101)

**🔴#3 부분 해소**: 0021 공식 게시물 6건 시드 — 로컬 적용·검증 완료, **원격 적용은 자격 증명
승인 대기**(키체인 접근이 다시 대기 상태).

**잔여 ❌ 9건**: C-15 Founding 섹션 · C-22 전역 펫 스위처 · E-7 keyset 테스트 ·
E-13 flow02 XP assert · E-15~17 Maestro 07~09 · FR-14 푸시 · FR-28 초대 게임화.

**이 숫자의 형태가 이번 사이클의 요약이다.** 서버(A·B·G 77~83%)와 클라이언트·검증(C·E 44%)의
괴리 — 스키마·RPC는 pgTAP 90 assertion(3회 연속 green)이 실행 근거를 만들었고, 앱 화면은
"코드는 있는데 실행 근거가 없다"에 집중 분포한다(⚠️ 56건 중 30건이 C·F의 화면 계열).
F는 A~E의 롤업 성격이라 일부 중복 계상되며, F 제외 시 89항목 61.8%로 사실상 동일하다.

> **게이트 1 최종(85.1%, [아카이브](../archive/pawcket.analysis-v0.9-gate1-final.md))과
> 직접 비교하지 말 것** — 분모(체크리스트)가 교체된 새 baseline이다.
> "코드가 있다는 것은 ✅의 근거가 아니다"(v0.3의 교훈)는 이 산정에도 그대로 적용됐다.

### 이번 사이클의 실행 근거 (판정에 사용)

- pgTAP **11파일 90 assertion 전부 green, 3회 연속** — 신규 08(펫 프로필 10)·09(소셜 그래프 13)·10(For You 6)·11(챌린지 8), 확장 02(XP 멱등·스트릭·undo 정정 10)
- vitest **77 통과**/1 스킵 (신규: pet-handle 5·xp-levels 3), typecheck(strict)·eslint 클린
- **Maestro iOS E2E 흐름 01~05 전부 통과** (iPhone 17 Pro·iOS 26.3, 2026-08-13) — v2.0 온보딩·미션 완료/취소·보호자 설정 시트 경유 동의/삭제/초대 완주
- **원격 실검증**: preview·production 모두 0013~0020 적용 + schema_migrations 0001~0020 정합화, EF 6종 배포, production og-card `/@pawcket_daily` OG HTML 200·미존재 404·video-ingest 무토큰 401

---

## A. 전환 스키마 0013~0023 (100% — ✅20 / 20항목)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| A-1 | handle 유니크·형식 check | ✅ | pgTAP 08 |
| A-2 | 공개 뷰 돌봄 필드 제외 | ✅ | pgTAP 08 + production 실조회 |
| A-3 | create_pet v2(handle·프로필 필드) | ✅ | pgTAP 08 + Maestro 01 |
| A-4 | is_official 탈취 방지 | ✅ | pgTAP 08 |
| A-5 | follows RLS·자기 팔로우 차단 | ✅ | pgTAP 09 |
| A-6 | 팔로우 카운터 증가 트리거 | ✅ | `09_social_graph.test.sql:37-38` |
| A-7 | **팔로우 카운터 감소(언팔로우)** | ✅ ▲ | `09_social_graph.test.sql:120-129` |
| A-8 | posts 주체 전환·memorial 게시 차단 | ✅ | pgTAP 09 |
| A-9 | 좋아요 계정당 1회 | ✅ | pgTAP 09 |
| A-10 | XP 원장 멱등·undo 정정 | ✅ | pgTAP 02 |
| A-11 | 레벨 곡선 | ✅ | pgTAP 02 + vitest `xp-level`·`xp-levels` |
| A-12 | 챌린지·태그 제약 | ✅ | pgTAP 11 |
| A-13 | For You 점수·차단 필터 | ✅ | pgTAP 10 |
| A-14 | 시드(0020·0021) | ✅ | 원격 2환경 실조회 |
| A-15 | get_streak | ✅ | pgTAP 12(연속·오늘 유예·공백 리셋·가족 유지) |
| A-16 | claim_badges | ✅ | pgTAP 13 |
| A-17 | **For You 페이지네이션 커서** | ✅ ▲ | 0023 오프셋 + pgTAP 14 + 설계 §4.1 역동기화 |
| A-18 | **`check_handle`** | ✅ ▲ | pgTAP 22 ①(`22_handle_reports_media.test.sql`) — 가용/중복/형식 + `pets`↔`community_animals` 교차 네임스페이스 |
| A-19 | **comments 주체 병기(`author_pet_id`)** | ✅ ▲ | pgTAP 22 ② — 0015 정책 자체를 겨눈 첫 assert(필수 + 내 펫만) |
| A-20 | **reports pet 대상 + 0019 숏폼 DDL** | ✅ ▲ | pgTAP 22 ③④ — `target_type='pet'` 수용 · `media_type` check · `duration_seconds` 범위 · `posts.kind` |

---

## B. API — RPC v2·신규·EF (90.9% — ✅9 / ⚠️2 / 11항목)

✅ 9: `create_pet` v2 · `complete_routine`/`undo_routine` v2(시그니처·멱등키 불변 — 오프라인 큐 무수정 원칙 준수) · `join_challenge` · `for_you_feed` · `get_streak` · `pet_level` · `check_handle`(RPC 실재·`pet-service.ts` 호출부) · `claim_badges` · 기존 RPC 9종 무회귀(pgTAP 01·03~07 + Maestro 03~05).

| # | 항목 | 판정 | 사유 |
|---|---|:--:|---|
| B-10 | EF `video-ingest` | ⚠️ | 위치 atom·60초 초과·비MP4 거부는 통합 테스트로 실행 검증(Act-1). **61MB 경계·poster 경로는 실행 0** — poster는 클라 위임으로 확정됐는데 클라도 미구현(`poster_path` 100% NULL) |
| B-11 | EF `og-card` | ⚠️ | `/@handle`·`/p/{id}` 200·404 라이브 검증 O, HTML 렌더는 Vercel `/api/og`로 이전(v2.5.0). **카톡 크롤러 파싱은 실기 잔여** |

---

## C. 화면·컨텍스트 §5.1~§5.4 (94.2% — ✅23 / ⚠️3 / 26항목)

✅ 23: 5탭 재편·초기 탭 홈 · TodayScreen 재포장 · 보호자 설정 시트 · 온보딩 Ready 2분기 · 온보딩 신규 필드(handle·아바타·품종·소개) · For You/팔로잉 피드 · 챌린지 캐러셀 참가 · 게시물 작성 · 스트릭 헤더 · XP 토스트(완료 시트 `today-xp-toast`) · 숏폼 액션 레일 · 팔로우 모달 · 전역 펫 스위처 · 숏폼 음소거 토글 · Today 활성 펫 규칙 · 행위 주체 인지 수단 · 발견 검색(종 검색 포함) · 발견 추천 펫·Founding · 펫 공개 프로필 헤더 · **C-22 펫·게시물 신고 진입점** ▲ · **C-26 챌린지 상세·목록 화면** ▲ · **C-21 프로필 편집 저장 경로** ▲ · **C-25 온보딩 handle 검사(설계 역동기화)** ▲

| # | 항목 | 판정 | 사유 |
|---|---|:--:|---|
| C-20 | For You 무한 스크롤 | ⚠️ | 화면 구현(`FeedScreen.tsx:39-98` 2단계 + id dedupe)·서버 페이징 pgTAP 14는 있으나 **스크롤 로드 실행 근거 0**(흐름은 1페이지만 본다) |
| C-23 | 숏폼 재생 | ⚠️ | 로컬 storage-api 부재로 시드 영상 실재생 0 — 실기 QA |
| C-24 | 숏폼 업로드 완주 | ⚠️ | 진입점까지만 실행(흐름 09). 재인코딩 → video-ingest → 게시 완주는 실기 |

---

## D. 에러 처리 §6.1~§6.3 (91.7% — ✅5 / ⚠️1 / 6항목)

✅ 5: `HANDLE_TAKEN` · `CHALLENGE_CLOSED`(서버 hint + pgTAP + SERVER_CODES 매핑) · 신규 5서비스 Result 규약(throw 0 + vitest `result`·`care-service`·`routine-service`) · §6.3 펫·계정 삭제 시 v2 소셜 자산(pgTAP 05) · **§6.2 throw 금지 ESLint 강제** ▲(`eslint.config.js:72-78`).

| # | 항목 | 판정 | 사유 |
|---|---|:--:|---|
| D-5 | `VIDEO_REJECTED` | ⚠️ | 4분기 중 3분기만 실행 검증(61MB 미실행) |

---

## E. 테스트 계획 §8.1~§8.3 (88.2% — ✅13 / ⚠️4 / 17항목)

✅ 13: pgTAP 01·02·03·05·08·09·10·11·12·13·14·16 + Maestro 01~05·07~15(14흐름, 2026-08-24 green) + **E-15 스트릭 타임존 경계** ▲(`0033` as-of 인자 → `12_streak.test.sql:81-108`).

| # | 항목 | 판정 | 사유 |
|---|---|:--:|---|
| E-13 | 영상 검증 경계(61MB·poster) | ⚠️ | 통합 테스트는 atom·61초·비MP4까지 |
| E-14 | video-ingest EF 통합 상시 실행 | ⚠️ | 로컬 edge-runtime 제약(colima x86_64)으로 CI 정기 실행 아님 |
| E-16 | 흐름 09 재생·업로드 완주 | ⚠️ | 흐름 헤더가 스코프 밖임을 명시(storage 제약) |
| E-17 | Android 흐름 06 재실행 | ⚠️ | 오늘 스위트는 iOS만 — Android 01~06(`e2e.sh:44-47`) 미실행 |

---

## F. Plan FR-01~28 (85.7% — ✅21 / ⚠️6 / ❌1 / 28항목)

✅ 21: FR-02·03·04·05·06·08·09·10·11·12·16·17·18·19·20·21·23·26·27·28 + **FR-22** ▲(스트릭 — `0033` as-of 인자 + pgTAP 12 plan 8로 타임존 경계 해소)

| # | 항목 | 판정 | 사유 |
|---|---|:--:|---|
| FR-01 | 소셜/이메일 로그인 | ⚠️ | Kakao·Google 키 배선·preflight 통과 / **실계정 로그인 실기 미완주** |
| FR-07 | 오프라인 루틴 기록 | ⚠️ | 엔진 무수정·흐름 06 존재 / 이번 사이클 Android 미실행 |
| FR-13 | 계정 삭제 + Apple revoke | ⚠️ | 가드 흐름 04 green / revoke 실기 미완주 |
| FR-15 | 예방접종·미용·투약 일정 | ⚠️ | 읽기 경로만 — 등록·편집 UI 0(`care_schedules` 참조가 서비스 계층뿐) |
| FR-24 | 숏폼 | ⚠️ | 업로드 완주 실기(C-24) |
| FR-25 | 공유 카드·universal link | ⚠️ | AASA·assetlinks 라이브 / 실기 앱 오픈·카톡 크롤러 미검증 |
| FR-14 | 푸시 알림 | ❌ | push-dispatch는 발송 대상 산출까지. 실발송은 FCM 서비스 계정·APNs `.p8`·pg_cron 3종 외부 대기 |

---

## G. 레이어·컨벤션 §9 (100% — ✅9 / 9항목)

✅ 9: 신규 요소 레이어 배치 전수 일치 · **서비스 petId 명시 인자 규칙 전수 준수** · 도메인 순수성(eslint :30-33) · 화면의 supabase 직접 import 금지(`features/**` 전수 확인 — supabase import 17파일 전부 `services/`·`__tests__/`) · 네이밍 · 마이그레이션 RLS 동봉 · conventions.md v2.0 반영 · env 주입(preflight 7종 통과) · **레이어 규약의 ESLint 강제** ▲.

**▲ Act-6**: `eslint.config.js:72-78`이 `**/services/**`의 `ThrowStatement`를 금지하고(§6.2), `:40-44`가 boundary 대상에 `features/**/components/**`를 합류시켰다. **이 카테고리에서 마지막까지 남아 있던 "문서에만 있는 규칙"이 사라졌다.**

---

## H. v2.1 보강 — 리디자인·길동물 1급 프로필·이름 규약·테스트 자산 (93.0% — ✅43 / ⚠️7 / 50항목)

Design v2.1이 신설한 §3.5·§4.1·§5.2.1·§5.5~§5.7·§6.4·§8.4를 코드와 1:1 대조했다. **v2.7.0에서 §5.6.7(로그인·온보딩 재디자인) 4항목(H-47~H-50)을 추가했다.** **v2.8.0(Act-7)에서 H-11·H-13·H-14가 ✅로 이동**했고, H-29·H-44·H-50은 절반이 닫히며 잔여 축이 ②로 넘어갔다.

### H-1. 이름 규약 §3.5 (✅9)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| H-1 | 0031 `animal_aliases` 테이블·행 격리 RLS | ✅ | `0031:14-34`(pk·1~30자·`animal_aliases_own` using=uid / with check=uid+`is_caretaker`·anon revoke) + pgTAP 21(12 assert, 오늘 green) |
| H-2 | 0031 공동 피드 내용 잠금 트리거 | ✅ | `0031:44-65` `tg_animal_posts_immutable`(body·kind·challenge_id·featured, hint `FORBIDDEN`, service_role 통과) + pgTAP 21 |
| H-3 | 0032 공용 이름 := handle | ✅ | `0032:91-99` `values (v_handle, v_handle, …)` + pgTAP 21 ⑧ + 시뮬 수동 확인 |
| H-4 | 0032 handle 이중 네임스페이스·`HANDLE_TAKEN` | ✅ | `0032:78-87`(형식 검사 + pets·community_animals 이중 조회) + pgTAP 21 `create_pet` 공존 |
| H-5 | 0032 `p_name` → 등록자 별명 upsert | ✅ | `0032:126-131`(`left(trim(),30)`, handle과 같으면 생략, on conflict 갱신) + pgTAP 21 ① + 흐름 11·12 |
| H-6 | **0032 `due_notifications` 별명 우선** | ✅ ▲ | `0032:139-152` `coalesce(p.name, al.alias, a.name)` + **pgTAP 19 확장(16 ok) `19:141-157`** — 별명 부여 시 별명이 실리고 삭제하면 공용 이름으로 폴백 |
| H-7 | 0031·0032 3환경 적용 | ✅ | 로컬·preview·production 적용 확인(2026-08-23) |
| H-8 | 표기 — 등록 폼·지도 핀 | ✅ | `RegisterAnimalScreen.tsx:225-228` · `AnimalMapSection.tsx:105-110`(title·라벨 = `display_name`, `animal-pin-{handle}`) + 흐름 11·12·13·14 |
| H-9 | 표기 — 공동 프로필·프로필 탭·스위처 + 공용 이름 불변 | ✅ | `AnimalProfileScreen.tsx:242-248,317` · `ProfileScreen.tsx:535-553` · `GlobalPetSwitcher.tsx:121-126` + **흐름 14가 별명 즉시 반영·공용 이름 불변·스위처 라벨 `치즈 (공용 이름 삼색이)(으)로 전환`을 전부 단언** |

### H-2. 조회·캐시 §3.5.4 (✅2)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| H-10 | `listNearby`·`listMyCaredAnimals` 계약 + 무효화 5경로 | ✅ | `care-service.ts:177-205,459-496` · 무효화 `DiscoverScreen.tsx:152-175`(등록·목격) `AnimalProfileScreen.tsx:157-161,457-472`(돌봄·별명) + 흐름 14가 "등록 → 스위처 즉시 반영"을 실행 |
| H-11 | **별명 맵 실패 폴백** | ✅ ▲ | `care-service.ts:98-101`(오류를 무시하고 빈 맵 — 설계대로) + **`care-service.test.ts:253` `describe('careService.listNearby — 별명 맵 실패 폴백 (H-11)')`** — 실패 경로가 처음 테스트를 받았다(vitest 114 passed) |

### H-3. 게시물 수정·삭제·인증 게시물 §4.1 (✅6)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| H-12 | soft delete(하드 삭제 경로 없음) | ✅ | `feed-service.ts:239-255`(`status='deleted'` + `.eq('actor_user_id')`) + 흐름 08 마지막 블록이 `post-menu` → 2차 확인 → `notVisible`까지 실행 |
| H-13 | **본문 수정 `EditPostModal`** | ✅ ▲ | `feed-service.ts:226-237` + `EditPostModal.tsx:43-58` + **흐름 08:155-181이 `post-menu` → '수정' → `edit-post-sheet`·`edit-post-input`·`edit-post-save` → '산책 인증 완료! 수정판' 가시까지 왕복**. :184-196이 같은 글을 삭제해 수정·삭제가 한 흐름에서 순차 검증된다 |
| H-14 | **`routine_proof` 인증 게시물** | ✅ ▲ | 계측 payload는 Act-6(`TodayScreen.tsx:62,456`), **왕복 실행은 Act-7** — 흐름 02:60이 `proof-confirm`을 탭하고 `post-editor`(:62) → `composer-body-input`(:72-77) → `composer-submit`(:80) → `publish-success` + '미션 인증샷 🐾'(:82-86) → `publish-home`(:87) → `1 / 5 완료`(:89-91)·`🔥 1일`(:93-97), undo 후 `0 / 5 완료` 복원(:111-113) |
| H-15 | **`createPost` 오류 한국어화 + Sentry 보고** | ✅ ▲ | 문구 2종 일치 + **`feed-service.ts:177,183-187`·`care-service.ts:224,231-236,239`가 `report: true` + `reported()`** — USER_FACING 기본 미보고를 명시적으로 뒤집어 설계 §4.1·§6.1과 코드가 같은 말을 한다 |
| H-16 | `listFollowing` 계약 5조건 | ✅ | `feed-service.ts:82-112`(내 글 포함·featured·`kind<>'short'`·`subject_type='pet'`·keyset 20) + pgTAP 14 ⑤ + 흐름 08 최상단 인증 라벨 |
| H-17 | `listForYou` 오프셋 + 길동물 RPC 재정의에도 클라 무수정 | ✅ | `feed-service.ts:62-76`(`p_offset`) · 0032 재정의 후에도 `registerAnimal` 시그니처 불변 — 흐름 11·12 green |

### H-4. 행위 주체 / 표시 축 분리 §5.2.1 (✅4)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| H-18 | 3필드 계약(`activePetId`·`activeAnimalId`·`hydrated`)·persist 2키 | ✅ | `active-pet-context.tsx:21-64`(`Promise.all`로 두 키를 모두 로드한 뒤 hydrated), `lib/auth-storage.ts:13` expo-sqlite KV(AsyncStorage 미도입) |
| H-19 | `setActivePetId`의 animal 축 해제·계측 | ✅ | `:72-90`(animal 키 삭제 + `active_pet_switched`/`active_animal_switched` + `setAnalyticsPetId`, 저장 대기 없음) + qa-switcher |
| H-20 | 스위처 FAB 명세 | ✅ | `GlobalPetSwitcher.tsx:63-69,157-177`(testID·라벨·`insets.top+8`/`right:16`·40×40·점선 테두리·종 이모지) + 흐름 07·14 |
| H-21 | 시트 = 절대 배치 오버레이·백드롭 `accessible={false}` | ✅ | `:81-84,178`(zIndex 30, Modal import 0) + `navigation.tsx:45`(탭 네비게이터 위) — **흐름 14가 오버레이 안의 개별 행을 실제로 탭한다**(Modal일 때 접근성 트리가 비던 문제의 회귀 가드) |

### H-5. 디자인 시스템 §5.5 (✅5)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| H-22 | 토큰 `theme.ts` | ✅ | `:9-85` 전 값이 설계와 일치(서피스·텍스트·그린·코랄·다크·탭바·radius·shadow·fonts). 잔여: `radius.tab`·`radius.check` 사용처 0 |
| H-23 | UI 프리미티브 7종 | ✅ | `ui.tsx` Card(:20-37)·PillButton(:41-93)·Chip(:95-136)·SectionTitle(:138)·IconCircle(:142-162)·BottomSheet(:165-189)·ScreenHeader(:192-224) — 명세 수치 전부 일치 |
| H-24 | `Screen` 인셋 + `PawBackdrop` | ✅ | `Screen.tsx:12,32`(`useSafeAreaInsets`, `insets.top + 6`) · `PawBackdrop.tsx:8-36` — 흐름 08·09의 헤더 탭이 상태바에 떨어지던 결함이 이 변경으로 회복(오늘 green) |
| H-25 | **`SwipeBack` 20pt 스트립·`dx>80`** | ✅ ▲ | `SwipeBack.tsx:13-44` 명세 일치, 적용 10곳 + **흐름 08:70-76이 좌측 2%에서 시작하는 `swipe`로 `challenge-detail`을 닫는다**(버튼 탭으로는 검증되지 않는 경로) |
| H-26 | 아이콘 33종 배럴 + 탭바 | ✅ | `icons.ts` `Ic*` 33개 ↔ `assets/icons/ic-*.svg` 33개 1:1(+MenuIcon·SearchIcon) · `navigation.tsx:21-72` 탭바 수치 전부 일치, 전 흐름이 `TAB_TEST_IDS`로 이동 |

### H-6. 화면별 명세 §5.6 (✅7 / ⚠️2)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| H-27 | 홈 단일 피드(2단계·dedupe·pull-to-refresh) | ✅ | `FeedScreen.tsx:39-98,159-163` + 흐름 07·08 |
| H-28 | 작성 플로우(FAB → 소스 시트 → 편집 → 완료) | ✅ | 흐름 08이 `compose-fab`→`compose-text`→`post-editor`→`composer-body-input`→`composer-challenge-open`→`composer-submit`→`publish-success`→`publish-home` 완주 |
| H-29 | ShareSheet · EditPostModal 표면 | ⚠️ | **`EditPostModal` 4종 중 3종이 흐름 08:161-176으로 닫혔다**(H-13). 잔여는 ShareSheet 6종 + `edit-post-cancel` — 숏폼 공유가 네이티브 Share 시트라 앱 testID로 잡히지 않는다(②) |
| H-30 | 오늘 탭 리디자인 | ✅ | 펫 카드 세그먼트 진행바(`TodayScreen.tsx:357-395`)·2열 그리드(:331,:409)·완료 시트(:296-320, `isNew && !offline`) + 흐름 01·02 |
| H-31 | 숏폼 화면·액션 레일 | ✅ | 흐름 09 실탭(좋아요 0→1·댓글·신고 T1·비소유자 `short-menu` 부재) |
| H-32 | 숏폼 업로드 시트 | ⚠️ | `short-upload-sheet`·`-body`·`-submit` 코드 실재, 실행 0(storage 제약) |
| H-33 | 발견 탭(지도 카드·배회 마커·등록 카드) | ✅ | 흐름 10·11·12 + vitest `pin-scatter`·`animal-distance`(결정적 경로) |
| H-34 | 프로필(ManageSheet·헤더·그리드·길동물 변형) | ✅ | 흐름 03·04·05(보호자 설정 경유) · 14(`profile-animal-name` → `profile-open-communal`) |
| H-35 | **모달 공통(공개 프로필·게시물 상세·챌린지 상세·목록)** | ✅ ▲ | 공개 프로필·`CommentsModal`은 흐름 07·09 / **챌린지 상세·목록은 흐름 08:44-82가 7종 단언**. 이 단언이 실결함을 적발했다 — 형제 Modal은 iOS에서 뜨지 않아 상세가 열리지 않았고, `FeedScreen.tsx:331-356`에서 목록 Modal 안에 중첩하도록 수정 |

### H-7. testID 계약 §5.7 (✅1 / ⚠️1)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| H-36 | 계약 표 ↔ 코드 실재 | ✅ | 설계 표의 **162종 전부 코드에 존재**하고, **흐름이 참조하는데 코드에 없는 id 0건**(계약 파손 0). 탭·`backTestID`·`share-${key}` 등은 객체/템플릿 형태로 해소 |
| H-37 | 흐름 단언 커버리지 | ⚠️ | **115/162(71%)** — Act-7이 `edit-post-sheet`·`edit-post-input`·`edit-post-save`·`profile-edit`·`edit-profile-*`·`profile-bell`·`profile-invite-friend`·`profile-consents`·`short-upload` 9종을 합류시키고 `proof-skip` 1종을 잃어 순 +8. 미단언 47종 중 **①로 닫을 수 있는 것 15종**(프로필 헤더 6·댓글 입력 2·챌린지 선택 2·compose 시트 4·`home-greeting`·`discover-search-input`), 나머지(ShareSheet 8·숏폼 업로드 시트 5·care-nearby 3 등)는 ② |

**계수 방법 주의**: 이번 재계수는 계약 162종을 하나의 전개 규칙(괄호·중괄호·템플릿)으로 펼쳐 흐름 16파일과 대조한 결과다. 같은 규칙으로는 Act-6 직후가 **107**이어서 v2.7.0의 "102"와 어긋난다(전개 규칙 차이). **절대값보다 +8이라는 방향이 근거**이고, 162라는 분모는 두 방법에서 동일하게 재현된다.

### H-8. 조회 실패·모달 규약 §6.4 (✅4 / ⚠️1)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| H-38 | **조회 실패 throw + retry** | ✅ ▲ | throwing queryFn 13곳 + **마지막 위반이던 `GlobalPetSwitcher.tsx:30-40` `['pets']`가 `throw new Error(result.error.message)` + `retry: 2`로 전환** — §6.4 위반 0건 |
| H-39 | `care-nearby-error` 재시도 오버레이 | ⚠️ | `DiscoverScreen.tsx:78-85`(`isError && !isFetching` / `needsConsent` 분기) 코드 일치, **실행 0** |
| H-40 | Modal-in-Modal 인셋 | ✅ | `Screen.tsx` + `PublishSuccessScreen`·`BottomSheet`가 insets 직접 적용 — 흐름 08·09 헤더 탭 green |
| H-41 | 시트 닫힘 → 다음 Modal 250ms | ✅ | `ProfileScreen.tsx:454-458` + 흐름 03·04·05가 ManageSheet → 다음 Modal 연속 통과 |
| H-42 | 접근성 규약(백드롭 `accessible=false` · testID Text 중첩 금지 · 키보드 위 입력 바) | ✅ | `ui.tsx:181` · `GlobalPetSwitcher.tsx:84` · `TodayScreen` 펫 카드 · `CommentsModal.tsx:78`(iOS padding) + 흐름 01·02·09·14 |

### H-9. 테스트 자산 §8.4 (✅3 / ⚠️1)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| H-43 | Maestro 흐름 구성·green | ✅ | `scripts/e2e.sh:31-35` iOS **14흐름**(01~05·07~15 — Act-7이 `15-profile-edit` 신설) / `:39-40` Android 6(01~06) / `qa-switcher`는 스위트 밖 — **2026-08-24 14/14 green**(전체 실행 11 + 순서 의존 13·14·15 재실행). 순서 의존은 `.maestro/README.md:493`에 규약화 |
| H-44 | pgTAP 파일·plan 합계 | ⚠️ | 실측 **22파일 plan 246**(12가 6→8)과 설계 §8.4.2 헤더(`pawcket.design.md:790`)가 일치 — **역동기화 완료**. 잔여 ⓐ `:796`의 19행이 아직 `14`(실제 16 — 헤더 합계만 맞고 항목 행이 어긋난다) ⓑ `supabase test db` 전 파일 회귀가 docker 마운트로 막혀 12·22는 psql 개별 실행(②) |
| H-45 | vitest 18파일 | ✅ | 설계가 나열한 18개 파일명 전수 일치 — **114 passed / 8 skipped**(H-11 폴백 테스트 합류) |
| H-46 | 실행 규약 문서화 | ✅ | `e2e.sh` + `.maestro/README.md`의 6항(리셋 SQL·세션 리셋 선종료·위치 권한·OTP 서버·부분 실행 시 01 선행·storage 제약)이 실제 스크립트와 일치 |

### H-10. 로그인·온보딩 재디자인 §5.6.7 (✅2 / ⚠️2) — v2.7.0 신설

설계 §5.6.7(`pawcket.design.md:632-643`)은 시안 6화면 + 준비 3/3을 **`OnboardingScreen.tsx` 단일 파일의 phase**로 명세한다(별도 `LoginScreen`은 설계·코드 모두 없다 — 로그인은 `main|email|verify` phase다). 흐름 01의 testID·단계 계약은 그대로 유지됐다.

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| H-47 | ① 메인 — 로고 타일·hero·소셜 알약 키 게이팅·이메일 알약·법적 링크 | ✅ | `OnboardingScreen.tsx:246-352`(제목 :260 · hero :265 · 카드 :269 · 구분선 :313 · 이메일 필드 :161-190 지우기 X 포함 · CTA :321 · legal :51-53 · 로그인 링크 :341) + `assets/illustrations/hero-pets.png`(:48 import → :265·:395·:681 3화면 재사용) + **흐름 01이 `onboarding-title`·`-email-input`·`-login-submit` 실행**(58 커맨드 전부 COMPLETED) |
| H-48 | ⑤ 약관·프로필 — 체크박스 `accessibilityRole="switch"` + `checked` | ✅ | `CheckBox :516-542`(role :535 · state :536). **흐름 01이 `-consent-tos`·`-consent-privacy`를 `checked:false` 게이트로 탭한 뒤 `checked:true`로 단언** — role이 checkbox면 이 단언이 깨지므로 계약이 런타임으로 증명된다. 프로필 카드 3필드·코랄 링 CTA도 왕복 |
| H-49 | ③ 코드 2/2 — 6칸·투명 입력·재전송 180s·스팸함 카드 | ✅ | `:385-458` 설계와 일치. v2.8.0 시점엔 단언이 파일에 없었으나(기록↔디스크 불일치) **v2.8.1(2026-08-24)에 메인 세션이 흐름 01 `onboarding-otp-input` 단언 직후 `.*후 다시 보내기`·`(?s).*메일이 보이지 않나요.*` 2줄을 실제로 추가하고 재실행 green**(`01-onboarding-signup.yaml:88-90`; 스팸 카드는 줄바꿈 Text라 (?s) 정규식) |
| H-50 | ② 이메일 1/2 · ④ 소셜 연결 오버레이 | ⚠️ | **② 1/2 실행 확보** — 흐름 01:47-73(빈 제출 → '이메일로 시작하기' → `bad@x` → '이메일 형식을 확인해 주세요'(:63) → '이메일 지우기'(:66) → hideKeyboard → '다른 방법으로 계속하기'(:70) → '반가워요, Pawcket'(:71-73)). 잔여는 ④ `onboarding-social-handoff`(`:468-481`)뿐이고 실계정 의존 — **축이 ①에서 ②로 이동** |

---

## 🔴 출시 차단 갭 (Plan §4.1 DoD 기준 — 잔여 4건)

| # | 갭 | 성격 |
|:--:|---|---|
| 1 | ~~영상 위치 메타 검증 실행 0~~ → **해소(Act-1)**: `©xyz` atom·60초·비MP4 거부 통합 테스트 실행. 잔여 61MB·poster는 🟡 | ✅ |
| 2 | ~~CI EXIF 게이트 실패~~ → **해소(Act-5)** | ✅ |
| 3 | ~~공식 시드 게시물 0건~~ → **해소(Act-3)** | ✅ |
| 4·5 | ~~계측·crash-free 미가동~~ → **해소(Act-3)** | ✅ |
| 6 | ~~UGC 신고 진입점 결함~~ → **해소(Act-6)**: `post-report` 상시 렌더(`PostCard.tsx:143-151`) + `SharedLinkViewer` 실동작(`:98,110-121`) + pgTAP 22 ③ `target_type='pet'` 수용. **잔여 T2 운영 판정 규칙은 #12로 이관** | ✅ |
| 7 | ~~universal link 무효~~ → **해소(Act-3)**, 실기 검증만 잔여(#15에 묶임) | ✅ |
| 8 | 푸시 실발송 미구현 — FCM 서비스 계정·APNs `.p8`·pg_cron 3종 외부 대기 | 개발+외부 |
| 9·10 | ~~초대 게임화·Maestro 07~09~~ → **해소(Act-4·Act-2)**, 현재 **14흐름 green** | ✅ |
| 11 | Apple revoke·Kakao/Google 실계정 로그인 실기 미완주 | 외부 |
| 12 | 법무(OQ-1·OQ-3)·운영 모더레이션 가이드 미확정 | 코드 외 |
| 13·14 | ~~퍼널 측정 불가~~·~~og-card text/html~~ → **해소(Act-5·v2.5.0)** | ✅ |
| 15 | **신규 — EAS Free plan iOS 빌드 쿼터 소진(2026-09-01 리셋)**. 리디자인·길동물 1급 프로필·0031/0032가 전부 main에만 있고 **preview 바이너리에 없다** → 실기 QA 자체가 막혀 있고, 아래 "실기·외부 의존" 갭 전부가 이 한 건에 묶인다 | 외부(계정·비용) |

**Act-7은 🔴을 한 건도 움직이지 않았다** — 잔여 4건(#8 푸시 · #11 실계정 로그인·Apple revoke · #12 법무·운영 · #15 EAS 쿼터)은 전부 코드 밖이다. **#15의 리셋 예정일(2026-09-01)이 일주일 앞**이고, ②의 20건이 전부 그 뒤에 줄 서 있다.

---

## 잔여 갭 — 처리 축별 분류

### ① 코드로 닫을 수 있음 (실기·외부 의존 없음)

**Act-7이 v2.7.0 ①의 10건 중 8건을 닫았다** — 인증 게시 왕복(H-14) · 프로필 편집 왕복(C-21) · `EditPostModal` 왕복(H-13) · 스트릭 타임존 경계(E-15·FR-22, as-of 인자 선행) · handle 문구 역동기화(C-25) · §5.6.7 ② 이메일 1/2(H-50) · 별명 맵 폴백(H-11) · 설계 §8.4 pgTAP 목록(H-44 헤더). 잔여 2건:

| 우선 | 갭 | 다음 행동 |
|:--:|---|---|
| 1 | ~~흐름 01 verify 단계 재전송 타이머·스팸함 카드 단언(H-49)~~ | **v2.8.1에서 마감** — 흐름 01 :88-90에 추가, 단독 재실행 green |
| 2 | 흐름 단언 커버리지 115/162(H-37) | ① 성격 미단언 15종 합류 — 프로필 헤더 6(`profile-pet-name`·`-handle`·`-level`·`-follower-count`·`-tab-posts`·`-tab-friends`) · `comment-input`/`comment-submit` · 챌린지 선택 2 · compose 시트 4 · `home-greeting` · `discover-search-input` |

**점수 밖 잔여 (문서·배포)**
- **0033이 production 미적용** — 로컬·preview까지. `get_streak(uuid)` DROP이 선행되는 교체이므로 배포 순서 주의(H-7의 3환경 정합이 이 마이그레이션에서만 깨져 있다)
- 설계 §8.4.2 `:796` 19행 `14` → `16`(헤더 합계 246은 정확) · §5.7의 `proof-skip`이 흐름에서 사라졌다(★ 99종 중 실제 단언 97종)

### ② 실기·외부 의존 (코드로 못 닫는다 — 전부 🔴#15 뒤에 줄 서 있다)

- **EAS iOS 빌드 쿼터(2026-09-01 리셋 또는 플랜 업그레이드)** — 아래 전부의 선행 조건
- **①에서 이관(Act-7)**: §5.6.7 ④ 소셜 연결 오버레이(H-50 — 실계정 의존). **Act-6 이관분 유지**: ShareSheet 6종(H-29 — 숏폼 공유는 **네이티브 Share 시트**라 앱 testID로 잡히지 않는다) · For You 무한 스크롤(C-20 — 시드가 페이지 크기 미만이라 2페이지가 만들어지지 않는다) · `care-nearby-error`(H-39 — 결정적 실패 트리거가 없다)
- 사진·영상 업로드 완주(C-24·E-16·B-10 61MB) · 숏폼 재생(C-23) — 로컬 스택에 storage-api·edge-runtime이 없다
- 소셜 로그인 Kakao·Google·Apple 실계정(FR-01) · Apple revoke(FR-13)
- universal link 앱 오픈·카톡 크롤러 OG 파싱(FR-25·B-11)
- 푸시 실발송 — FCM 서비스 계정 키·APNs `.p8`·`pg_cron`+`CRON_SECRET`(FR-14, 유일한 ❌)
- pgTAP **22파일** 전체 회귀(H-44) — `supabase test db`의 docker 마운트
- Android 흐름 06 재실행(E-17·FR-07)

### ③ 법무·운영

- OQ-1·OQ-3 법무 확정, 운영 모더레이션 가이드(🔴#12)
- `reports target_type='pet'`의 T2 운영 판정 경로(FR-11) — 스키마는 수용, 운영 규칙 미확정
- FR-15 일정 등록·편집 UI는 제품 우선순위 결정 대기(Plan에서 "후순위"로 명시)

---

## 90% 게이트 — 통과 유지 (92.5%)

현재 **92.8%(155/167, v2.8.1)**. 게이트 90%(150.3점)를 **+4.7점** 넘겼고 v2.7.0 대비 **+2.4%p**다(v2.8.0 시점 92.5%).

**v2.7.0의 예측은 절반만 맞았다.** "①을 전부 닫아도 산술 상한 95.4%(159/167)"라고 적었지만, ① 10건 중 8건을 닫고도 92.5%다. 이유는 산술이 아니라 **갭과 항목의 대응 관계**에 있다 — ①의 3건(H-29 ShareSheet · H-44 전 파일 회귀 · H-50 ④ 소셜)은 같은 항목 안에 ② 절반을 함께 지고 있어서 **갭은 닫혔지만 항목은 ⚠️로 남는다**. 갭 8건이 닫히고 항목은 7건만 뒤집힌 것도 같은 이유다.

**잔여 ⚠️23의 축 분류: ① 코드 2건 / ② 실기·외부 20건 / ③ 법무·운영 1건.** ①이 사실상 비었다 — 남은 2건(H-49 단언 2줄 · H-37 커버리지 15종)을 전부 닫아도 **코드 상한은 93.1%(155.5/167)**이고, 그 위로는 EAS 쿼터가 풀려 실기 QA가 돌기 전까지 오르지 않는다.

**다음 행동**: ① 2건은 흐름 편집 수준이라 다음 커밋에 붙이고, **0033을 production에 적용해 3환경 정합을 회복**한 뒤, 2026-09-01 EAS 쿼터 리셋에 맞춰 ②의 20건을 TestFlight 실기 QA 사이클로 묶는 것이 순서다.

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 2.8.1 | 2026-08-24 | **H-49 마감 — 92.5% → 92.8%** (✅144/⚠️22/❌1). v2.8.0이 지적한 기록↔디스크 불일치를 메인 세션이 해소: 흐름 01에 재전송 타이머·스팸함 카드 단언 추가(`:88-90`, 스팸 카드는 `(?s)` 정규식) 후 단독 재실행 green. 잔여 ① 1건(H-37 커버리지 15종), 코드 상한 93.1% | 메인 세션 |
| 2.8.0 | 2026-08-24 | **Act-7 반영 — 90.4% → 92.5%** (분모 불변 167). ⚠️→✅ 7건: C-21 프로필 편집 왕복(신규 흐름 `15-profile-edit`) · H-13 `EditPostModal` 수정 왕복(흐름 08) · H-14 인증 게시 왕복(흐름 02가 `proof-confirm`을 탭해 게시·스트릭까지) · E-15·FR-22 스트릭 타임존 경계(`0033`이 `get_streak(p_pet_id, p_as_of)`로 재정의 + pgTAP 12 plan 8로 23:50/00:10 결정화) · H-11 별명 맵 폴백 vitest · C-25 설계 §5.3 역동기화. Maestro iOS **14흐름 green**(순서 의존 13·14·15는 지정 순서 재실행), pgTAP 22파일 plan 246, vitest 114. **Act-7 주장 1건이 파일에 없어 H-49는 ⚠️ 유지**(흐름 01 재전송·스팸 카드 단언 0건 — 기록과 디스크 불일치). 잔여 ⚠️23의 축: ①2 / ②20 / ③1 — **① 코드 축이 사실상 비었고 코드 상한은 93.1%**. 🔴 잔여 4건 불변, 배포 잔여 1건(0033 production 미적용) | gap-detector + 메인 세션 코드 재확인 |
| 2.7.0 | 2026-08-23 | **Act-6 반영 — 86.8% → 90.4%, 90% 게이트 통과**. 분모 163 → 167(§5.6.7 로그인·온보딩 재디자인 4항목 신설, ✅2/⚠️2). ⚠️→✅ 13건: v2.6.0이 찾은 신규 결함 3건 전부 해소(스위처 `['pets']` throw+retry 2·`routine_proof_posted`가 실제 미션 라벨·`post-report` 상시 렌더 + `SharedLinkViewer` 실동작), pgTAP 22 신설 18 ok(`check_handle`·comments `author_pet_id` 정책·reports `target_type='pet'`·0019 숏폼 DDL)·19 확장 16 ok(별명 우선), 흐름 08에 챌린지 상세·목록 7종 + SwipeBack 제스처·흐름 02에 `proof-confirm`, ESLint가 services `ThrowStatement` 금지 + boundary에 `features/*/components/**` 합류. **실행이 실결함 1건 적발** — 형제 Modal로는 챌린지 상세가 열리지 않아 목록 Modal 안에 중첩(iOS). Maestro iOS 13/13 green. A·G 100%, 🔴 잔여 4건. 잔여 ⚠️30의 축 분류가 처음으로 ② 우위(①10 / ②19 / ③1) | gap-detector + 메인 세션 코드 재확인 |
| 2.6.0 | 2026-08-23 | **Design v2.1 기준 재산정 — 82.5% → 86.8%** (분모 117 → 163). 신규 카테고리 H(v2.1 보강 46항목: 이름 규약 0031/0032·게시물 수정/삭제·활성 펫 축 분리·디자인 시스템·화면별 명세·testID 계약·조회 실패 규약·테스트 자산) 추가 + 기존 117항목 전수 재검증으로 ⚠️→✅ 9건. 실행 근거: Maestro iOS 13/13 green·pgTAP 17~21 102 ok·vitest 113/8·0032 3환경 적용·시뮬 수동 확인. 신규 결함 3건(스위처 `['pets']` 실패 삼킴·`routine_proof_posted` payload·`post-report` 미노출), 설계 역동기화 6건, testID 계약 162종 파손 0건·흐름 단언 94/162. 본문 A~G 항목표를 v2.1.0 이후 처음으로 실제 판정과 재동기화 | gap-detector + 메인 세션 코드 재확인 |
| 2.5.0 | 2026-08-16 | **QA 대행 — 81.2 → 82.5%** (⚠️→✅ 3건: FR-16 공통 속성 실확인·C-22 전환 실행·FR-28 딥링크 클레임 완주). 신규 🔴#14: og-card text/html이 플랫폼에서 text/plain 강제(첫 배포부터) — Vercel 이전 필요. 접근성 병합 실결함 1건 수정 | 메인 세션 (QA 대행) |
| 2.4.2 | 2026-08-16 | **Act-5 — 81.2% 유지, 🔴 3건 해소(#13·#9·#10 정리)**. 태소노미 v2 완결(서버 발행 2종 + pgTAP 16 신설 6/6), 계측 환경 분리(env 속성·Sentry environment), 흐름 09 실탭 재작성(8/8 재통과), 0022 회귀 가드. pgTAP 16파일 122 assertion. 잔여 ⚠️의 점수 이동은 실기 QA 의존 | 메인 세션 (Act-5) |
| 2.4.1 | 2026-08-15 | **전면 재스캔 — 82.9% → 81.2%** (✅→⚠️ 4건: FR-16·C-22·주체 표시·E-17). 신규 🔴#13(first_reaction_received 부재 = 퍼널 측정 불가), 미푸시 31커밋(CI 미검증), preview/production 계측 키 미분리 적발. targeted 재산정의 편향(존재=근거)을 전수 대조가 교정 | gap-detector (전면 재스캔) |
| 2.4.0 | 2026-08-15 | **Act-4 — 82.9%** (▲3.8). ❌ 5→1: E-7 keyset 테스트가 실손실 결함을 재현·0023 오프셋 전환(3환경), C-22 전역 스위처·C-15 Founding 섹션(E2E assert 통과), FR-28 초대 게임화(0024+pgTAP 9/9, 딥링크 실기만 잔여 ⚠️). FR-16 계측 ✅(공통 속성+identify), preflight 7종 완전 통과(Kakao/Google 키 발굴·주입 + Android OAuth 클라이언트 생성). Maestro 8/8 재통과. 잔여 ❌ = FR-14 푸시(FCM 외부 3종) | 메인 세션 (Act-4) |
| 2.3.3 | 2026-08-14 | **재빌드 + E2E 회귀 — 79.1% 유지.** 엔타이틀먼트 반영 재빌드 후 iOS 8흐름 재통과, PostHog에 앱 발신 이벤트 9종 실시간 수신 실증(계측 가동 완결). FR-16 잔여: 공통 속성 3종 부착 + identify 검증 | 메인 세션 (Act-3) |
| 2.3.2 | 2026-08-14 | **Act-3 합류 완료 — 79.1% 유지, 🔴 12건 중 4건 해소(#3·#4·#5·#7)**. PostHog 키·Sentry DSN 확보(브라우저 이어받기)·eas.json 배선·수집 실수신 검증, short_viewed 발행(태소노미 v2 완결), preflight PostHog·Sentry 통과. 잔여 외부: Kakao/Google(#11)·FCM(#8). 다음 재산정은 재빌드 회귀+계측 발화 확인 후 | 메인 세션 (Act-3) |
| 2.3.1 | 2026-08-14 | **Act-3 외부 값 합류 1차 — 79.1% 유지** (🔴 트래커 갱신). 0021·0022 원격 적용 preview+production(🔴#3 해소, Supabase MCP), AASA Team ID 실값 배포 + associatedDomains 배선(🔴#7 iOS측 해소), 공유 체인(pawcketapp.com → og-card → DB) 전 구간 실검증. 잔여: assetlinks SHA256·PostHog·Sentry·Kakao/Google 키 | 메인 세션 (Act-3) |
| 2.3.0 | 2026-08-13 | **Act-2 반영 — 79.1%** (▲9.0). Maestro iOS 8개 흐름 전부 통과 — 신규 07(팔로우)·08(챌린지 참가+태그 인증)·09(숏폼 레일), 02에 XP·스트릭 assert. 실행이 결함 2건을 찾아 수정(홈 피드 숏폼 혼입 → 0022, iOS 접근성 라벨 병합 → 매처 규약). C 53.8→71.2, E 58.8→82.4. 잔여 ⚠️의 2/3가 외부 의존 — Act-3는 외부 값(계측 키·AASA·0021 원격) 합류 | 메인 세션 (Act-2) |
| 2.2.0 | 2026-08-13 | **Act-1 반영 — 70.1%** (▲8.6). 전면 재스캔 아님. 인프라 근본 원인(Colima 미마운트) 해소로 로컬 EF 서빙·통합 테스트 개통 — 위치 atom 거부 실행 검증(🔴#1), CI EXIF 경로 교체(🔴#2), 공식 게시물 시드 로컬 적용(🔴#3 부분). pgTAP 101 assertion(스트릭 6·배지 8·소셜 자산 3·언팔 2 추가). 화면 ❌ 6건을 구현으로 ⚠️ 전환(무한 스크롤·XP 토스트·주체 표시·프로필 편집·펫 신고·숏폼 공유). 설계 역동기화 3건 확정. 잔여 상승분은 E2E 07~09와 외부 의존(#7~#12)에 묶임 | 메인 세션 (Act-1) |
| 2.1.0 | 2026-08-13 | **Animal SNS 전환 첫 산정 — 61.5%** (117항목, ✅44/⚠️56/❌17). 실행 근거: pgTAP 90 assertion ×3회·vitest 77·Maestro iOS 01~05 완주(iPhone 17 Pro)·원격 2프로젝트 적용+EF 실검증. 형태는 "서버 82% / 화면·검증 44%" — P1~P7 트레인이 서버·인프라를 먼저 굳혔고 화면 실행 근거가 다음 Act의 본체다. 🔴 12건(개발 6·외부 5·코드 외 1) 도출, 설계 역동기화 3건 식별 | gap-detector + 메인 세션 코드 재확인 |
| 2.0.0 | 2026-08-13 | Baseline 리셋 — 게이트 1 분석(v0.9, 85.1%) 아카이브, 새 체크리스트 기준 재시작 | 메인 세션 |
