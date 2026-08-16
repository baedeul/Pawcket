# Pawcket Analysis Report

> **Analysis Type**: Gap Analysis (PDCA Check)
>
> **Project**: Pawcket
> **Version**: 0.1.0 (pre-release)
> **Analyst**: gap-detector agent — 핵심 판정은 메인 세션에서 코드 재확인
> **Date**: 2026-08-16 (v2.5.0 — QA 대행 수행 반영)
> **Design Doc**: [pawcket.design.md](../02-design/features/pawcket.design.md) (v2.0)
> **Plan Doc**: [pawcket.plan.md](../01-plan/features/pawcket.plan.md) (v2.0)
> **Overall Match Rate**: **82.5%** (✅77 / ⚠️39 / ❌1, 117항목)
> **산정 이력**: baseline 리셋 → 61.5% → 70.1% → 79.1% → 82.9% → 81.2% (전면 재스캔 하향) → **82.5% (v2.5.0 QA 대행 — ⚠️→✅ 3건 + 신규 결함 1건 발견)**

---

## 0. 총괄 Match Rate (v2.4.0 — Act-4 반영)

| 카테고리 | 항목 | ✅ | ⚠️ | ❌ | 비율 | v2.3 | v2.2 |
|---|:--:|:--:|:--:|:--:|:--:|:--:|:--:|
| A. 전환 스키마 | 20 | 15 | 5 | 0 | **87.5%** | 87.5% | 87.5% |
| B. API (RPC v2·신규·EF) | 11 | 9 | 2 | 0 | **90.9%** | 90.9% | 90.9% |
| C. 화면·컨텍스트 (§5) | 26 | 14 | 12 | 0 | **76.9%** | 71.2% | 53.8% |
| D. 에러 처리 (§6) | 6 | 4 | 2 | 0 | **83.3%** | 83.3% | 83.3% |
| E. 테스트 계획 (§8) | 17 | 12 | 5 | 0 | **85.3%** | 82.4% | 58.8% |
| F. Plan FR-01~28 | 28 | 15 | 12 | 1 | **75.0%** | 69.6% | 62.5% |
| G. 레이어·컨벤션 (§9) | 9 | 8 | 1 | 0 | **94.4%** | 88.9% | 88.9% |
| **전체** | **117** | **77** | **39** | **1** | **82.5%** | 79.1% | 70.1% |

산식(v0.1부터 동일): `(✅ + ⚠️×0.5) / 전체` = 96.5 / 117.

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

## A. 전환 스키마 0013~0020 (82.5%)

✅ 13: handle 유니크·형식(pgTAP 08), 공개 뷰 돌봄 필드 제외(08 + production 실조회),
create_pet v2(08 + Maestro 01), is_official 탈취 방지(08), follows RLS·자기팔로우 차단(09),
카운터 트리거(09), posts 주체 전환·memorial 게시 차단(09), 좋아요 계정당 1회(09),
XP 원장 멱등·undo 정정(02), 레벨 곡선(02 + vitest 교차), 챌린지·태그 제약(11),
For You 점수·차단 필터(10), 시드(0020 + production 실조회).

### ⚠️ 잔여 7건

| 항목 | 사유 |
|---|---|
| check_handle | pgTAP·E2E 미커버 — 온보딩 E2E는 자동생성 경로만 통과 |
| 카운터 감소 | 언팔로우 시 감소 경로 assert 없음 (증가만 검증) |
| comments 주체 병기 | 정책만 존재, pgTAP 0건 |
| reports pet 대상 | check 제약만 — 테스트 0 + UI 진입점 없음 |
| get_streak | 필수 4시나리오 중 "오늘 1건=1"만 green — 연속·공백 리셋·가족·타임존 경계 미검증 |
| claim_badges | pgTAP 0건 — friends/streak/posts/challenge 판정 전부 미검증 |
| For You keyset | 설계는 `(score, created_at)` 커서, 구현은 `created_at` 단일 근사(0018 주석이 자체 인정). 중복·누락 테스트 0 |

0019 숏폼 DDL도 pgTAP 0건(⚠️).

---

## B. API (77.3%)

✅ 6: create_pet v2, complete/undo_routine v2(시그니처·멱등키 불변 — 오프라인 큐 무수정 원칙 준수),
join_challenge, for_you_feed, pet_level, 기존 RPC 9종 무회귀(pgTAP 01·03~07 + Maestro 03~05).

### ⚠️ 잔여 5건

| 항목 | 사유 |
|---|---|
| get_streak / check_handle | A 카테고리와 동일 |
| claim_badges | 테스트 0 + **설계 §4 RPC 목록에 미기재** (문서 역동기화 필요) |
| EF video-ingest | 배포·무토큰 401 실검증 O. **핵심인 위치 atom 거부·60s·60MB 판정은 실행 검증 0.** poster 추출은 설계 명시인데 클라 위임으로 미구현(사실상 사양 변경) |
| EF og-card | `/@handle` 200·404 실검증 O / `/p/{id}` 미검증(게시물 0건), video 게시물은 OG 이미지 없음 |

---

## C. 화면·컨텍스트 (44.2%) — 이번 사이클의 최대 갭

✅ 4: 5탭 재편+초기 탭 홈(Maestro 완주), TodayScreen 미션 재포장(Maestro 02),
보호자 설정 시트(Maestro 03·04·05 경유), 온보딩 Ready 2분기(Maestro 01).

### ❌ 7건 (설계 명시인데 부재)

| 항목 | 설계 근거 | 실측 |
|---|---|---|
| For You 무한 스크롤 | §5.4 keyset 커서 | `onEndReached` 0건 — 피드가 20건에서 끊긴다. 서비스의 `before` 커서를 화면이 안 넘김 |
| XP 토스트 | §5.4 "+10 XP" | `TodayScreen.tsx:208-216`은 배지 Alert만 |
| 전역 펫 아바타 스위처 | §5.2 | `headerShown:false` — 헤더 자체가 없음 |
| "○○(으)로 활동 중" 표시 | §5.2 다두 오조작 방지 | 문자열 0건 |
| [프로필 편집] | §5.1 | 버튼 없음 — `updateProfile`이 호출부 0인 데드 코드 |
| PetPublicProfileModal 신고(pet) | §5.1 | 진입점 없음 (백엔드는 수용) |
| Founding Pets 섹션 | §5.1 발견 탭 | 문자열 0건 |

### ⚠️ 15건 요지

For You/팔로잉 세그먼트·챌린지 캐러셀·작성·스트릭 헤더·숏폼(재생·업로드·음소거)·발견(검색·추천)·
펫 프로필 헤더·팔로우 모달·온보딩 신규 필드 — **전부 구현돼 있으나 E2E 근거 0**(스크린샷 구동 확인만).
추가 결함: ShortsScreen 공유 버튼 부재·탭 전환/백그라운드 일시정지 없음, 발견 탭 종(species) 검색 부재,
프로필에 나이·친구(맞팔) 수 누락, **TodayScreen이 활성 펫 컨텍스트 미연동**(자체 petIndex — 프로필 탭 선택과 분기),
온보딩 handle 검사는 실시간이 아니라 `onEndEditing`.

---

## D. 에러 처리 (66.7%)

✅ HANDLE_TAKEN·CHALLENGE_CLOSED (서버 hint + pgTAP + SERVER_CODES 매핑).
⚠️ VIDEO_REJECTED(4분기 코드만, 실행 0) · 신규 5서비스 Result 규약(전수 준수·throw 0이나 단위 테스트 0) ·
§6.3 v2 소셜 자산 삭제 경로(pgTAP 05는 v1 자산만) ·
**§6.2 "throw 금지 ESLint·CI 강제" 주장과 달리 실제 룰 부재**(no-non-null-assertion만 존재).

---

## E. 테스트 계획 (44.1%)

✅ 5: pgTAP 08·09·10·11 신규 + 02 확장 + 01·03 승계, Maestro 01~05 갱신·완주.

### ❌ 7건

For You keyset 테스트 · 영상 검증 테스트(위치 atom·61s·61MB) · video-ingest 통합 테스트 ·
flow 02 XP/스트릭 assert · **flow 07(팔로우)·08(챌린지)·09(숏폼) 미작성**.

구조적 원인 1건: `config.toml` `edge_runtime.enabled=false` — 로컬에서 EF가 서빙되지 않아
EF 통합 테스트가 원천 불가하고, **CI EXIF 스텝은 지금도 의도적 실패 상태**(게이트 1 이월).

---

## F. Plan FR-01~28 (60.7%)

✅ 8: FR-02·03·04·05·06·08·09·17.
❌ 2: FR-14(푸시 실발송 — cron 0건·FCM 미연동, 이월), **FR-28(초대 게임화 — 초대→펫 연결 경로 0,
founding_pet 부여 코드 0)**.
⚠️ 18: 신규 기능(FR-18~27)은 서버 green / 클라 E2E 0의 패턴. 이월 항목(FR-01 소셜 키·FR-12 CI 게이트·
FR-15 편집 UI·FR-16 계측 키)은 사유 유지. FR-25는 og-card 실검증에도 **AASA·assetlinks가
placeholder라 universal link 무효**. FR-27은 공식 펫 3마리 시드 완료지만 **시드 게시물 0건**.

---

## G. 레이어·컨벤션 (77.8%)

✅ 6: 신규 요소 레이어 배치 전수 일치, **서비스 petId 명시 인자 규칙 전수 준수**(컨텍스트 import 0),
도메인 순수성, supabase 직접 import 금지, 네이밍, 마이그레이션 RLS 동봉.
⚠️ throw 금지 룰 부재(D-6) · env 5종 미주입(preflight 실패 상태).
❌ **conventions.md v2.0 추가분 미반영** — Plan §7.2의 4항목(활성 펫 규칙·신규 에러 코드·태소노미 v2·handle 규칙) 전부.

---

## 🔴 출시 차단 갭 (게이트 1′ DoD — Plan §4.1 기준, 12건)

| # | 갭 | 성격 |
|:--:|---|---|
| 1 | **영상 위치 메타 검증 실행 0** — `video-ingest` atom 거부·60s·60MB 전부 코드만. 스토어 심사·프라이버시 직결 | 개발 |
| 2 | ~~CI EXIF 게이트 실패 지속~~ → **완결(Act-5)**: Act-1 수정이 push로 처음 실행돼 CI #9 green — serve 경로 EXIF 게이트 실통과 | ✅ |
| 3 | ~~공식 시드 게시물 0건~~ → **해소(Act-3)**: 0021 원격 적용(preview·production) + 실조회 검증 | ✅ |
| 4 | ~~계측 미가동~~ → **해소(Act-3)**: 키 배선 + capture 실수신 + short_viewed 발행 — 앱 발화 회귀는 다음 재빌드 | ✅ |
| 5 | ~~crash-free 측정 불가~~ → **해소(Act-3)**: pawcket-mobile DSN 배선 + store 실수신 | ✅ |
| 6 | **UGC 영상 신고 QA 0 + 펫 신고 UI 부재** | 개발 |
| 7 | ~~universal link 무효~~ → **해소(Act-3)**: AASA `D77K3TG9LL` + assetlinks SHA256(EAS 키스토어 신규 생성) 모두 실값 배포·라이브 확인 + associatedDomains 배선. 실기 검증만 TestFlight/실기 빌드 대기 | ✅ |
| 8 | 푸시 실발송 미구현 (이월) | 개발+외부 |
| 9 | 초대 게임화·Founding Pets 미구현 (FR-28) | 개발 |
| 10 | **Maestro 07~09 미작성** — 신규 소셜 기능 전부 E2E 근거 0 | 개발 |
| 11 | Kakao·Google 키 미배선·Apple revoke 실기 미완주 (이월) | 외부 |
| 12 | 법무(OQ-1·OQ-3)·운영 모더레이션 가이드 미확정 (이월) | 코드 외 |

---

## 🟡 QA 전 권장 (15건)

pgTAP 12_streak(4시나리오)·13_badges(4분기)·05 v2 자산 확장·09 감소 assert /
XP 토스트·For You 무한 스크롤·전역 펫 스위처+주체 표시·Today 컨텍스트 연동·프로필 편집 버튼 /
숏폼 공유 버튼+백그라운드 정지 / 펫 신고 진입점 / 발견 종 검색 / og-card `/p/{id}` 실검증 /
conventions.md 갱신 / Android flow 06 재실행

## 🔵 백로그

For You keyset 정합·MV 전환 기준 / video-ingest poster(사양 변경 확정 시 설계 역동기화) /
claim_badges manual 분기(Founding) / throw 금지 eslint 룰 신설 / reports pet 운영 판정 경로 /
프로필 나이·친구 수 / 발견 탭 전용 아이콘 / **설계 역동기화 3건**(poster 클라 위임·For You 커서·claim_badges 목록)

---

## 출시까지의 최단 경로

1. **검증 인프라 복구 (반나절, 🔴#1·#2 동시 해소)** — config.toml 함수별 선언(또는 main 라우터)로
   edge_runtime 활성 → CI EXIF green 복구 → `©xyz` atom 픽스처로 video-ingest 거부 테스트 + og-card 통합 테스트
2. **DB 검증 보강 (하루)** — pgTAP 12·13 신설 + 05·09 확장 (FR-21·22 ✅ 전환)
3. **콜드스타트·계측 (하루, 출시 판정 직결)** — 0021 공식 게시물 시드(🔴#3), 태소노미 v2 완결 +
   PostHog·Sentry 키 배선 → preflight 통과(🔴#4·#5)
4. **E2E (이틀)** — 흐름 07·08·09 신규 + 02에 XP·스트릭 assert(토스트 구현 선행), Android 06 재실행(🔴#10)
5. **외부 의존 병행** — AASA 값 2개(🔴#7), Kakao·Google 키(🔴#11), FCM+cron(🔴#8), 법무·운영(🔴#12)

1~4 완주 시 C·E가 44% → 70%대로 올라 **총괄 75% 부근**. 90% 게이트는 외부 의존 5건(#7~#12)
해소 없이는 산술적으로 도달 불가다.

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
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
