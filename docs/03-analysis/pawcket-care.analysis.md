# pawcket-care Analysis Report — Community Animal Network V1

> **Analysis Type**: Gap Analysis (PDCA Check)
>
> **Feature**: pawcket-care (발견 탭 = Community Animal Network)
> **Design Doc**: [pawcket-care.design.md](../02-design/features/pawcket-care.design.md) (v1.0)
> **Plan Doc**: [pawcket-care.plan.md](../01-plan/features/pawcket-care.plan.md)
> **PRD**: v2.1 §7.4·§9.2·§10·§11·§12.1
> **Date**: 2026-08-18 (v1.0.0 — P5 마감 시점 초회 산정)
> **Overall Match Rate**: **83.9%** (✅39 / ⚠️16 / ❌1, 56항목)

산식(pawcket과 동일): `(✅ + ⚠️×0.5) / 전체` = 47 / 56.

**판정 규칙**: 코드가 있다는 것은 ✅의 근거가 아니다. 각 항목은 실행 근거(pgTAP·vitest·
Maestro·실기 스크린샷·DB 실측) 중 하나 이상을 인용할 수 있을 때만 ✅다. 서버 계약과
화면 진입점은 서로 다른 항목으로 센다 — 한쪽만 있으면 그 항목만 ✅다.

---

## 0. 총괄

| 카테고리 | 항목 | ✅ | ⚠️ | ❌ | 비율 |
|---|:--:|:--:|:--:|:--:|:--:|
| A. 데이터 모델 (§1.1~1.11) | 11 | 9 | 2 | 0 | **90.9%** |
| B. RPC·에러 코드 (§2) | 9 | 7 | 2 | 0 | **88.9%** |
| C. 신고·킬스위치 (§3) | 2 | 2 | 0 | 0 | **100%** |
| D. 화면 (§4) | 10 | 6 | 4 | 0 | **80.0%** |
| E. 계측 (§5) | 9 | 4 | 4 | 1 | **66.7%** |
| F. 테스트 계획 (§6) | 5 | 5 | 0 | 0 | **100%** |
| G. V1→V2 계약 (§7) | 5 | 4 | 1 | 0 | **90.0%** |
| H. Phase 완료 기준 (Plan §4) | 5 | 2 | 3 | 0 | **70.0%** |
| **전체** | **56** | **39** | **16** | **1** | **83.9%** |

### 이번 산정에 사용한 실행 근거

| 근거 | 규모 | 무엇을 증명하는가 |
|---|---|---|
| pgTAP 17·18·19·20 | 88 assertion (전체 211 green) | 원좌표 3계층·급식 임계·Wiki·킬스위치·알림 주체·**노출면 허용목록** |
| Maestro 10·11 | 흐름 2개 green (iOS 전체 10흐름 green) | 지도·프로필 3탭·돌봄 기록·급식 안내·사전 비교·같아요 합류 |
| vitest | 93 green (care-service 13 + animal-distance 5) | Result 규약·큐 라우팅·거리 표시 |
| 실기 스크린샷·DB 실측 | 6장 + 쿼리 | 지도 원 렌더·핀 0·신고→suspended→마스킹·동의 기록 |

---

## A. 데이터 모델 (90.9%)

### ✅ 9

1. **community_animals** — 필드·상태 7종·전이 가드·handle 두 네임스페이스 이중 검사.
   근거: pgTAP 17(금지 전이·HANDLE_TAKEN)·18(상태 머신).
2. **animal_sightings** — 원좌표 컬럼 부재·서버 스냅 트리거·멱등키.
   근거: pgTAP 20⑥(입력≠저장)·17(멱등 재호출).
3. **animal_sighting_coords** — 분리 테이블, anon·authenticated 권한 0, RPC 경유만.
   근거: pgTAP 20⑤(권한 전수 0)·17(일반 사용자 select **permission denied** — "0행"이 아니다).
4. **animal_contributors** — 승격 조건(5회 + 7일) 및 **미성년 trusted 차단**. 근거: pgTAP 18.
5. **animal_info_edits** — 자기 승인 금지(DB check)·필드당 pending 1건·반영 트리거. 근거: pgTAP 18.
6. **posts 폴리모픽 + backfill + `subject_type='pet'` 필터** — 홈·For You 무회귀.
   근거: pgTAP 17 + 10·14 재실행 green.
7. **follows 확장 설계 노트** (V1 구현 없음이 설계) — design §1.9 존재.
8. **community_animal_cards 뷰** — 셀 중심·반경 버킷·오늘 집계·**suspended 마스킹**.
   근거: 실기(치비 신고 후 cell_lat/lng·area_label 전부 null, 목록·지도에서 소멸) + pgTAP 20⑩.
9. **is_caretaker·is_trusted_contributor + is_guardian 비간섭** — 길동물 생성·기록이
   pets/pet_guardians에 행을 만들지 않음. 근거: pgTAP 17.

### ⚠️ 2

- **duplicate_candidates** — 테이블·순서 정규화·유니크·자동 병합 금지는 충족(pgTAP 18).
  다만 축적되는 라벨이 `different` 한 종류뿐이다(register 경로). 아래 B-3 참조.
- **animal_media / media-ingest 무수정 재사용** — 서비스 코드 경로는 있으나(`uploadPhoto` →
  `functions.invoke('media-ingest')`) **실행 근거 0**. 시뮬레이터 사진 업로드를 흐름에 넣지
  않았다. EXIF 소거 자체는 별도 통합 테스트(media-ingest-exif)가 덮지만 길동물 경로는 아니다.

### 설계 문서 드리프트 (점수 영향 없음 — 문서를 구현에 맞춰야 함)

- `radius_bucket` 설계 표기 `'~200m'|'~500m'` ↔ 구현 `'~300m'|'~500m'`.
  격자가 0.003° (≈330m)라 구현 값이 정확하다. **설계 문서 수정 필요.**

---

## B. RPC·에러 코드 (88.9%)

### ✅ 7

1. **find_nearby_animal_candidates** — 스냅 셀 기준 후보 + **CONSENT_REQUIRED**.
   설계에 있었으나 미구현이던 동의 게이트를 0030에서 서버로 옮겼다.
   근거: pgTAP 20⑫(동의 없으면 조회 자체 거부) + 실기 흐름 11(후보 2마리 표시).
2. **register_community_animal** — 후보 미검토 거부·dog ack 필수·멱등·rate limit 5/d.
   근거: pgTAP 17 + 실기(흐름 11이 사전 비교 화면까지 도달).
3. **log_care** — 90분 임계 soft 반환·force 허용. 근거: pgTAP 18 + 실기 흐름 10 + vitest.
4. **propose_info_edit** / 5. **resolve_info_edit** — contributor 한정·자기 승인 금지.
   근거: pgTAP 18.
6. **label_duplicate** — 라벨 축적 전용. 근거: pgTAP 18.
7. **create_animal_post** — posts(subject='community_animal') + sighting(daily_post) 원자 생성.
   근거: pgTAP 17.

### ⚠️ 2

- **confirm_sighting — `same` 라벨이 축적되지 않는다.** 설계 §2와 PRD §10.1이 "같아요 →
  목격 기록 + duplicate_candidates에 same 라벨"이라고 못박았는데, `duplicate_candidates`에
  넣는 코드는 register 경로의 `different` 한 곳뿐이다(0026:717). 실측: 흐름 11에서
  "같은 동물이에요"를 눌렀는데 라벨 행 0건.
  **다만 설계 자체가 페어를 특정하지 못한다** — 등록 전이라 상대 동물 id가 아직 없다.
  V2 AI 매칭의 학습 데이터가 `different` 쪽으로만 쌓인다는 뜻이라, 설계 재정의가 필요하다.
  (나머지 계약 — 단일 호출·멱등·contributor 등재 — 은 pgTAP 17 + 실기 green)
- **AppErrorCode 신규 세트** — 7종은 result.ts 3곳에 등록됐으나 `CARE_RECENTLY_LOGGED`는
  없다. 구현이 이 상황을 에러가 아니라 **정상 반환값**(`logged=false` + 최근 기록자)으로
  바꿨기 때문이다. 차단이 아니라 안내라는 PRD §10.5에는 구현 쪽이 더 맞다.
  **설계 문서 수정 필요** (코드 변경 아님).
  같은 이유로 설계의 register `AGE_RESTRICTED`도 미구현이다 — PRD §10.3의 연령 제한은
  trusted 승격·상세 위치에 걸리지 등록에는 걸리지 않는다. 설계 과잉 명세.

---

## C. 신고·킬스위치 (100%)

### ✅ 2

1. **reports.target_type + report-tiers T1** — `location_exposed`·`poison_trap`이 UI에서 도달 가능.
2. **triage → suspended + 위치 마스킹** — 앱 경로 실기 완주:
   프로필 → 신고 → T1 선택 → `reports` 행 → 트리거 → `status='suspended'` +
   `status_changed_at` 기록 → 카드 뷰 좌표 3필드 null → 발견 탭 목록·지도에서 소멸.

---

## D. 화면 (80.0%)

### ✅ 6

발견 탭 세그먼트 / 위치 권한 3단(사전 설명 → `consents.location` → OS 권한, DB 실측으로
순서 확인) / 지도(`Circle`만, `Marker` 0 — 컴포넌트에 존재 자체가 없다) / "같아요" 합류
(새 프로필 0건 + 목격 +1) / 프로필 3탭 / CareBoard + 급식 안내 시트.

### ⚠️ 4

- **등록 플로우의 사진 단계** — 코드 경로만. 사진 없이도 진행되도록 만들어 두었고 E2E는
  그 경로만 탄다. 등록 완주(새 프로필 생성) 자체가 실기 미수행이다.
- **Wiki 제안·승인 UI** — 정보 탭에 제안 행·"동의/아니에요" 버튼까지 있으나 실기 0.
  `Alert.prompt`는 iOS 전용이라 Android에서는 제안 자체가 열리지 않는다(미확인).
- **길동물 일상 게시 진입점 0** — `create_animal_post` RPC·`createAnimalPost` 서비스는 있는데
  화면에서 부르는 곳이 없다. 일상 탭은 읽기 전용이다. PRD §10.4의 "(선택) 일상 사진"이 닫혀 있다.
- **PostCard를 FeedScreen에서 추출·공유** (설계 §4-3) — 미수행. 일상 탭이 자체 렌더를 갖고 있다.

### 화면에서 부르지 않는 서비스 메서드 (위 ⚠️의 근거)

`createAnimalPost` 0곳 · `getPreciseCoords` 0곳(위치 권한 2·3단계 열람 UI 없음) ·
`labelDuplicate` 0곳 · `joinCareTeam` 0곳.

---

## E. 계측 (66.7%)

### ✅ 4
`sighting_confirmed` · `care_logged` · `care_warning_shown` (셋 다 실기 발화) · 공통 속성 자동 부착.

### ⚠️ 4
`animal_registered`(등록 완주 실기 0) · `animal_candidate_labeled`(호출부 0) ·
`info_edit_proposed` · `info_edit_resolved`(태소노미 등록됨, 발화 실증 0).

### ❌ 1
**`animal_profile_viewed`** — 설계 §5에 명시됐으나 analytics 태소노미에 등록조차 되지 않았다.
프로필 진입은 이 기능의 핵심 퍼널인데 측정 수단이 없다.

---

## F. 테스트 계획 (100%)

### ✅ 5

1. **pgTAP 17** 38 assertion — 원좌표 3계층·스냅 서버 계산·멱등·dog ack·is_guardian 비간섭·
   posts backfill 정합 + pgTAP 10·14 재실행 무회귀.
2. **pgTAP 18** 25 assertion — 급식 임계·자기 승인 금지·suspended 마스킹·미성년 차단.
3. **vitest care-service** 13 — Result 규약·throw 0·큐 라우팅(★돌봄 기록을 complete_routine으로
   보내지 않는다).
4. **Maestro 10·11** — 설계가 요구한 3가지(등록→비교→같아요 분기 / 급식 경고 / 프로필 3탭) 전부.
5. **위치 유출 시나리오 QA** — pgTAP 20 (12 assertion). 설계는 "grep + 셀 불변 assert"를
   요구했는데, 구현은 그보다 강하게 **읽을 수 있는 면 전체를 허용목록과 대조**한다.
   현재 노출면은 정확히 `animal_sightings.snapped_geom` 한 컬럼 + `snap_to_cell` 한 함수.
   앞으로 뷰에 원좌표 컬럼이 붙거나 좌표 반환 RPC가 열리면 테스트를 새로 쓰지 않아도 터진다.

---

## G. V1→V2 계약 (90.0%)

✅ posts 폴리모픽 backfill 완료 / follows 확장 노트 / contributor·trusted 2단계 /
subjectRef 서비스 시그니처(`{type, id}`).
⚠️ duplicate_candidates 라벨 축적 — `same`이 빠져 V2 AI 매칭 학습 데이터가 한쪽으로 치우친다(B-3).

---

## H. Phase 완료 기준 (Plan §4 — 70.0%)

| Phase | 판정 | 근거 |
|---|:--:|---|
| P1 스키마 코어 | ✅ | 0026 + pgTAP 17, 10·14 무회귀 |
| P2 스키마 확장 | ✅ | 0027 + pgTAP 18 |
| P3 서비스 | ⚠️ | vitest green이나 `createAnimalPost`·`getPreciseCoords`·`joinCareTeam`이 화면에서 미사용 — 레이어는 완성, 제품은 미완 |
| P4 지도·UI | ⚠️ | 흐름 10·11 green. 등록 완주·사진 업로드·Wiki 실기가 빠졌다 |
| P5 마감 | ⚠️ | 0029·0030 + pgTAP 19·20 + 신고 킬스위치 실기 + iOS 10흐름 green. 다만 이 산정이 남긴 ⚠️ 16건이 P5의 "마감" 정의를 아직 채우지 못한다 |

---

## 🔴 출시 차단 (게이트 3 — 코드 외 선행 트랙 포함)

| # | 항목 | 상태 |
|---|---|---|
| 1 | 위치기반서비스(LBS) 사업자 신고 | ⏳ 미착수 — **코드와 무관하게 출시 차단** |
| 2 | 파일럿 지역 확정 | ⏳ |
| 3 | 지자체·NGO/보호소 MOU 2~3건 | ⏳ |
| 4 | 위치 접근 로그 보존 기간 법적 근거 | ⏳ |
| 5 | 길동물 일상 게시 진입점 (D) | 코드 — 기능이 절반만 열려 있다 |
| 6 | `animal_profile_viewed` 계측 (E) | 코드 — 핵심 퍼널 측정 불가 |

위 1~4는 Plan §5가 이미 "코드 외 선행 트랙"으로 분리한 항목이라 Match Rate 산식에는
넣지 않았다. **미충족 시 feature flag off 출시**가 계획상의 대응이다.

---

## 다음 사이클 최단 경로 (⚠️ 16건 → ✅)

1. **`animal_profile_viewed` 태소노미 등록 + 발화** — 유일한 ❌. 30분.
2. **일상 게시 진입점** — `createAnimalPost`를 일상 탭에 연결. 여기까지 하면 D·E의 ⚠️ 3건이 함께 움직인다.
3. **등록 완주 + 사진 업로드 실기** — 흐름 11에 "전부 다른 아이" 분기를 추가하면
   `animal_registered` 계측과 media-ingest 경로가 같이 실증된다.
4. **`same` 라벨 설계 재정의** — 등록 전에는 페어가 없다. "같아요"를 A↔B 두 기존 동물
   사이에서만 라벨로 쌓을지, 별도 신호로 남길지 결정이 먼저다(설계 변경).
5. **설계 문서 드리프트 3건 수정** — radius_bucket 표기, `CARE_RECENTLY_LOGGED`,
   register `AGE_RESTRICTED`. 코드가 아니라 문서가 틀렸다.

---

## Version History

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0.0 | 2026-08-18 | P5 마감 시점 초회 산정 — 83.9% (✅39/⚠️16/❌1, 56항목) |
