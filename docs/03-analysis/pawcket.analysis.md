# Pawcket Analysis Report

> **Analysis Type**: Gap Analysis (PDCA Check)
>
> **Project**: Pawcket
> **Version**: 0.1.0 (pre-release)
> **Analyst**: gap-detector agent — 핵심 판정은 메인 세션에서 코드 재확인
> **Date**: 2026-09-27 (v2.10.0 — 커밋 `b16d214`·`7e642ca`·`f012b2e`(Batch 4·5·6) + `0ab2a6d`(설계 v2.2 잔재 정정) 반영)
> **Design Doc**: [pawcket.design.md](../02-design/features/pawcket.design.md) (**v2.2** 표기 유지, 본문은 2026-09-27까지 인플레이스 개정 — §2.2 `create_post`·클라 poster(`:87-88`) · §5.6.3 `useIsFocused`(`:618`) · §8.2 poster 문구(`:785`) · §5.7 "인벤토리 보강" 행(`:696`) · §3.4 0043 3행(`:381-383`) · §4 재정의·유지 행(`:460`·`:472`) · §8.4.2 31파일(`:835`) · §11.5 Batch 4~6 행(`:974-976`). **Version History는 여전히 v2.2(2026-09-20)에 멈춰 있다** — I-38 재개방)
> **Plan Doc**: [pawcket.plan.md](../01-plan/features/pawcket.plan.md) (v2.0) + [pawcket-audit-2026-09.plan.md](../01-plan/features/pawcket-audit-2026-09.plan.md) (외부 점검 #13~#33 Batch 1~3 + **§6 #1~#12 Batch 4·5·6** — #18 FCM 제외)
> **Overall Match Rate**: **90.2%** (✅182 / ⚠️42 / ❌1, 225항목) — **90% 게이트 통과** (203 / 202.5, +0.5점)
> **산정 이력**: baseline 리셋 → 61.5% → 70.1% → 79.1% → 82.9% → 81.2% (전면 재스캔 하향) → 82.5% (v2.5.0 QA 대행) → 86.8% (v2.6.0 — Design v2.1 기준 재산정) → 90.4% (v2.7.0 — Act-6) → **92.5% (v2.8.0 — Act-7: 흐름 15 신설·흐름 02/08 왕복 완주·`get_streak` as-of 인자 + pgTAP 12 경계 2, ⚠️→✅ 7건 / 분모 불변 167)** → **92.8% (v2.8.1 — H-49 흐름 01 재전송·스팸 카드 단언을 실제로 추가하고 재실행 green, ⚠️→✅ 1건)** → **86.5% (v2.9.0 — 카테고리 I 40항목 신설. 서버는 pgTAP 26~30으로 굳었고 클라 18항목 중 실행 근거는 4건, 0039 회귀 1건 적발. 기존 167항목은 -1.5점뿐이고 하락의 본체는 분모다)** → **89.9% (v2.9.1 — 커밋 397d2dc: 0042 회귀 복원·pgTAP 전 파일 329 ok·`onDrop` 계측·실기 QA 기록·설계 v2.2. 판정 이동 10건, 분모 불변 207. 게이트까지 0.3점)** → **90.8% (v2.9.2 — 커밋 1a82bf4: `mdat` 거부 + §4.1 모순 해소. 전달 5건 중 **2건만 완결**이라 판정 이동도 2건, 분모 불변 207. **게이트 통과**, ❌은 FR-14 하나)** → **90.2% (v2.10.0 — 분모 207 → 225. 카테고리 J 18항목 신설(#1~#12 + §6 구현 편차 6): ✅12/⚠️6 = 83.3%. **기존 207은 188점 불변** — ⚠️→✅ 2건(I-36·I-39)과 ✅→⚠️ 2건(H-44 §8.4.2 수치·I-38 문서 이력)이 정확히 상쇄됐다. 게이트는 +0.5점으로 통과)**

---

## 0. 총괄 Match Rate (v2.10.0 — Batch 4·5·6 + 설계 v2.2 잔재 정정 반영)

| 카테고리 | 항목 | ✅ | ⚠️ | ❌ | 비율 | v2.9.2 | v2.9.1 |
|---|:--:|:--:|:--:|:--:|:--:|:--:|:--:|
| A. 전환 스키마 (0013~0023) | 20 | 20 | 0 | 0 | **100%** | 100% | 100% |
| B. API (RPC v2·신규·EF) | 11 | 9 | 2 | 0 | **90.9%** | 90.9% | 90.9% |
| C. 화면·컨텍스트 (§5.1~§5.4) | 26 | 23 | 3 | 0 | **94.2%** | 94.2% | 94.2% |
| D. 에러 처리 (§6.1~§6.3) | 6 | 5 | 1 | 0 | **91.7%** | 91.7% | 91.7% |
| E. 테스트 계획 (§8.1~§8.3) | 17 | 13 | 4 | 0 | **88.2%** | 88.2% | 88.2% |
| F. Plan FR-01~28 | 28 | 21 | 6 | 1 | **85.7%** | 85.7% | 85.7% |
| G. 레이어·컨벤션 (§9) | 9 | 9 | 0 | 0 | **100%** | 100% | 100% |
| H. v2.1 보강 (§3.5·§4.1·§5.2.1·§5.5~§5.7·§6.4·§8.4) | 50 | 41 | 9 | 0 | **91.0%** | 92.0% | 92.0% |
| I. 2026-09 외부 점검 (#13~#33·추가 4·0037~0042) | 40 | 29 | 11 | 0 | **86.3%** | 85.0% | 80.0% |
| **J. 점검 추가분 (#1~#12·Batch 4·5·6 편차)** | **18** | **12** | **6** | **0** | **83.3%** | — | — |
| **전체** | **225** | **182** | **42** | **1** | **90.2%** | 90.8% | 89.9% |

산식(v0.1부터 동일): `(✅ + ⚠️×0.5) / 전체` = (182 + 21) / 225 = 203 / 225 = **90.2%**. 게이트 90% = **202.5점** — **+0.5점으로 통과**.

**분모 불변(167)**: v2.8.0은 항목을 신설하지 않았다 — v2.7.0과 **항목 단위 비교가 그대로 유효**하다.

**분모 변경(163 → 167)**: Design v2.1 §5.6.7(로그인·온보딩 재디자인)을 H-47~H-50 4항목으로 추가했다. 그 밖의 항목 구성은 v2.6.0과 동일하므로 **v2.6.0과의 비교는 항목 단위로 그대로 유효하다**.

**앞선 분모 변경(117 → 163, v2.6.0)**: Design v2.1이 신설한 §3.5·§4.1·§5.2.1·§5.5~§5.7·§6.4·§8.4를 카테고리 H로 추가한 결과다. v2.5.0 이전과의 비교는 **카테고리 비율로** 하는 것이 정확하다.

### 2026-09-27 재산정 (v2.10.0 — Batch 4·5·6 + 설계 v2.2 잔재, 90.8% → 90.2%)

**분모 변경(207 → 225)**: 감사 계획서 §6의 #1~#12(2026-09-20 접수)와 그 구현(Batch 4·5·6 — 커밋 `b16d214`·`7e642ca`·`f012b2e`)을 **카테고리 J 18항목**으로 신설했다 — 점검 번호 12개 + §6이 배치별로 적어 둔 **구현 편차 6개**. 기존 207항목의 구성은 그대로라 **v2.9.2와 항목 단위 비교가 유효**하다.

**기존 207은 188점 불변 — 둘이 올라가고 둘이 내려갔다**

| 이동 | 항목 | 근거 |
|---|---|---|
| ⚠️→✅ | **I-36** 화면 명세 | 설계 `:618`이 "`activeIndex`만 재생, **탭 이탈 시 `useIsFocused()`가 false가 되어 정지**(점검 추가 위험 1)"으로 갱신 — `ShortsScreen.tsx:15,114`와 같은 말을 한다. 3종(§5.2.1·§5.6.6·§5.6.3) 전부 닫혔다 |
| ⚠️→✅ | **I-39** poster·post_media 잔재 | `:87-88`이 "EF가 `{storage_path, duration_seconds}` 반환 → 클라가 커버를 media-ingest로 → **`create_post` RPC(0039)가 posts+post_media를 한 트랜잭션으로 생성**"으로, `:785`가 "poster는 클라 편집 화면이 media-ingest로 올린다"로 정정 — 3곳 전부 닫혔다 |
| ✅→⚠️ | **H-44** pgTAP 파일·plan 합계 | §8.4.2 `:835`가 "31파일 / `select plan()` 합계 **344** / 344 ok"라고 적었지만 **31개 파일의 `plan()`을 실제로 합산하면 343**이고, `:841` 19행은 `14`인데 파일은 `plan(16)`이다(`19_care_task_reminders.test.sql:10`). **v2.9.1이 닫았다고 기록한 ⓐ(19행)가 같은 자리에서 다시 열렸다** |
| ✅→⚠️ | **I-38** 문서 이력 | Version History가 **v2.2(2026-09-20)에 멈춘 채** 본문이 §2.2·§5.6.3·§5.7·§8.2·§8.4.1·§8.4.3을 이번 사이클에 고쳤다. §11.5 `:974-976`의 Batch 4·6 행은 커밋 해시 대신 "(이번 커밋)"이고(`b16d214`·`f012b2e` 미기입), v2.2 행의 "§8.4.2 pgTAP 30파일 329"는 본문(31파일 344)과도 어긋난다 |

**⚠️ 유지 3건 — 전달된 설계 정정 5건 중 셋이 또 부분 반영이다**

| 항목 | 닫힌 것 | 남은 것 |
|---|---|---|
| **H-36** §5.7 계약 표 | **죽은 ★ 선택자 2종 소멸(G25 해소)** — `:694`가 ★`-birthdate-input`을 `birth-{year,month,day}-sheet`로 교체했고 `pet-row-{i}-memorial`이 사라졌다(`:696`·`:703`에 `-name`/`-invite`/`-undo-memorial`만). `:696`에 "인벤토리 보강" 행이 신설되며 v2.9.2가 센 미기재 20종 중 **13종이 합류** | `:696`이 스스로 **"코드 전수 207개 대조"**라고 선언했는데 `comments-load-older`(`CommentsModal.tsx:166`)·`composer-back`·`profile-new-pet-name-input`·`profile-add-{dog,cat}`·`profile-invite-code-input`·`profile-invite-accept`·`profile-settings-close` **7종**과 **Batch 6 신규 `today-dropped-badge`**(§5.7·§5.6.2 어디에도 없다 — §11.5 `:975`는 §5.6.2를 가리킨다), 그리고 `onboarding-go-login`·`short-editor-{mute,next,cover-strip,back}`·`short-upload-summary`·`notification-inbox(-back)`·`notification-empty`·`feed-recycle-divider`·`birth-{year,month,day}-{값}`이 표 밖이다. `:703`은 여전히 `consent-switch-{tos,privacy,marketing}`. 파손(흐름이 쓰는데 코드에 없는 id)은 **여전히 0** |
| **H-43** Maestro 흐름 구성 | `:806`이 스위트 구성을 처음으로 명시 열거한다(iOS `01~05·07~16`, Android `01~06`) | 같은 줄이 그 열거를 **"16흐름 / 2026-09-13 16/16 green"**이라고 센다 — `e2e.sh:31-35`의 iOS `FLOWS`는 **15**이고 자체 열거(5+10)도 15다(16번째 파일 `06-offline-resync-android`는 Android 전용). **흐름 표 `:810-825`에는 아직 `16-notification-inbox` 행이 없다** — v2.9.0의 원래 지적이 그대로 남았다 |
| **H-45** vitest 파일 목록 | `:857` 헤더가 **26파일 / 169 passed / 8 skipped(177)**로 실측과 일치(`apps/mobile/src` 테스트 파일 26개 확인) | 같은 줄의 내역이 여전히 **10+4+4=18**을 열거한다 — `relative-time`·`seen-store`는 설계 전체에 0회 등장하고, `src/services` 계층(`queue-flush`·`session`)이 구분되지 않는다 |

**카테고리 J — 서버는 또 굳었고, 클라는 또 안 굳었다**

J의 ✅ 12건 중 **10건이 서버·EF**다(pgTAP 31 14 assert + deno 17 = `mp4_test` 12 + `media_test` 5). 클라 ✅는 **J-10(큐 소유자) 하나**이고, ⚠️ 6건 중 4건이 클라다(J-9·J-11·J-12·J-18). **v2.9.0이 "서버는 굳었고 클라는 안 굳었다"고 적은 형태가 세 번째로 반복됐다** — 이번엔 표본이 작아서(클라 5항목 중 1건 ✅) 더 선명하다.

다만 v2.9.0과 결정적으로 다른 것이 하나 있다. **Batch 4는 0039가 만든 회귀(v2.9.0 🔴#16)의 재발을 구조적으로 피했다** — 0043 `:78-114`가 재정의한 `posts_select`·`comments_select`·`comments_insert`·`likes_insert`는 **마지막 정의인 0015 `:36-44,59-75,99-102`의 본문과 일치**하고 바뀐 것은 NOT EXISTS → `is_blocked_either`/`post_author_blocked` 치환뿐이다. §11.5가 남긴 "재정의는 마지막 마이그레이션 본문에서 시작한다"는 규약이 **실제로 지켜진 첫 사례**다(J-15).

**실행 근거 (이번 사이클, 전부 디스크 실측)**
- **pgTAP 31파일** — `31_content_integrity.test.sql:10` `plan(14)`. `select plan()` 전수 합산은 **343**으로, 전달값 344와 1 차이다(G31). 프로필 시드는 31파일 중 **30파일**에 들어갔고 빠진 하나는 `04_age_gate`다 — 프로필 생성 이전 경로를 겨누는 파일이라 정합이다
- **deno test 17** — `video-ingest/mp4_test.ts` **12**(구조 7 + 위치 5: `:85` uuid 박스 안 XMP GPS · `:91` moov/udta `loci` · `:97` **mdat의 'velocity'는 통과**(오탐 방지) · `:103` `©xyz`) · `account-delete/media_test.ts` **5**(`:8` 1,001개 페이지 순회 · `:20` 경계 · `:30` list 오류 전파 · `:40` 보존 제외 · `:45` chunk)
- **vitest 26파일 169 passed / 8 skipped** — 큐 15건(`services/__tests__/queue-flush.test.ts` 7 + `lib/__tests__/offline-queue.test.ts` 8)
- **Maestro iOS 01·02·05·07·09 green**(Batch 6 후, Batch 4 후에는 01·02·07·09) — **전부 기존 흐름의 회귀 실행이고 Batch 4~6이 추가한 UI를 단언하는 흐름은 0건**이다(`.maestro/` 전체에 `today-dropped-badge` 0회)
- **새 preview 빌드(EAS `9537cf44`)는 진행 중** — 완료 전이라 **기기 근거로 세지 않았다**. `docs/qa/device-qa-audit-2026-09.md:24-27`의 자동 근거 표도 Batch 4 이전 수치에 멈춰 있다(G39)

**90% 게이트 — 통과 (90.2%, +0.5점)**

(182 + 42×0.5) / 225 = **203 / 225 = 90.2%**. 게이트 **202.5점**을 **0.5점** 넘겼다 — v2.9.2의 +1.7점보다 얇다. 분모가 18 늘고 신설분이 83.3%에 그쳤는데도 게이트를 지킨 것은 기존 207이 188점을 유지했기 때문이고, 그 유지는 **상승 2건과 하락 2건의 우연한 상쇄**다. 다음 사이클에 설계 수치 4건(H-43·H-44·H-45·I-38)이 닫히지 않으면 같은 자리에서 다시 내려간다. ❌는 여전히 **FR-14(푸시 실발송) 하나**다.

**이번 사이클의 새 결함 유형 — 문서가 스스로 선언한 완결성**

v2.9.2는 "요약을 그대로 받았으면 92.0%로 적었을 것"이라고 썼다. 이번에 요약과 디스크가 어긋난 자리는 **문서가 자기 입으로 적은 수치**였다 — "코드 전수 **207개** 대조"(실제 7종+ 누락) · "31파일 **344**"(실제 343) · "iOS **16흐름 16/16**"(실제 15). **인벤토리를 갱신하면서 그 인벤토리의 완결성을 함께 선언한 것**이 이번 사이클이 남긴 새 함정이다. 선언이 없으면 다음 산정이 차이를 갭으로 적지만, 선언이 있으면 그 선언 자체가 갭이 된다.

**v2.9.0 갭 트래커 갱신**: **G13**(poster 잔재 3곳)·**G14**(화면 명세 3종)·**G25**(죽은 ★ 선택자 2종) **해소** / **G12**(§5.7 미기재)·**G9**(§8.4.1)·**G11**(§8.4.3)은 부분 잔존 / **G10은 재개방**(§8.4.2 수치 → G31).

**v2.10.0 신규 갭 (G28~G39 — 🟡9 / 🔵3)**

| # | 심각도 | 위치 | 무엇을 바꾸나 |
|---|:--:|---|---|
| G28 | 🟡 | `queue-flush.ts:109,122-126` ↔ `App.tsx:50` | **코드** — `droppedItems`는 모듈 전역인데 `cancelScheduledFlush()`는 타이머와 `consecutiveRetries`만 끊는다. **A 계정의 폐기 배너가 B 계정 오늘 탭에 보인다** — #9·#10 격리 의도와 정면으로 어긋난다. 계정 전환 시 `clearDroppedItems()`를 함께 호출 |
| G29 | 🟡 | `lib/sqlite-queue-store.ts` | **테스트** — 운영 경로인 sqlite 스토어에 테스트가 0. `user_id` 열 추가(`:16-20`)와 SQL 소유자 필터(`:36-42`)가 무검증이고, 큐 테스트 15건은 전부 메모리 스토어를 쓴다. **소유자 필터 구현이 두 개**(JS `offline-queue.ts:87-92` ↔ SQL)인데 검증된 것은 하나다 |
| G30 | 🟡 | `app/App.tsx:46-53` · `services/session.ts:40-47` | **테스트** — 계획 §6 #9가 약속한 "vitest: A→B 전환 시 B 조회 실행"이 미이행이고 `App.tsx` 테스트 파일이 없다. `currentSessionUserId()`도 무테스트(`session.test.ts`는 `currentUserId` 4건뿐) |
| G31 | 🟡 | 설계 `:835`·`:841` | **설계** — §8.4.2 합계 `344` → **343**(31파일 `plan()` 실합), 19행 `14` → **16**. v2.9.1이 닫았다고 적은 ⓐ의 재개방이다 |
| G32 | 🟡 | 설계 `:806`·`:810-825` | **설계** — "iOS 16흐름 / 16/16 green" → **15흐름**(`e2e.sh:31-35`; `06`은 Android 전용) + **흐름 표에 `16-notification-inbox` 행 신설** |
| G33 | 🟡 | 설계 `:696`·`:703` | **설계** — "코드 전수 207개 대조" 선언을 지키려면 `comments-load-older`·`composer-back`·`profile-new-pet-name-input`·`profile-add-{dog,cat}`·`profile-invite-code-input`·`profile-invite-accept`·`profile-settings-close`·**`today-dropped-badge`**·`onboarding-go-login`·`short-editor-*`·`short-upload-summary`·`notification-inbox*`·`feed-recycle-divider`·`birth-{year,month,day}-{값}`을 넣거나 **선언을 지운다**. `:703`의 `consent-switch` 3종도 |
| G34 | 🟡 | 설계 `:974-976` · Version History `:987` | **설계** — Version History에 **v2.3 행**(0043·Batch 5·6·잔재 정정) 신설 + §11.5의 "(이번 커밋)"을 `b16d214`·`f012b2e`로 기입. **본문만 고치고 이력을 안 남기면 다음 산정이 또 이 자리에서 막힌다**(v2.9.1 G8의 반복) |
| G35 | 🟡 | `account-delete/index.ts:56-77` | **테스트** — keep 집합 도출부(`post_media.storage_path`/`poster_path` + `pets.avatar_path` like 필터)에 단언 0. `media_test.ts`에 가짜 쿼리 결과로 keep 집합을 만드는 케이스를 더하거나, EF 통합 잡에서 1,001개 × `keep_posts` 조합을 돈다 |
| G36 | 🔵 | `queue-flush.ts:75-80` | **코드** — `/^(PGRST\|22\|23\|42)/`는 5자 SQLSTATE 계열이 아니라 접두 매칭이라 `'42'`로 시작하는 비-SQLSTATE 코드도 attempts를 소모한다. `/^(PGRST\|(22\|23\|42)[0-9A-Z]{3}$)/` 형태로 조인다 |
| G37 | 🔵 | `0043:174-176`·`:142-148` | **테스트** — `ANIMAL_NOT_ACTIVE` 분기와 `require_profile` 14테이블 중 13테이블이 무단언(pgTAP 31이 겨누는 것은 `create_pet` 1경로). 종결 상태 1건 + 대표 테이블 2~3건 추가 |
| G38 | 🔵 | 설계 §6.3 | **설계** — `keep_posts` 미디어 보존과 새 삭제 순서가 §6.3에 없다(설계 전체에서 `keep_posts`는 `:472`·`:813`·`:976`뿐) |
| G39 | 🟡 | `docs/qa/device-qa-audit-2026-09.md:24-27` | **문서** — 자동 근거 표가 Batch 4 이전 수치에 멈췄다: Maestro "iOS 16흐름"(실제 15) · vitest 164(→169) · pgTAP 30파일 329(→31파일 343) · deno 7(→17). **이 문서는 v2.9.1에서 판정 근거로 승격됐다** — 수치가 낡으면 다음 사이클에 근거 등급이 다시 내려간다 |

**잔여 ⚠️42의 축: ① 코드·흐름·문서 22 / ② 실기·외부 19 / ③ 법무·운영 1.** J의 ⚠️ 6건이 전부 ①이고(테스트·흐름·문서로 닫힌다) 설계 인벤토리 3종(H-36·H-43·H-45)과 I-38도 ①이다.

**다음 한 걸음 (전부 ①, 합계 +3.0점 → 91.6%)**: ① `clearDroppedItems()` 합류 + sqlite 스토어·계정 전환 vitest(G28~G30 → J-9·J-18) ② 설계 수치 3종 정정 + Version History v2.3(G31·G32·G34 → H-43·H-44·I-38 — **네 항목이 전부 문서 편집이다**) ③ §5.7에 7종 + `today-dropped-badge`(G33 → H-36).

### 2026-09-20 재산정 (v2.9.2 — 커밋 `1a82bf4` 반영, 89.9% → 90.8%)

**분모 불변(207)**. 판정 이동은 **2건**이다 — 전달받은 5건 중 **2건만 디스크에서 완결로 확인됐고 3건은 부분 반영**이었다.

**❌→✅ 2건**

| 항목 | 근거 |
|---|---|
| I-15 #31 `mdat` 미검증 | `video-ingest/index.ts:64-66` — `!info.hasMoov \|\| !info.hasVideoTrack \|\| !info.hasMdat`이 거부 조건이 됐고 `:65`가 세 플래그를 구조 로그로 남긴다. 메시지 `not a playable mp4 (no video track or media data)`. deno check·`mp4_test` 7 passed, preview·production 재배포(번들 동일) |
| I-35 §4.1 `create_post` 자기모순 | `:473`이 "**수정·삭제는** PostgREST + 0015 정책, **생성은 0039부터 `create_post` RPC**(§4 표)"로 갈렸고 `:479` 행 머리가 **`RPC create_post`**로 바뀌었다 — §4 `:457`과의 모순이 소멸했다 |

**⚠️ 유지 3건 — 부분 반영이라 올리지 않았다**

| 항목 | 닫힌 것 | 남은 것 |
|---|---|---|
| **H-36** §5.7 계약 표 | `:690`에 "점검 대응·최근 추가 (v2.2)" 행 신설 — **11종**(`post-video`·`time-sheet` 4종·`profile-check-failed/-retry`·`shared-post(-close)`·`care-reminder`) | **약 20종이 아직 표 밖이다**: `comment-report-{id}`·`comment-delete-{id}`·`comments-load-older`·`composer-back`·`consent-switch-{location,location_third_party,media_ai_analysis}`(`:697`은 아직 tos/privacy/marketing만)·`animal-tab-daily`·`care-log-{sighted,med}`·`animal-edit-reject-{field}`·`animal-report`·`animal-composer-photo`·`pet-row-{i}-name`/`-undo-memorial`·`profile-new-pet-name-input`·`profile-add-{dog,cat}`·`profile-invite-code-input`·`profile-invite-accept`·`profile-settings-close`. **죽은 ★ 선택자도 그대로** — `:689`의 ★`-birthdate-input`은 §5.6.7 `:648`이 이미 드롭다운 3종으로 교체했다고 적은 것이다(G25) |
| **I-36** 화면 명세 3종 | §5.2.1 `:533` 렌더 조건이 `hydrated && (active \|\| cared.length > 0)` + #29 주석 / §5.6.6 `:641`이 `PostVideo`·50개 페이지·`comments-load-older`·`comment-report-{id}`를 기술 | §5.6.3 `:613`이 **여전히 "`activeIndex`만 재생"**이고 `isFocused` 언급이 0이다 — I-32(숏폼 포커스 정지)의 설계 축이 그대로 열려 있다 |
| **I-39** poster 잔재 3곳 | §3.2 `:343`이 "클라 편집 화면이 뽑은 프레임을 media-ingest로 올린 커버(§5.6.9)"로 정정 | §8.2 `:779`가 아직 "정상본 저장+**poster 생성**"(서버 생성 전제) · §2.2 `:87`이 아직 "EF가 `post_media` 반환 → posts 생성"(생성은 이제 `create_post` 한 트랜잭션) |

**전달 내용과 디스크가 어긋난 지점 (기록해 둔다)**

전달 메모는 §5.7 신설 행에 `comment-report/delete-{id}`·`comments-load-older`·`onboarding-go-login`·`short-editor*`·`short-upload-summary`가 들어갔다고 적었지만, `:690`의 실제 목록은 **11종이고 그 다섯은 없다**. 앞 셋은 §5.6.6 본문으로 갔고, `onboarding-go-login`·`short-editor*`·`short-upload-summary`는 §5.6.7 `:654`·§5.6.3 `:615-618` **본문에 원래 있었다**(표에는 없다). `global-pet-switcher`·`pet-switcher-overlay`가 빠진 것은 `:697`에 이미 있었기 때문이라 "이미 있던 것은 제외"라는 설명과 맞는다. **세 항목을 ⚠️로 유지한 근거가 이 대조다** — 요약을 그대로 받았으면 92.0%로 적었을 것이다.

**90% 게이트 — 통과 (90.8%)**

(170 + 36×0.5) / 207 = **188 / 207 = 90.8%**. 게이트 186.3점을 **+1.7점** 넘겼다. v2.9.0의 86.5%에서 두 사이클 만에 복귀했고, **❌은 FR-14(푸시 실발송) 하나만 남았다** — 카테고리 I의 ❌는 0이 됐다.

게이트를 넘긴 것은 **"닫은 것만 세는" 기준을 유지한 상태에서**다. 부분 반영 3건을 함께 올렸다면 92.0%로 보였겠지만, 그 3건은 **다음 사이클에 같은 자리에서 다시 열린다** — v2.8.0의 H-49, v2.9.0의 §11.4가 그랬듯이.

**잔여 ⚠️36의 축: ①16 / ②19 / ③1** (불변 — 이번 이동은 둘 다 ❌→✅라 ⚠️ 구성이 바뀌지 않았다).

**다음 한 걸음 (전부 문서 편집, 합계 +2.0점 → 91.8%)**: ① §5.7에 남은 20종 + 죽은 ★ 1종(G12·G25) ② §5.6.3 `isFocused` · §8.2 poster · §2.2 EF 반환(G13·G14 잔여) ③ §8.4.1 14→15흐름 · §8.4.3 18→26파일(G9·G11).

### 2026-09-20 재산정 (v2.9.1 — 커밋 `397d2dc` 반영, 86.5% → 89.9%)

**분모 불변(207)** — 항목을 신설하지 않았다. v2.9.0과 **항목 단위 비교가 그대로 유효**하다.

**디스크 확인 (판정 이동 전에 5건 전부 파일로 재확인)**

| 갭 | 확인한 것 |
|---|---|
| G1 | `00000000000042_reports_triage_restore_animal_killswitch.sql:31-34`가 `community_animal → suspended` 분기를 복원했다. 0027 본문 + 0039의 status/resolved_at/created_at 강제를 합친 형태이고 `:39`가 revoke를 재발행한다. 헤더 주석 `:7-8`이 재발 방지 규약까지 남겼다 |
| G2 | `docs/qa/device-qa-audit-2026-09.md:26` — **pgTAP 30파일 329 ok / 0 not ok**(0042 적용 후 전 파일, 2026-09-20). 설계 §8.4.2 `:828` 헤더가 같은 수치로 갱신됐고 `:845`가 **18 ㉑~㉓을 0042의 회귀 단언으로 명시** |
| G5 | `queue-flush.ts:119-125`의 `onDrop`이 MAX_ATTEMPTS 도달 시 `track('queue_item_dropped', {hint:'MAX_ATTEMPTS'})` + `reported(err(…, {report:true}))`를 발화하고 `:138`이 이를 `flushQueue`에 전달한다 |
| G3 | `docs/qa/device-qa-audit-2026-09.md` 신설 — 체크리스트 7항목(`:10-16`) + 자동 근거 표(`:22-27`) + **미확인 3건 명시**(`:29-33`) |
| G8 | 설계 §6.1 `:703-714`(`INVALID_TIMEZONE` 행 + **정본을 `result.ts`의 SERVER_CODES로 선언**) · §8.4.2 `:828-845` · **§11.5 `:955-968` 신설**(대응 커밋 표 + 재정의 규약) · Version History `:976` **v2.2** |

**판정 이동 10건**

❌→✅ 4건

| 항목 | 근거 |
|---|---|
| I-40 0039 회귀 | 0042 복원 + **pgTAP 18이 25/25 green**(전 파일 329 ok에 포함) |
| I-21 폐기 계측 | `onDrop` 배선 + vitest 큐 10 passed |
| I-37 §6.1 에러 표 | `INVALID_TIMEZONE` 등록 + **정본을 코드로 선언** — 표가 코드를 뒤쫓는 구조 자체에서 벗어났다 |
| I-38 문서 이력 | §11.5 + Version History v2.2 — 이력이 본문을 다시 따라잡았다 |

⚠️→✅ 6건

| 항목 | 근거 |
|---|---|
| I-22 `TimeInputSheet` · I-24 동의 위치 행 · I-26 공유 뷰어 액션 · I-27 `PostVideo` · I-31 댓글 신고·삭제 | `device-qa-audit-2026-09.md:10-16`의 체크 7항목 — 실기 preview 빌드에서 확인 |
| H-44 pgTAP 파일·plan 합계 | 설계 §8.4.2가 30파일/329로 정합 **+ 전 파일 회귀가 실제로 돌았다**. v2.9.0에서 "docker 마운트로 막혀 있다"던 ⓑ가 닫혔고, **그 공백이 만든 회귀(G1)도 같은 커밋에서 닫혔다** |

**이 QA 기록의 증거 등급을 명시해 둔다**

`device-qa-audit-2026-09.md:6,18`은 **항목별 개별 기록이 아니라 사용자 총괄 확인**이다("실기기 확인 완료 보고 / 항목별 실패 보고 없음"). v2.5.0의 QA 대행(항목별 결과 표)보다 한 단계 약한 근거다. 그럼에도 ✅로 올린 이유는 둘이다 — ① **사용자 본인의 보고**이지 에이전트·계획서의 주장이 아니다(v2.8.0·v2.9.0에서 두 번 어긋난 것은 후자였다) ② 문서가 **확인하지 못한 것을 명시적으로 남겼다**(Android 실기 · `ProfileCheckFailedScreen` · sqlite 폴백). **못 한 것을 적은 기록은 한 것에 대한 신뢰를 높인다** — v2.9.0이 계획서 머리말을 근거로 쓰지 않은 이유가 정확히 그 반대였다(완료만 적고 잔여를 안 적었다).

체크리스트에 없는 항목은 올리지 않았다 — **I-25·I-28·I-29·I-30·I-32·I-34는 ⚠️ 유지**(코드만 확인). 명시적 미확인 2건(I-18 `ProfileCheckFailedScreen` · I-33 sqlite 폴백)도 유지.

**v2.2 개정이 손대지 않은 것 (디스크 확인)**

§4.1 `:473`·`:479`는 여전히 "별도 RPC 없이 PostgREST"(I-35 ❌ 유지) · §5.2.1 `:533` `hydrated && active`(I-36) · §5.6.6 `:641` "이미지(image만)"(I-36) · §3.2 `:343` "poster는 video-ingest가 생성"(I-39). **§4·§6.1·§8.4.2·§11.5를 손보면서 §4.1만 빠졌다** — 같은 주제(`create_post`)를 다루는 두 절 중 하나만 고친 것이라 모순이 남았다.

### 90% 게이트 — 0.3점 차 (89.9%)

(168 + 36×0.5) / 207 = **186 / 207 = 89.9%**. 게이트는 **186.3점**이라 **0.3점** 모자란다. ⚠️ 한 건을 ✅로 올리면(+0.5) 통과하고 ❌ 한 건이면(+1.0) 여유가 생긴다.

**가장 가까운 한 걸음 — G4(I-15 `mdat` 미검증)**: `video-ingest/index.ts:64`의 거부 조건에 `!info.hasMdat`를 더하는 **한 줄**이다. `mp4.ts:98`이 이미 계산하고 `mp4_test.ts:34`가 이미 단언하고 있어 **새 테스트도 필요 없다**. ❌→✅(+1.0) → **90.3%, 게이트 통과**.

**그다음 — G6(I-35)**: 설계 §4.1 두 줄을 `create_post` RPC로 고쳐 §4 `:457`과 일치시킨다. ❌→✅(+1.0) → **90.8%**.

그 뒤로 설계 인벤토리 잔여(G9 §8.4.1 14→15 · G11 §8.4.3 18→26 · G12 §5.7 25종+ · G13 poster 3곳 · G14 화면 명세 3곳)가 **+2.5점**이라 **문서 편집만으로 92.0%**까지 간다.

**잔여 ⚠️36의 축: ① 코드·흐름·문서 16 / ② 실기·외부 19 / ③ 법무·운영 1.** v2.9.0에서 20이던 ①이 16으로 줄었고, **🔴은 3건에서 0건이 됐다.**

### 2026-09-20 재산정 (v2.9.0 — 2026-09 외부 점검 반영, 92.8% → 86.5%)

**분모 변경(167 → 207)**: 외부 점검 대응(Batch 1~3)과 그것이 만든 마이그레이션 0037~0041·pgTAP 26~30을 **카테고리 I 40항목**으로 신설했다. 기존 167항목은 구성이 그대로라 **v2.8.1과 항목 단위 비교가 유효**하다 — 변동은 H의 3건(✅→⚠️)뿐이고 기존 분모의 점수는 155 → 153.5로 **-1.5점**에 그친다. **하락의 본체는 신설 40항목이 25.5점(63.8%)밖에 못 채운 것이다.**

**이번 재산정의 실행 근거 (전부 이 세션에서 디스크로 실측)**
- **pgTAP 30파일 · `select plan()` 합계 329** — 26(7)·27(13)·28(15)·29(7)·30(7) 신설. 30개 파일을 전수 합산해 확인했다. **단 전 파일 회귀 실행 기록은 없다**(`supabase test db` docker 마운트 제약 지속)
- **vitest 26파일** — `date`·`queue-flush`·`auth-service.profile`·`feed-paging`·`shorts-loop`·`video-trim`·`seen-store`·`relative-time` 합류
- **deno test 7건** — `supabase/functions/video-ingest/mp4_test.ts`
- **Maestro iOS 15흐름**(`scripts/e2e.sh:31-35` — `16-notification-inbox` 합류). **Batch 1~3이 추가한 UI를 단언하는 흐름은 0건**
- 계획서 머리말의 "실기기 확인(preview 빌드 f2099ff5)"은 **`docs/qa/`에 기록이 없다**(존재하는 것은 `device-qa-act5.md` 1건뿐) → **판정 근거로 쓰지 않았다**

**서버는 굳었고 클라는 안 굳었다 — 이번 산정의 형태**

카테고리 I의 ✅ 17건 중 **13건이 서버**(pgTAP 26~30 + deno 7)이고, 클라 ✅는 4건(`hasProfile` 필터·`toLocalISODate`·flush 3종·`setCareReminder` 배선)뿐이다. **⚠️ 17건 중 13건이 "코드는 있는데 테스트도 흐름도 없다"** — Batch 3가 추가한 UI 12종(#19·#21·#23·#24·#25·#26·#28·#29·#33·추가1·추가3·추가4)이 그대로 여기 있다. v2.1.0의 "서버 82% / 화면·검증 44%"라는 형태가 **작은 규모로 재현됐다.**

**🔴 신규 — 0039가 0027의 T1 위치 킬스위치를 지웠다 (회귀, 디스크 2중 확인)**

`0039_integrity_batch2.sql:84-109`가 `tg_reports_triage()`를 `create or replace`하면서 **0027이 넣은 `community_animal → suspended` 분기를 잃었다**(`0027_care_log_wiki.sql:373-377` ↔ `0039:106`은 주석 한 줄로 대체). `location_exposed`는 T1(`0003_feed_safety.sql:122`)이므로 **길동물 위치 킬스위치(PRD §17.1)가 무력화**된다 — 신고해도 `suspended`가 되지 않아 좌표·동네 라벨 마스킹도, 돌봄 로그 숨김도 일어나지 않는다. `18_care_log_wiki.test.sql:144-153`의 ㉑㉒㉓이 정확히 이 동작을 단언하므로 **지금 pgTAP 18을 돌리면 3건이 실패해야 한다**. 즉 **0039 이후 18이 한 번도 실행되지 않았다**. 전 파일 회귀 부재(H-44 ⓑ)가 실제 회귀를 통과시킨 **첫 사례**다 — 그동안 "제약"으로만 적어 온 항목이 이번에 비용을 청구했다.

**⚠️→✅ 0건 / ✅→⚠️ 3건 (전부 설계 인벤토리가 코드에 뒤처진 것)**

| 항목 | 사유 |
|---|---|
| H-43 Maestro 흐름 구성 | 설계 §8.4.1은 **14흐름(01~05·07~15)**인데 `e2e.sh:31-35` iOS 스위트는 **15흐름**(`16-notification-inbox` 합류) — §8.4.1 표에 16행이 없다 |
| H-45 vitest 파일 목록 | 설계 §8.4.3 "**18개 파일** / 113 passed" ↔ 실제 **26파일**. 8파일이 목록 밖 |
| H-36 testID 계약 표 ↔ 코드 | **파손은 여전히 0**이지만 **코드에 있는데 §5.7에 없는 id가 12종+**(`post-video`·`comments-load-older`·`comment-delete-{id}`·`comment-report-{id}`·`shared-post(-close)`·`composer-back`·`time-sheet` 5종·`profile-check-failed`·`profile-check-retry`). 계약 표가 더 이상 코드의 색인이 아니다 |

**설계 역동기화 백로그 (이번 사이클 신규)**
- §4.1 머리말 `:473`("별도 RPC 없이 PostgREST + 0015 정책으로 동작한다")·표 `:479`가 §4 `:457`(`create_post` RPC)과 **정면 모순** — 코드는 RPC다(`feed-service.ts:206`·`shorts-service.ts:106`)
- §6.1 에러 표는 10종인데 `domain/result.ts`는 **23종** — 0039가 만든 `INVALID_TIMEZONE`이 §3.4 `:381`에만 있고 §6.1엔 없다(클라는 이미 `result.ts:36,122` + 문구 `auth-service.ts:296`까지 구현)
- §5.2.1 `:533` 스위처 렌더 조건 `hydrated && active` ↔ 코드 `!hydrated || (!active && cared.length === 0)`(`GlobalPetSwitcher.tsx:63` — #29가 바꾼 자리)
- §2.2 `:87`(EF가 `post_media` 반환)·§3.2 `:343`(poster는 video-ingest가 생성)·§8.2 `:774`(poster 생성) — 셋 다 §4 `:465`·§5.6.3 `:617`이 이미 정정한 내용의 잔재
- §5.6.6 `:641` 게시물 카드 "이미지(image만)" ↔ `CommentsModal.tsx:147-155`가 영상 렌더 · §5.6.3 `:613` "`activeIndex`만 재생" ↔ 실제 `isFocused && index === activeIndex`
- §10 태소노미 미기재 — `analytics.ts`는 **55종**인데 §10은 약 31종(`queue_item_dropped`·`post_viewed`·`notifications_opened`·`short_edited` 등 누락)
- §8.4.2 19행 `14` → **16**(v2.8.0 백로그 이월, 이번에도 미처리)
- **§11.4 표·Version History에 0037~0041 행이 없다** — 본문은 인플레이스로 고쳤는데 이력을 안 남겨, 문서만 보면 이번 배치가 존재하지 않는다

### 잔여 갭 목록 (v2.9.0 — 심각도·위치·조치)

**🔴 High (3) — v2.9.1에서 3건 전부 해소 ✅**

| # | 위치 | 무엇을 바꾸나 |
|---|---|---|
| G1 ✅해소 | `0042_reports_triage_restore_animal_killswitch.sql:31-34`(v2.9.1) | **코드** — 신규 마이그레이션(0042)으로 `tg_reports_triage`에 `elsif new.target_type = 'community_animal' then update community_animals set status='suspended' where id = new.target_id and status in ('active','inactive');` 복원. 0039는 이미 적용됐을 수 있으므로 직접 수정하지 말 것. 이후 `18_care_log_wiki.test.sql` 재실행으로 ㉑㉒㉓ green 확인 |
| G2 ✅해소 | 전 파일 회귀 실행 — 30파일 329 ok(v2.9.1) | **프로세스** — G1이 통과한 이유가 이것이다. `supabase test db`의 docker 마운트를 풀거나 psql 루프로 30파일을 도는 스크립트를 CI에 넣는다. 최소 규칙: 마이그레이션이 `create or replace function`을 포함하면 **그 함수를 겨누는 테스트 파일을 필수 실행 목록에 추가** |
| G3 ✅부분해소 | 실기 QA 기록 신설 — 7항목 확인, 6항목 미기록(v2.9.1) | **검증** — 자동 검증도 QA 기록도 0. `docs/qa/device-qa-2026-09.md`에 항목별 수행 결과를 남기거나 Maestro 흐름 17(댓글 신고·삭제 · 공유 뷰어 · 돌봄 알림 시간 시트 · 동의 위치 행)을 신설한다. 계획서의 "실기기 확인"은 디스크에 근거가 없다 |

**🟡 Medium (17 — 6건 해소 · 3건 부분, 잔여 11)**

| # | 위치 | 무엇을 바꾸나 |
|---|---|---|
| G4 ✅해소 | `video-ingest/index.ts:64-66`(v2.9.2) | **코드** — `mp4.ts:98`이 계산하고 `mp4_test.ts:34`가 단언하는 `hasMdat`를 거부 조건에 합류(`!info.hasMdat` → `VIDEO_REJECTED`). 현재는 미디어 데이터 0바이트 MP4가 저장된다. 계획 §2 Batch 2의 "`mdat` 존재" 요구 미이행 |
| G5 ✅해소 | `queue-flush.ts:119-125,138`(v2.9.1) | **코드** — `flushQueue(store, queueFlushHandler, { batchSize: FLUSH_BATCH_SIZE })`에 `onDrop`이 없어 `offline-queue.ts:65-68`의 MAX_ATTEMPTS 폐기가 **무계측·무보고로 사라진다**. 사용자의 오프라인 미션 기록이 흔적 없이 버려지는 유일한 경로 |
| G6 ✅해소 | 설계 §4.1 `:473,479`(v2.9.2) | **설계** — "PostgREST" → `create_post` RPC로 고쳐 §4 `:457`과 일치시킨다 |
| G7 ✅해소 | 설계 §6.1 `:703-714`(v2.9.1) | **설계** — §6.1 표에 `INVALID_TIMEZONE` 등록(+ `result.ts` 23종과 정합) |
| G8 ✅해소 | 설계 §11.5 `:955-968` + Version History v2.2(v2.9.1) | **설계** — §11.4에 0037~0041 행, Version History에 v2.2 행 추가. **본문만 고치고 이력을 안 남기면 다음 산정이 또 이 자리에서 막힌다** |
| G9 | `pawcket.design.md:793-815` | **설계** — §8.4.1 14흐름 → **15흐름**, `16-notification-inbox` 행 추가 |
| G10 ✅해소 | 설계 §8.4.2 `:828-845`(v2.9.1) | **설계** — §8.4.2 헤더 22파일/246 → **30파일/329**, 19행 `14`→`16`, 23~30행 신설. **pgTAP 26은 설계 전체에 0회 등장한다** |
| G11 | `pawcket.design.md:837-839` | **설계** — §8.4.3 18파일 → **26파일**, 실행 수치 갱신 |
| G12 ⚠️부분 | `pawcket.design.md:690` — 11종 추가, **약 20종 잔여 + 죽은 ★`-birthdate-input`**(v2.9.2) | **설계** — §5.7 계약 표에 미기재 **25종+** 추가. 실측 목록: `post-video` · `comments-load-older` · `comment-delete-{id}` · `comment-report-{id}` · `shared-post(-close)` · `composer-back` · `profile-check-failed(-retry)` · `time-sheet(-hour-{h}/-minute-{m}/-clear/-save)` · `care-reminder` · `consent-switch-{location,location_third_party,media_ai_analysis}` · `animal-profile-name` · `animal-tab-daily` · `animal-{daily,care,info}` · `care-log-{sighted,med}` · `animal-edit-reject-{field}` · `animal-report` · `animal-composer-photo` · `pet-row-{i}-name`/`-undo-memorial` · `profile-new-pet-name-input`·`profile-add-{dog,cat}`·`profile-invite-code-input`·`profile-invite-accept`·`profile-settings-close`(§5.6.5 본문엔 있으나 표에 없다) |
| G13 ⚠️부분 | `:343` 해소 / **`:87`·`:779` 잔여**(v2.9.2) | **설계** — poster는 video-ingest가 만들지 않는다(`index.ts:83-85`). §5.6.3 `:617` 기준으로 3곳 정정 |
| G14 ⚠️부분 | `:533`·`:641` 해소 / **`:613` `activeIndex` 잔여**(v2.9.2) | **설계** — 스위처 렌더 조건 · `isFocused` 정지 규약 · 상세 카드의 영상 렌더 반영 |
| G15 | `pawcket.design.md:857-873` | **설계** — §10 태소노미를 `analytics.ts` 55종과 대조해 갱신 |
| G16 | `supabase/migrations/00000000000037_xp_ledger_pet_key.sql:47-57` | **테스트** — 소급 적립 backfill에 assert 0. pgTAP 26에 "참가 행은 있고 원장이 없던 조합 → 소급 1행" 케이스 추가(`c.join_xp <> 0` 필터와 `created_at := cp.joined_at` 역날짜 기입이 무검증) |
| G17 | `supabase/functions/video-ingest/index.ts:69` | **설계 또는 코드** — 코드는 `duration > 60.5`인데 설계 `:465`·`:85`는 `≤60s`. 관용 0.5s의 근거를 §4에 남기거나 60으로 조인다 |
| G18 | `pawcket.design.md:467` | **설계** — push-dispatch 응답은 `{data:{sent:0, would_send}}`(`push-dispatch/index.ts:30`). `data` 봉투 누락 |
| G24 | `pawcket.design.md:630` | **설계** — §5.6.5가 `profile-bell`을 "라벨 '알림 설정' → `ConsentSettingsScreen` Modal"로 기술하는데 **같은 문서 §5.6.7 `:674`가 이미 "종은 알림함을 연다"(0035)로 정정**했다. 코드는 `ProfileScreen.tsx:466-470`이 `NotificationInboxScreen`을 연다 — **문서가 자기 자신과 모순** |
| G25 | `pawcket.design.md:689,696` | **설계** — §5.7에 **코드에 없는 선택자 2종**이 남아 있다. ① `pet-row-{i}-memorial` — '추모' 버튼이 커밋 `fe11047`에서 제거됐다(`ProfileScreen.tsx:935-953`에 `-name`·`-invite`·`-undo-memorial`만 존재) ② `onboarding-birthdate-input`이 **★(흐름 단언) 표기인데** §5.6.7 `:648`이 이미 드롭다운 3종으로 교체했다고 적고 있다. **흐름 01은 실제로 `onboarding-birth-{year,month,day}`를 쓰므로(`01-onboarding-signup.yaml:148-166`) 런타임 파손은 없다** — 계약 표만 죽은 선택자를 들고 있다(H-36의 "파손 0"은 유지) |

**🔵 Low (7 — 잔여 7)**

| # | 위치 | 무엇을 바꾸나 |
|---|---|---|
| G19 | `pawcket.design.md:98`, `:506` | **설계** — "AsyncStorage(활성 펫 persist)" → expo-sqlite KV. §5.2.1 `:516`이 이미 정정했고 `package.json`에 AsyncStorage 의존성이 없다 |
| G20 | `pawcket.design.md:90` | **설계** — `https://pawcket.app` → `pawcketapp.com`(§5.6.1 `:600`과 불일치) |
| G21 | `supabase/migrations/00000000000038_complete_routine_guard.sql:67` | **설계** — `elsif`가 `per_time`이 아니라 **모든 비-daily 스킴**에 걸린다. 설계 `:268`은 2분법으로 기술 — 스킴이 늘면 함정 |
| G22 | `apps/mobile/src/features/auth/services/auth-service.ts:275` | **테스트** — `completeSignup`의 `p_birthdate` 직렬화를 겨누는 테스트가 0(유틸 자체는 `date.test.ts` 4건) |
| G23 | `supabase/migrations/00000000000041_profiles_update_policy.sql:21` | **설계** — 트리거가 `before update of birthdate`(컬럼·UPDATE 한정)라 가입 시 설정은 통과한다. §3.4 `:380` 문구가 이 범위를 드러내지 않는다 |
| G26 | `apps/mobile/src/features/care/services/care-service.ts:587` | **코드** — `clearCareReminder`가 RPC 오류를 무조건 `'NETWORK'`로 뭉갠다. 같은 파일 `:577`의 `setCareReminder`는 `codeFromRpcHint(...)`를 쓴다 — `NOT_CONTRIBUTOR` 같은 힌트가 해제 경로에서만 사라진다 |
| G27 | `apps/mobile/src/features/pets/screens/ProfileScreen.tsx:262` | **코드** — 길동물 변형 ManageSheet의 '알림 설정' 행에 `testID`가 없다(펫 변형 `:322`에는 `profile-consents`가 있다). 설계 §5.6.5 `:634`·§5.7이 이 경로를 문서화해 둔 만큼 비대칭을 맞춘다 |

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

## H. v2.1 보강 — 리디자인·길동물 1급 프로필·이름 규약·테스트 자산 (91.0% — ✅41 / ⚠️9 / 50항목)

Design v2.1이 신설한 §3.5·§4.1·§5.2.1·§5.5~§5.7·§6.4·§8.4를 코드와 1:1 대조했다. **v2.7.0에서 §5.6.7(로그인·온보딩 재디자인) 4항목(H-47~H-50)을 추가했다.** **v2.8.0(Act-7)에서 H-11·H-13·H-14가 ✅로 이동**했고, H-29·H-44·H-50은 절반이 닫히며 잔여 축이 ②로 넘어갔다. **v2.9.0에서 H-36·H-43·H-45가 ✅→⚠️로 내려갔다** — 셋 다 파손이 아니라 **설계 인벤토리가 코드에 뒤처진 것**이다. (이전 판의 머리말 수치 93.0%·✅43/⚠️7은 §0 표의 94.0%·✅44/⚠️6과 어긋나 있었고, 이번에 §0 표 기준으로 정합화했다.) **v2.10.0에서 H-44가 ✅→⚠️로 내려갔다** — §8.4.2의 합계·행 수치가 디스크와 다시 어긋났다(G31).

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
| H-36 | 계약 표 ↔ 코드 실재 | ⚠️ ▼ | **v2.10.0 — 죽은 ★ 선택자는 소멸했으나(G25 해소: `:694` ★`-birthdate-input` → `birth-{year,month,day}-sheet`, `pet-row-{i}-memorial` 삭제) `:696`의 "인벤토리 보강(코드 전수 207개 대조)" 행이 선언만큼 전수가 아니다** — `comments-load-older`·`composer-back`·`profile-new-pet-name-input`·`profile-add-{dog,cat}`·`profile-invite-code-input`·`profile-invite-accept`·`profile-settings-close` 7종 + **Batch 6 신규 `today-dropped-badge`**(§5.7·§5.6.2 둘 다 없다) + `onboarding-go-login`·`short-editor-*`·`notification-inbox*`·`birth-*-{값}` 등 십여 종 누락, `:703`은 여전히 `consent-switch-{tos,privacy,marketing}`. 파손은 0 유지. 이하 v2.9.0 근거: | **v2.9.0 — 코드에 있는데 §5.7에 없는 id 12종+**(`post-video`·`comments-load-older`·`comment-delete-{id}`·`comment-report-{id}`·`shared-post(-close)`·`composer-back`·`time-sheet(-hour-{h}/-minute-{m}/-clear/-save)`·`profile-check-failed`·`profile-check-retry`). 파손(흐름이 쓰는데 코드에 없는 id)은 여전히 0. 이하 v2.8.1 근거: | 설계 표의 **162종 전부 코드에 존재**하고, **흐름이 참조하는데 코드에 없는 id 0건**(계약 파손 0). 탭·`backTestID`·`share-${key}` 등은 객체/템플릿 형태로 해소 |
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

### H-9. 테스트 자산 §8.4 (✅2 / ⚠️2)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| H-43 | Maestro 흐름 구성·green | ⚠️ ▼ | **v2.10.0 — `:806`이 15흐름 구성을 명시 열거하기 시작했지만(iOS 01~05·07~16, Android 01~06) 같은 줄이 그것을 "16흐름 / 16/16 green"이라고 센다**(실측 `e2e.sh:31-35` iOS `FLOWS` = **15**, 자체 열거도 5+10=15, `06`은 Android 전용) — **흐름 표 `:810-825`에는 아직 `16-notification-inbox` 행이 없다**. 이하 v2.9.0 근거: | **v2.9.0 — 설계 §8.4.1은 14흐름인데 `scripts/e2e.sh:31-35` iOS 스위트는 15흐름**(`16-notification-inbox` 합류, §8.4.1 표에 행 없음). 2026-09 배치 UI를 단언하는 흐름 0건. 이하 v2.8.1 근거: | `scripts/e2e.sh:31-35` iOS **14흐름**(01~05·07~15 — Act-7이 `15-profile-edit` 신설) / `:39-40` Android 6(01~06) / `qa-switcher`는 스위트 밖 — **2026-08-24 14/14 green**(전체 실행 11 + 순서 의존 13·14·15 재실행). 순서 의존은 `.maestro/README.md:493`에 규약화 |
| H-44 | pgTAP 파일·plan 합계 | ⚠️ ▼ | **v2.10.0 — §8.4.2 `:835`가 "31파일 / 합계 344 / 344 ok"인데 31개 `plan()` 실합은 343이고 `:841` 19행은 `14`(파일은 `plan(16)`)**. 파일 수 31은 맞다(`31_content_integrity` 14 신설, 프로필 시드 30파일). **v2.9.1이 닫았다고 적은 ⓐ가 같은 자리에서 재개방됐다**(G31). 이하 v2.9.1 근거: | **v2.9.1 — 설계 §8.4.2가 30파일/329로 정합 + 전 파일 회귀가 실제로 돌았다**(329 ok / 0 not ok, 2026-09-20). ⓐ 19행·ⓑ docker 마운트 둘 다 해소. 이하 v2.9.0 근거: | **v2.9.0 재실측 — 30파일 / plan 합계 329**(26·27·28·29·30 신설). 설계 §8.4.2 헤더는 여전히 22파일 246, 19행은 14(실제 16), 26은 설계 전체에 0회 등장. **ⓑ 전 파일 회귀 부재가 이번에 실제 회귀(G1)를 통과시켰다.** 이하 v2.8.1 근거: | 실측 **22파일 plan 246**(12가 6→8)과 설계 §8.4.2 헤더(`pawcket.design.md:790`)가 일치 — **역동기화 완료**. 잔여 ⓐ `:796`의 19행이 아직 `14`(실제 16 — 헤더 합계만 맞고 항목 행이 어긋난다) ⓑ `supabase test db` 전 파일 회귀가 docker 마운트로 막혀 12·22는 psql 개별 실행(②) |
| H-45 | vitest 파일 목록 | ⚠️ ▼ | **v2.10.0 — `:857` 헤더는 26파일 / 169 passed / 8 skipped로 실측과 일치**(디스크 26파일 확인). **그러나 같은 줄의 내역이 아직 10+4+4=18을 열거한다** — `relative-time`·`seen-store`는 설계 전체에 0회, `src/services`(`queue-flush`·`session`) 계층 미구분. 이하 v2.9.0 근거: | **v2.9.0 — 설계 §8.4.3 18파일 ↔ 실제 26파일**(`date`·`queue-flush`·`auth-service.profile`·`feed-paging`·`shorts-loop`·`video-trim`·`seen-store`·`relative-time` 합류). 이하 v2.8.1 근거: | 설계가 나열한 18개 파일명 전수 일치 — **114 passed / 8 skipped**(H-11 폴백 테스트 합류) |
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

## I. 2026-09 외부 점검 — #13~#33 · 추가 4건 · 0037~0042 (86.3% — ✅29 / ⚠️11 / ❌0 / 40항목)

[감사 계획서](../01-plan/features/pawcket-audit-2026-09.plan.md)의 Batch 1~3과 그것이 만든 마이그레이션 0037~0041·pgTAP 26~30을 설계 본문(§3.2·§3.4·§4·§4.1)과 1:1 대조했다. **#18(푸시 실발송)은 계획에서 제외돼 F의 FR-14로 남는다.**

### I-1. 서버 무결성 — 0037~0042 · video-ingest (✅14 / ⚠️2 / ❌0)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| I-1 | #13 루틴 소속·active 검증 | ✅ | `0038:54-60`(소속 `FORBIDDEN` · 비활성 `INVALID_TRANSITION`) + `27_complete_routine_guard.test.sql:43-56` |
| I-2 | #13 slot_key 스킴 검증 | ✅ | `0038:63-70`(`'daily'` \| `'per_time:HH:mm' ∈ slots`, `jsonb ?`) + `27:59-76` |
| I-3 | #13 slot_date ±3일 창 | ✅ | `0038:73` `abs(p_slot_date - current_date) > 3` — **설계 §3.2 `:269`의 "±3일"과 숫자까지 일치** + `27:79-90`(−4/+4 거부, −3 허용) |
| I-4 | #13 멱등키 흡수 선행(무회귀) | ✅ | `0038:47-51` → `:53+` + `27:98-106`(루틴 비활성화 뒤 재전송도 `is_new=false`) — **오프라인 큐 계약이 깨지지 않는다** |
| I-5 | #17 유니크키 `(pet_id, source_type, source_id, reason)` | ✅ | `0037:42-44` + `26_xp_ledger_pet_key.test.sql:26-35`(옛 키 부재·새 키 존재) |
| I-6 | #17 두 펫 동일 챌린지 → 원장 2행 | ✅ | `26:43-55`(2행 · 둘째 펫 join_xp · 재참가 멱등) |
| I-7 | #17 소급 적립 backfill | ⚠️ | `0037:47-57` 구현 O, **assert 0**. `c.join_xp <> 0` 필터와 `created_at := cp.joined_at` 역날짜 기입이 무검증 |
| I-8 | #22 `profiles_timezone_check` | ✅ | `0039:40-50`(`before insert or update of timezone`, hint `INVALID_TIMEZONE`) + `28_integrity_batch2.test.sql:20-37` |
| I-9 | #22 `local_time_safe` 행 격리 | ✅ | `0039:28-34,70-71` + `28:65-71` — **깨진 행 1개가 `due_notifications` 전체를 죽이지 않는다** |
| I-10 | #32 reports 정책 + triage 강제 | ✅ | `0039:88-90`(status/resolved_at/created_at) · `:111-117`(`status='open'`) + `28:77-83`. **계획서 §2의 `'pending'`이 stale이고 설계 §3.4 `:382`의 `'open'`이 맞다** |
| I-11 | #27 `create_post` 원자성 | ✅ | `0039:122-129` — 인자명·순서·기본값·`security invoker`가 설계 §4 `:457`과 **문자 단위로 일치** + `28:88-105`(미디어 42501이면 게시물까지 롤백) |
| I-12 | #20 `set_care_reminder` | ✅ | `0040:8-20`(invoker · DELETE+INSERT 1트랜잭션 · null 해제, `category='care_task' and user_id=auth.uid()` 스코프) + pgTAP 29(7) |
| I-13 | 0041 profiles UPDATE 42P17 해소 + 생년월일 불변 | ✅ | `0041:19-27`(`profiles_birthdate_immutable`, P0001/`FORBIDDEN`) + pgTAP 30(7) |
| I-14 | #31 MP4 박스 워크 | ✅ | `mp4.ts:32-112`(64bit size · `moov` 직속 `mvhd`만 · `trak/mdia/hdlr='vide'` 필수) + `mp4_test.ts` **7건** |
| I-15 | #31 `mdat` 존재 검사 | ✅ ▲ | **v2.9.2 — `index.ts:64-66`**이 `hasMoov`·`hasVideoTrack`·`hasMdat` 셋을 거부 조건으로 쓰고 구조 로그를 남긴다(deno check·mp4_test 7 passed, preview·production 재배포). 이하 v2.9.0 근거: | `mp4.ts:98`이 `hasMdat`를 계산하고 `mp4_test.ts:34`가 단언하는데 **`index.ts:64`는 `hasMoov`·`hasVideoTrack`만 본다** — 미디어 데이터가 0바이트인 MP4가 저장된다. 계획 §2 Batch 2 요구 미이행 + 설계 무언급 |
| I-16 | #18 push-dispatch 정직화 | ⚠️ | `push-dispatch/index.ts:30`이 `{data:{sent:0, would_send}}` — 동작은 의도대로지만 설계 §4 `:467`은 `data` 봉투를 빠뜨렸다 |

### I-2. 클라이언트 — Batch 1~3 (✅9 / ⚠️9 / ❌0)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| I-17 | #14 `hasProfile` user_id 필터 | ✅ | `auth-service.ts:54-65` + `auth-service.profile.test.ts:28-34`(필터 존재) · `:36-40`(무행 false) |
| I-18 | #15 오류 → `null`(미확정) + 재시도 화면 | ⚠️ | 서비스 반환은 vitest `:42-47`로 닫혔으나 **`ProfileCheckFailedScreen`(5초 자동 재시도, `profile-check-failed`/`-retry`)은 흐름·테스트 0**. `App.tsx:106`의 `hasProfile !== true` 게이트도 미실행 |
| I-19 | #16 `toLocalISODate` | ✅ | `domain/date.ts:7-12` + `date.test.ts` 4건(`toISOString` 발산 회귀 포함). 호출부 `auth-service.ts:275`는 코드 확인만 |
| I-20 | #30 flush 배치 반복 + `later` + backoff | ✅ | `offline-queue.ts:24,58-61` · `queue-flush.ts:62,125-135,98-113` + vitest 4건(attempts 미소모 · 1.1s 타이머로 배수) |
| I-21 | #30 attempts 소진 폐기 계측 | ✅ ▲ | **v2.9.1 — `queue-flush.ts:119-125,138`**: `onDrop`이 MAX_ATTEMPTS 폐기를 `queue_item_dropped{hint:'MAX_ATTEMPTS'}` + Sentry로 올린다(vitest 큐 10 passed). 이하 v2.9.0 근거: | `queue-flush.ts:126`이 `onDrop`을 넘기지 않아 `offline-queue.ts:65-68`의 MAX_ATTEMPTS 폐기가 **무계측·무보고**. `queue_item_dropped`는 hint 있는 도메인 오류에만 발화(`:69`) |
| I-22 | #19 `TimeInputSheet` | ✅ ▲ | **v2.9.1 — 실기 확인**(`device-qa-audit-2026-09.md:13` 시·분 칩 시트 저장·해제). **Android 실기는 미확인**(`:31`)이라 E-17과 같은 축에 남는다. 이하 v2.9.0 근거: | `components/TimeInputSheet.tsx`(시·분 Chip, `time-sheet`/`-hour-{h}`/`-minute-{m}`/`-clear`/`-save`) — `src/` 전체에 `Alert.prompt` 잔존 0으로 확인. **테스트·흐름 0** |
| I-23 | #20 클라 RPC 배선 | ✅ | `care-service.ts:573,583`이 `set_care_reminder` 1회 호출 — 2요청 DELETE→INSERT 소실 위험 제거 + pgTAP 29 |
| I-24 | #21 동의 관리 위치 계열 노출 | ✅ ▲ | **v2.9.1 — 실기 확인**(`device-qa-audit-2026-09.md:15`). 이하 v2.9.0 근거: | `ConsentSettingsScreen.tsx:17-18`(`location`·`location_third_party`) — 실행 0 |
| I-25 | #23 숏폼 신고 `result.ok` | ⚠️ | `ShortsScreen.tsx:232-237` 성공·실패 분기 — 실행 0 |
| I-26 | #24 공유 뷰어 좋아요·저장·댓글·작성자 | ✅ ▲ | **v2.9.1 — 실기 확인**(`device-qa-audit-2026-09.md:14`). 설계에 파일이 0회 등장하는 것은 그대로(G12 축). 이하 v2.9.0 근거: | `SharedLinkViewer.tsx:136-190` — 실행 0이고 **설계에 파일 자체가 0회 등장** |
| I-27 | #25 `PostVideo` 카드·상세 영상 | ✅ ▲ | **v2.9.1 — 실기 확인 2면**(`device-qa-audit-2026-09.md:11-12` 상세 재생 + 카드 커버→탭 재생). **로컬 storage 제약을 실기가 우회했다** — ②에서 ①로 내려온 유일한 항목. 이하 v2.9.0 근거: | `PostVideo.tsx:1-60` + `PostCard.tsx:87-92` · `CommentsModal.tsx:147-152` — 실행 0(로컬 storage 부재), 설계 무언급 |
| I-28 | #26 프로필 그리드 keyset + 댓글 50 페이지 | ⚠️ | `ProfileScreen.tsx:110-122` · `PetPublicProfileModal.tsx:55-66` · `feed-service.ts:48`(`COMMENTS_PAGE_SIZE=50`) · `CommentsModal.tsx:161-173`(`comments-load-older`) — 실행 0 |
| I-29 | #28 초대 클레임 코드 보존 + 재시도 | ⚠️ | `PendingInviteClaimer.tsx:56`(ok·`INVITE_SELF`·`INVITE_INVALID`만 삭제) · `:62`(재예약) — 실행 0 |
| I-30 | #29 펫 없이 길동물만 돌봐도 전환기 | ⚠️ | `GlobalPetSwitcher.tsx:63` `!hydrated \|\| (!active && cared.length === 0)` — 실행 0. **설계 §5.2.1 `:533`은 아직 `hydrated && active`** |
| I-31 | #33 댓글 신고·본인 삭제 | ✅ ▲ | **v2.9.1 — 실기 확인**(`device-qa-audit-2026-09.md:10`). 이하 v2.9.0 근거: | `CommentsModal.tsx:62-87,187-208` + `feed-service.ts:367-371` — 실행 0 |
| I-32 | 추가1 숏폼 `useIsFocused` | ⚠️ | `ShortsScreen.tsx:15,114,148` — 실행 0. 설계 §5.6.3 `:613`은 "`activeIndex`만 재생"에 머물러 있다 |
| I-33 | 추가3 sqlite 폴백 Sentry + 1회 안내 | ⚠️ | `queue-singleton.ts:18-24`(폴백 + `reported`) + `TodayScreen.tsx:230-233`(1회 Alert) — **계획 §3-3이 약속한 "vitest로 폴백 분기 검증"이 미이행** |
| I-34 | 추가4 인증샷 주체 고정 | ⚠️ | `TodayScreen.tsx:261`(`petId: pet.id`) → `PostEditorScreen.tsx:40-42,99`(`initial?.petId ?? activePetId`) — 실행 0. 설계 §5.6.1 `:598`의 `ComposeInitial`에 `petId`가 없다 |

### I-3. 설계 동기화 · 회귀 (✅5 / ⚠️1 / ❌0) — v2.9.1 3건 · v2.9.2 1건 · v2.10.0 2건 해소, **I-38은 v2.10.0에서 재개방**

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| I-35 | §4.1이 `create_post`를 PostgREST로 기술 | ✅ ▲ | **v2.9.2 — `:473`이 수정·삭제(PostgREST)와 생성(`create_post` RPC, 0039)을 분리 기술하고 `:479` 행 머리가 `RPC create_post`로 바뀌었다.** §4 `:457`과 모순 소멸. 이하 v2.9.0 근거: | `:473`·`:479` ↔ §4 `:457` **자기모순**. 코드는 RPC(`feed-service.ts:206`·`shorts-service.ts:106`) |
| I-36 | 화면 명세 stale 3종 | ✅ ▲ | **v2.10.0 — 3종 전부 해소**: 설계 `:618`이 "탭 이탈 시 `useIsFocused()`가 false가 되어 정지"를 명시해 `ShortsScreen.tsx:15,114`와 일치했다(I-32의 설계 축 마감). 이하 v2.9.2 근거: | **v2.9.2 — 3종 중 2종 해소**(§5.2.1 `:533` 렌더 조건 · §5.6.6 `:641` PostVideo·댓글 페이지·신고/삭제). **잔여: §5.6.3 `:613` "`activeIndex`만 재생"**(`isFocused` 언급 0). 이하 v2.9.0 근거: | §5.2.1 `:533` 렌더 조건 · §5.6.3 `:613` `activeIndex` · §5.6.6 `:641` "이미지(image만)" — 전부 코드가 앞섰다 |
| I-37 | §6.1 에러 코드 표 | ✅ ▲ | **v2.9.1 — 설계 §6.1 `:703-714`**가 `INVALID_TIMEZONE`을 등록하고 **정본을 `result.ts`의 SERVER_CODES로 선언**했다(표가 코드를 뒤쫓는 구조에서 벗어남). 이하 v2.9.0 근거: | 표 10종 ↔ `result.ts` **23종**. 0039가 만든 `INVALID_TIMEZONE`이 §6.1에 없다(§3.4 `:381`에만) |
| I-38 | §11.4·Version History에 0037~0041 행 없음 | ⚠️ ▼ | **v2.10.0 재개방 — Version History가 v2.2(2026-09-20)에 멈춘 채 본문이 §2.2·§5.6.3·§5.7·§8.2·§8.4.1·§8.4.3을 고쳤다.** §11.5 `:974-976`의 Batch 4·6 행은 커밋 해시 대신 "(이번 커밋)"(`b16d214`·`f012b2e` 미기입)이고, v2.2 행의 "§8.4.2 30파일 329"가 본문(31파일 344)과 어긋난다 — **본문만 고치는 관행이 두 사이클 만에 돌아왔다**(G34). 이하 v2.9.1 근거: | **v2.9.1 — §11.5 `:955-968` 신설**(대응 커밋 표 + `create or replace` 재정의 규약) + Version History `:976` v2.2. 이하 v2.9.0 근거: | 본문은 인플레이스 개정됐는데 이력은 v2.1(2026-08-23)에서 정지 — **문서 이력만 보면 이번 배치가 존재하지 않는다** |
| I-39 | poster/post_media 잔재 | ✅ ▲ | **v2.10.0 — 3곳 전부 해소**: `:87-88`(EF 반환 → 클라 커버 → `create_post` 한 트랜잭션) · `:785`(poster는 클라 편집 화면이 media-ingest로). 이하 v2.9.2 근거: | **v2.9.2 — 3곳 중 1곳 해소**(§3.2 `:343`이 클라 커버로 정정). **잔여: §8.2 `:779` "poster 생성" · §2.2 `:87` "EF가 post_media 반환"**. 이하 v2.9.0 근거: | §2.2 `:87` · §3.2 `:343` · §8.2 `:774` ↔ `video-ingest/index.ts:83-85`(서버 미생성) · `shorts-service.ts:103,132-147`(클라가 채운다) |
| I-40 | **0039의 `tg_reports_triage` 회귀** | ✅ ▲ | **v2.9.1 — 0042가 복원**(`:31-34`), pgTAP 18 25/25 green(전 파일 329 ok). 로컬·preview·production 함수 md5 동일. 이하 v2.9.0 근거: | `0039:84-109`가 `0027:373-377`의 `community_animal → suspended`를 잃었다 → **T1 위치 킬스위치 무력화**. `18:144-153` ㉑㉒㉓이 실패 상태여야 한다 |

---

## J. 점검 추가분 — #1~#12 · Batch 4·5·6 구현 편차 (83.3% — ✅12 / ⚠️6 / ❌0 / 18항목)

[감사 계획서 §6](../01-plan/features/pawcket-audit-2026-09.plan.md)의 #1~#12(2026-09-20 접수)와 Batch 4(0043·pgTAP 31)·Batch 5(video-ingest·account-delete 재배포)·Batch 6(세션·큐·오늘 탭)을 코드·테스트와 1:1 대조했다. §6이 배치마다 적어 둔 **구현 편차**는 J-13~J-18로 따로 센다 — 계획과 다르게 구현한 것 자체는 결함이 아니지만, **그 편차가 문서에 남고 검증됐는지는 별도 판정 대상**이다.

### J-1. 서버 정책·RPC — 0043 (✅5)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| J-1 | #1 카운터·비음수 서버 소유 | ✅ | `0043:34-60` `tg_posts_guard_client_update`(`current_user='authenticated'`에서 `like_count`·`comment_count`·`featured` 변경 거부, P0001/`FORBIDDEN`) + `:28-31` `posts_counters_nonneg` + pgTAP `31:44-46`(직접 UPDATE 거부) `:47-51`(좋아요 INSERT는 통과하고 카운터 1) `:52-54`(본문 수정 유지) `:72-74`(제약 존재) |
| J-2 | #2 재공개·featured 차단 | ✅ | `0043:45-53`(`old.status in ('hidden_pending','removed')`이면 `deleted` 외 status 변경 거부) + `31:57-59`(featured) `:64-66`(재공개) `:67-69`(**삭제는 허용** — 계획의 예외가 단언됐다) |
| J-3 | #3 양방향 차단 | ✅ | `0043:67-75` `is_blocked_either` · `:92-98` `post_author_blocked`(정책 안 서브쿼리가 RLS를 타서 차단된 글을 못 보던 문제를 definer로 우회) · 정책 4종 `:78-114` + `31:81-83`(B 세션에서 A 글 0행) `:84-91`(B의 댓글·좋아요 42501) `:92-94`(**차단당한 사실 비노출** — B에게 blocks 0행) |
| J-4 | #4 가입 완료 강제 | ✅ | `0043:119-124` `has_profile` · `:126-137` `tg_require_profile`(P0001/`CONSENT_REQUIRED`, service_role·비세션 통과) · `:142-148` 14테이블 루프 + `31:25-27`(프로필 없는 세션의 `create_pet` 거부). 클라는 이미 `result.ts:11,78,107`에 코드 보유. 커버리지 잔여는 J-14 |
| J-5 | #5 suspended 원좌표 차단 | ✅ | `0043:169-176`(`suspended` → `ANIMAL_SUSPENDED`, 그 밖의 종결 → `ANIMAL_NOT_ACTIVE`) + `31:106`(active 본인 기록은 통과) `:109-114`(T1 `location_exposed` 신고로 정지시킨 뒤 **본인 기록이라도 거부**) — 0042가 복원한 킬스위치를 테스트가 실제로 경유한다 |

### J-2. Edge Functions — Batch 5 (✅2 / ⚠️1)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| J-6 | #6 위치 메타 탐지 확장 | ✅ | `mp4.ts:119-127` TEXT_PATTERNS(quicktime 키·`GPSLatitude`/`GPSLongitude`/`GPSCoordinates`·`exif:GPS`·`Iptc4xmpExt:Location*`) · `:128` `©xyz` · `:141-162` `findLocationBox`(moov/udta + trak/udta의 `loci`·`©xyz`·`xyz `) · `:168-175` 진입점 · `index.ts:54-61` 배선 + `mp4_test.ts:81-107` 5건. 보수적 거부(오탐도 거부) 원칙 유지 |
| J-7 | #7 미디어 전량 삭제·오류 중단 | ✅ | `media.ts:18-28` `listAllEntries`(페이지가 꽉 차면 다음 페이지, 오류는 throw) + `index.ts:80-93`(`chunk(paths,100)` 순회, 실패 시 **auth 삭제 전에 500으로 중단**하고 부분 삭제를 로그로 남긴다) + `media_test.ts:8,20,30` |
| J-8 | #8 keep_posts 미디어 보존 | ⚠️ | `index.ts:56-77`이 `post_media.storage_path`·`poster_path`(보존 게시물)와 `pets.avatar_path`(`like '{uid}/%'` — 단독 펫 삭제 후 살아남은 공동 펫)를 keep 집합으로 만들고 `media.ts:31-33`이 제외한다. **단위 테스트는 `selectDeletable`만**(`media_test.ts:40`) — **keep 집합 도출부가 무검증**이고 storage 통합 실행은 0(§6 편차 기록: "EF 통합 테스트는 CI 잡 범위"). G35 |

### J-3. 클라이언트 세션·큐 — Batch 6 (✅1 / ⚠️3)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| J-9 | #9 계정 전환 캐시 초기화 | ⚠️ | `App.tsx:46`(`lastUserIdRef`) `:47-53`(id가 바뀌면 `queryClient.clear()` + `cancelScheduledFlush()`) `:60,65`(복원 세션·`onAuthStateChange` 양쪽, 로그아웃 null 포함) — 코드는 설계대로다. **테스트 0**: 계획 §6 #9가 약속한 "vitest: A→B 전환 시 B 조회 실행"이 미이행이고 `App.tsx`·`currentSessionUserId()` 테스트가 없다(G30). 게다가 **`droppedItems`는 전환에도 살아남아 A의 배너가 B에 뜬다**(G28) |
| J-10 | #10 큐 소유자 | ✅ | `offline-queue.ts:10-11`(`userId?`) `:17`(`peekBatch(limit, ownerId)`) `:87-92`(소유자 또는 레거시 null만) · `sqlite-queue-store.ts:16-20`(`user_id` 열) `:36-42`(SQL 필터) · `queue-flush.ts:173-177`(세션 소유자가 없으면 전송 자체를 하지 않는다) · enqueue `routine-service.ts:105` · `care-service.ts:162` + **`offline-queue.test.ts:91`**(`peekBatch(10,'A')` → o1·o3, flush 후 타 계정 1건 잔존) · `queue-flush.test.ts:37`. 운영 경로(sqlite)의 무테스트는 G29 |
| J-11 | #11 재시도 소모·고지 | ⚠️ | **분류는 닫혔다** — `queue-flush.ts:75-80`(hint 없으면 `/^(PGRST\|22\|23\|42)/`만 `retry`, 나머지는 `later`) `:63`(TIMED_OUT → `later`) + `queue-flush.test.ts:47`(attempts 미소모) `:57`(`PGRST202`는 소모). **고지 경로는 열려 있다** — `:155`의 `max_attempts` 기록에 단언이 없고(테스트가 겨누는 폐기 사유는 `needs_confirm` 하나) 배너는 흐름 0. 정규식 느슨함은 G36 |
| J-12 | #12 `log_care logged:false` | ⚠️ | `queue-flush.ts:69-72`가 `logged === false`를 `needs_confirm`으로 기록하고 `drop`한다 + `queue-flush.test.ts:67`이 단언 — **`done`으로 삼켜 기록이 사라지던 경로는 닫혔다**. 다만 계획 §6 #12의 "큐에 남기고 확인 시트로 `p_force` 재전송"은 **미구현**(§6에 편차로 기록)이고 현재 동작은 **폐기 + 사용자 재입력 요청**이다 — 90분 중복 확인이 필요한 기록은 여전히 사라진다 |

### J-4. §6 구현 편차의 기록·검증 (✅4 / ⚠️2)

| # | 항목 | 판정 | 근거 |
|---|---|:--:|---|
| J-13 | Batch 4 — 가드 판정을 `pawcket.internal` 플래그에서 `current_user`로 | ✅ | `0043:6-9,37-40`이 사유를 남기고(definer 함수는 `current_user`가 다르고 `auth.uid()`는 definer 안에서도 같아 기준으로 쓸 수 없다) **설계 §3.4 `:381`이 같은 말을 한다**. `31:47-51`이 **definer 카운터 트리거가 통과하는 것을 런타임으로 증명** — 판정 기준이 주장에서 단언으로 올라갔다 |
| J-14 | Batch 4 — #4를 RPC 재정의 대신 14테이블 트리거로 | ⚠️ | 편차는 계획 `:129`·설계 `:383`에 남았고 사유(0042의 본문 드리프트 교훈)도 적혀 있다. 잔여 셋: ① 계획이 병기하라던 **INSERT 정책의 `exists(profiles)`가 미구현**이라 방어가 트리거 단일이다 ② pgTAP 31은 **14테이블 중 `pets` 하나**(`create_pet` 경로)만 단언한다(G37) ③ 클라의 `CONSENT_REQUIRED` → 온보딩 라우팅도 무검증(App 게이트가 앞서 막으므로 정상 경로 영향은 없다) |
| J-15 | Batch 4 — 정책 재정의를 **마지막 본문(0015)** 기준으로 | ✅ | `0043:78-89` ↔ `0015:36-44,59-67` · `0043:101-114` ↔ `0015:69-75,99-102` — 바뀐 것은 NOT EXISTS → `is_blocked_either`/`post_author_blocked` 치환뿐이고 나머지 조건은 동일하다. **v2.9.0 🔴#16(0039가 0027 본문을 잃은 회귀)의 재발 0** — §11.5의 재정의 규약이 지켜진 첫 사례다 |
| J-16 | Batch 5 — `loci`를 부분열이 아니라 udta 박스 워크로만 | ✅ | `mp4.ts:141-162`(박스 타입 비교) + `mp4_test.ts:91`(moov/udta `loci` 거부) `:97`(**mdat 안의 'velocity' 문자열은 통과** — 오탐 방지가 단언됐다). 전역 부분열 검색(`:169-173`)으로 보수적 거부는 유지 |
| J-17 | Batch 5 — 삭제 순서 pets → 보존 경로 → 미디어 → 게시물 → auth | ✅ | `index.ts:2-3` 헤더가 순서를 명시하고 본문 `:52-108`이 그대로 따른다(`:90-93`이 미디어 실패 시 **auth 삭제 전에** 중단). 설계 §4 `:472`·§11.5 `:976`에 행이 있다. 잔여는 §6.3 미반영(G38) |
| J-18 | Batch 6 — #12·#11을 오늘 탭 공용 배너로 치환 | ⚠️ | `TodayScreen.tsx:182-190`(`['queue-dropped']` 15초 폴링 + 탭하여 닫기) `:367-374`(`today-dropped-badge`, `needs_confirm`이면 "최근 같은 기록이 있어 저장되지 않았어요" 분기, 그 외엔 "전송하지 못한 기록 N건") — 편차는 계획 `:147`에 기록됐다. 잔여 셋: ① **흐름·테스트 0**(`.maestro/`에 0회, TodayScreen 테스트 없음) ② `today-dropped-badge`가 **§5.7·§5.6.2 어디에도 없다**(§11.5 `:975`는 §5.6.2를 가리킨다) ③ `droppedItems`가 계정 전환에 살아남는다(G28) |

## 🔴 출시 차단 갭 (Plan §4.1 DoD 기준 — 잔여 4건, 전부 코드 밖)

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
| 16 | ~~0039가 0027의 T1 위치 킬스위치를 삭제~~ → **해소(v2.9.1)**: `0042`가 복원하고 pgTAP 18 ㉑~㉓ 재green, 전 파일 329 ok. 3환경 함수 md5 동일. 설계 §11.5에 **"재정의는 마지막 마이그레이션 본문에서 시작한다"** 규약으로 남았다 | ✅ |

**Act-7은 🔴을 한 건도 움직이지 않았다** — 잔여 4건(#8 푸시 · #11 실계정 로그인·Apple revoke · #12 법무·운영 · #15 EAS 쿼터)은 전부 코드 밖이다. **#15의 리셋 예정일(2026-09-01)이 일주일 앞**이고, ②의 20건이 전부 그 뒤에 줄 서 있다.

**v2.10.0도 🔴을 움직이지 않았다** — Batch 4·5·6은 전부 서버·EF·클라 코드이고, 잔여 4건(#8 푸시 · #11 실계정 로그인·Apple revoke · #12 법무·운영 · #15 EAS 쿼터)은 코드 밖이다. 새 preview 빌드(EAS `9537cf44`)가 진행 중이지만 **완료 전이라 #15을 해소로 세지 않았고, ②의 19건도 그대로 그 뒤에 서 있다**.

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

## 90% 게이트 — 이전 기록 (v2.9.0 — 86.5%)

현재 **86.5%(179/207)**. 게이트 90%(186.3점)에 **-7.3점** 모자라고 v2.8.1(92.8%) 대비 **-6.3%p**다. 다만 **기존 167항목의 점수는 155 → 153.5로 -1.5점**뿐이다 — 하락의 본체는 신설 40항목이 25.5점(63.8%)에 그친 것이다.

**이 숫자가 말하는 것.** 2026-09 배치는 서버를 pgTAP 5파일·51 assertion으로 굳혔지만(I-1의 ✅13/16), 클라 18항목 중 실행 근거를 가진 것은 **4개**다. 계획서가 "Batch 1·2·3 완료 + 실기기 확인"이라고 적은 것과 디스크가 보여주는 것의 차이가 정확히 이 간극이고, **"기록이 있다는 것도 근거가 아니다"(v2.8.0의 교훈)의 세 번째 변형**이다. 게다가 이번엔 검증 공백이 실제 비용을 청구했다 — **0039의 회귀(G1)는 pgTAP 18이 돌기만 했으면 즉시 잡혔다.**

**90% 복귀 경로 (산술).** 186.3점까지 **+7.3점**이 필요하다.
- ① G3(클라 12종)을 Maestro 흐름 또는 QA 기록으로 닫으면 **+6.0점**
- ② G1 회귀 수정 + pgTAP 18 재실행 **+1.0점**
- ③ G4·G5 코드 2건 **+2.0점**
- ④ 설계 동기화 6건(G6~G15 · I-35~I-39 · H-36/43/44/45)은 **+3.0점**이고 **문서 편집만으로 닫힌다**

①②③만으로 **92.9%**, ④까지면 **94.4%**다.

**잔여 ⚠️42의 축 분류: ① 코드·흐름·문서 20 / ② 실기·외부 21 / ③ 법무·운영 1.** v2.8.1이 "① 코드 축이 사실상 비었다(잔여 2건)"고 쓴 상태는 **역전됐다** — 새 배치가 검증을 동반하지 않고 합류하면서 ①이 20건으로 다시 찼다. **역설적으로 이것은 좋은 소식이다**: 지난 사이클의 상한은 EAS 쿼터 뒤에 줄 서 있었지만, 이번 사이클의 상한은 **시뮬레이터와 텍스트 에디터 안에 있다.**

**다음 행동**: G1(회귀 복원) → G2(전 파일 회귀 복구) → G3(흐름 17 신설) → G4·G5 → 설계 동기화 일괄. 설계 동기화는 **G8(이력 남기기)을 먼저** 하는 것이 순서다 — 본문만 고쳐 온 관행이 이번 산정에서 §11.4·Version History를 무용지물로 만들었다.

---

## 90% 게이트 — 이전 기록 (v2.8.1 시점 — 92.8%)

현재 **92.8%(155/167, v2.8.1)**. 게이트 90%(150.3점)를 **+4.7점** 넘겼고 v2.7.0 대비 **+2.4%p**다(v2.8.0 시점 92.5%).

**v2.7.0의 예측은 절반만 맞았다.** "①을 전부 닫아도 산술 상한 95.4%(159/167)"라고 적었지만, ① 10건 중 8건을 닫고도 92.5%다. 이유는 산술이 아니라 **갭과 항목의 대응 관계**에 있다 — ①의 3건(H-29 ShareSheet · H-44 전 파일 회귀 · H-50 ④ 소셜)은 같은 항목 안에 ② 절반을 함께 지고 있어서 **갭은 닫혔지만 항목은 ⚠️로 남는다**. 갭 8건이 닫히고 항목은 7건만 뒤집힌 것도 같은 이유다.

**잔여 ⚠️23의 축 분류: ① 코드 2건 / ② 실기·외부 20건 / ③ 법무·운영 1건.** ①이 사실상 비었다 — 남은 2건(H-49 단언 2줄 · H-37 커버리지 15종)을 전부 닫아도 **코드 상한은 93.1%(155.5/167)**이고, 그 위로는 EAS 쿼터가 풀려 실기 QA가 돌기 전까지 오르지 않는다.

**다음 행동**: ① 2건은 흐름 편집 수준이라 다음 커밋에 붙이고, **0033을 production에 적용해 3환경 정합을 회복**한 뒤, 2026-09-01 EAS 쿼터 리셋에 맞춰 ②의 20건을 TestFlight 실기 QA 사이클로 묶는 것이 순서다.

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 2.10.0 | 2026-09-27 | **Batch 4·5·6(`b16d214`·`7e642ca`·`f012b2e`) + 설계 v2.2 잔재 정정(`0ab2a6d`) 반영 — 90.8% → 90.2%** (분모 207 → 225). **카테고리 J 18항목 신설**(#1~#12 + §6 구현 편차 6): ✅12/⚠️6 = 83.3%. 실측 — pgTAP **31파일**(31 신설 14, 프로필 시드 30파일), `plan()` 실합 **343**(전달값 344와 1 차이) · deno **17**(`mp4_test` 12 + `media_test` 5) · vitest **26파일 169 passed/8 skipped**(큐 15) · Maestro iOS 01·02·05·07·09 green(전부 기존 흐름 회귀, Batch 4~6 UI 단언 0). **기존 207은 188점 불변** — ⚠️→✅ 2(I-36 §5.6.3 `useIsFocused` · I-39 poster 3곳 완결)와 ✅→⚠️ 2(H-44 §8.4.2 "344" ↔ 실합 343·19행 14 · I-38 Version History가 v2.2에 정지 + §11.5 커밋 해시 미기입)가 상쇄됐다. 전달 5건 중 **3건이 또 부분 반영**(H-36 §5.7 7종+`today-dropped-badge` 누락 · H-43 iOS "16흐름 16/16" ↔ 실제 15 + 16행 부재 · H-45 내역은 여전히 18 열거). **새 결함 유형 — 문서가 스스로 선언한 완결성**("전수 207개 대조"·"31파일 344"·"16/16"). 서버·EF는 J ✅ 12건 중 10건, 클라 ✅는 J-10 하나. 신규 갭 12건(🟡9/🔵3) 중 코드 결함 1건 — `droppedItems`가 계정 전환에 잔존해 A의 폐기 배너가 B에 보인다(G28). **게이트 +0.5점으로 통과**, ❌은 FR-14 하나 | gap-detector + 메인 세션 디스크 재확인 |
| 2.9.2 | 2026-09-20 | **커밋 `1a82bf4` 반영 — 89.9% → 90.8%, 90% 게이트 통과** (분모 불변 207). ❌→✅ 2건: I-15(`video-ingest/index.ts:64-66`이 `hasMdat`를 거부 조건에 합류) · I-35(설계 §4.1 `:473,479`가 생성=`create_post` RPC로 갈려 §4와의 자기모순 소멸). **전달된 5건 중 3건은 부분 반영이라 ⚠️ 유지** — H-36(§5.7에 11종 추가, 약 20종 + 죽은 ★`-birthdate-input` 잔여) · I-36(§5.6.3 `:613` `activeIndex` 잔여) · I-39(§8.2 `:779` poster·§2.2 `:87` 잔여). 전달 요약은 §5.7 행에 5종이 더 들어갔다고 했으나 디스크 목록은 11종이었다 — **요약을 그대로 받았으면 92.0%로 적었을 자리**. ❌은 FR-14(푸시) 하나만 남았고 카테고리 I의 ❌는 0 | gap-detector + 메인 세션 디스크 재확인 |
| 2.9.1 | 2026-09-20 | **커밋 `397d2dc` 반영 — 86.5% → 89.9%** (분모 불변 207). 판정 이동 10건: ❌→✅ 4(I-40 0042가 T1 킬스위치 복원 + pgTAP 18 재green · I-21 `onDrop` 폐기 계측 · I-37 §6.1 정본화 · I-38 §11.5 + Version History v2.2), ⚠️→✅ 6(실기 QA 기록으로 I-22·24·26·27·31 + **H-44 전 파일 회귀 329 ok / 0 not ok**). **🔴 3건 전부 해소** — v2.9.0이 지적한 "전 파일 회귀 부재가 회귀를 통과시켰다"는 구조가 회귀 복원·전수 실행·재정의 규약(§11.5) 셋으로 닫혔다. 실기 QA는 **사용자 총괄 확인**(항목별 기록 아님)이라 체크리스트 7항목만 반영하고 미확인 3건은 ⚠️ 유지. **게이트까지 0.3점**(186/186.3) — G4 `mdat` 한 줄이면 90.3% | gap-detector + 메인 세션 디스크 재확인 |
| 2.9.0 | 2026-09-20 | **2026-09 외부 점검 반영 — 92.8% → 86.5%** (분모 167 → 207). 카테고리 I 40항목 신설(#13~#33·추가 4·0037~0041): ✅17/⚠️17/❌6. 서버는 pgTAP 26(7)·27(13)·28(15)·29(7)·30(7)로 굳었고(✅13/16), 클라 18항목 중 실행 근거는 4건뿐 — Batch 3 UI 12종이 테스트·흐름 0. **실측: pgTAP 30파일 plan 329 · vitest 26파일 · deno 7 · Maestro iOS 15흐름**. **🔴#16 신규 — 0039가 0027의 T1 위치 킬스위치(`community_animal → suspended`)를 삭제**, `18:144-153` ㉑㉒㉓이 실패 상태여야 하며 이는 0039 이후 pgTAP 18 미실행의 증거다(전 파일 회귀 부재가 청구한 첫 비용). H-36·H-43·H-45 ✅→⚠️(설계 인벤토리 stale: §5.7 미기재 12종+ · §8.4.1 14→15흐름 · §8.4.3 18→26파일). 설계 역동기화 9건(§4.1 create_post 자기모순 · §6.1 에러 10종↔코드 23종 · §5.2.1 렌더 조건 · poster 잔재 3곳 · §10 태소노미 · §11.4·Version History에 0037~0041 행 부재). 갭 27건(🔴3/🟡17/🔵7), 잔여 ⚠️42의 축은 ①20/②21/③1 — **① 축이 2건에서 20건으로 재충전** | gap-detector + 메인 세션 디스크 재확인 |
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
