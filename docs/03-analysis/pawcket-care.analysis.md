# pawcket-care Analysis Report — Community Animal Network V1

> **Analysis Type**: Gap Analysis (PDCA Check)
>
> **Feature**: pawcket-care (발견 탭 = Community Animal Network)
> **Design Doc**: [pawcket-care.design.md](../02-design/features/pawcket-care.design.md) (v1.0)
> **Plan Doc**: [pawcket-care.plan.md](../01-plan/features/pawcket-care.plan.md)
> **PRD**: v2.1 §7.4·§9.2·§10·§11·§12.1
> **Date**: 2026-08-19 (v1.5.0 — 사진 업로드 수정 실기 확인, EXIF 소거 실물 검증)
> **Overall Match Rate**: **93.8%** (✅49 / ⚠️7 / ❌0, 56항목)
> **산정 이력**: 83.9% → 86.6% → 88.4% → 92.0% → **93.8%**

산식(pawcket과 동일): `(✅ + ⚠️×0.5) / 전체` = 52.5 / 56.

**판정 규칙**: 코드가 있다는 것은 ✅의 근거가 아니다. 각 항목은 실행 근거(pgTAP·vitest·
Maestro·실기 스크린샷·DB 실측) 중 하나 이상을 인용할 수 있을 때만 ✅다. 서버 계약과
화면 진입점은 서로 다른 항목으로 센다 — 한쪽만 있으면 그 항목만 ✅다.

---

## 0. 총괄

| 카테고리 | 항목 | ✅ | ⚠️ | ❌ | 비율 |
|---|:--:|:--:|:--:|:--:|:--:|
| A. 데이터 모델 (§1.1~1.11) | 11 | 10 | 1 | 0 | **95.5%** |
| B. RPC·에러 코드 (§2) | 9 | 7 | 2 | 0 | **88.9%** |
| C. 신고·킬스위치 (§3) | 2 | 2 | 0 | 0 | **100%** |
| D. 화면 (§4) | 10 | 9 | 1 | 0 | **95.0%** |
| E. 계측 (§5) | 9 | 9 | 0 | 0 | **100%** |
| F. 테스트 계획 (§6) | 5 | 5 | 0 | 0 | **100%** |
| G. V1→V2 계약 (§7) | 5 | 4 | 1 | 0 | **90.0%** |
| H. Phase 완료 기준 (Plan §4) | 5 | 3 | 2 | 0 | **80.0%** |
| **전체** | **56** | **49** | **7** | **0** | **93.8%** |

### 이번 산정에 사용한 실행 근거

| 근거 | 규모 | 무엇을 증명하는가 |
|---|---|---|
| pgTAP 17·18·19·20 | 89 assertion (전체 212 green) | 원좌표 3계층·급식 임계·Wiki·킬스위치·알림 주체·**노출면 허용목록** |
| Maestro 10·11·12·13 | 흐름 4개 green (iOS 전체 12흐름) | 지도·프로필 3탭·돌봄 기록·급식 안내·사전 비교·같아요 합류·등록 완주·지자체 안내 필수 단계·**Wiki 제안·승인** |
| vitest | 93 green (care-service 13 + animal-distance 5) | Result 규약·큐 라우팅·거리 표시 |
| 실기 스크린샷·DB 실측 | 9장 + 쿼리 | 지도 원 렌더·핀 0·신고→suspended→마스킹·동의 기록 |
| **업로드 산출물 분해** | JPEG 세그먼트 전수 | EXIF/GPS 소거를 *실제 파일*로 확인 — APP1 세그먼트 부재 |
| **계측 수집기** (`.maestro/analytics-capture.py`) | 이벤트 8종 실수신 | 태소노미 등록이 아니라 **실제 전송**을 본다 — 페이로드·공통 속성 포함 |

---

## A. 데이터 모델 (95.5%)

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
10. **animal_media / media-ingest 무수정 재사용** (v1.5.0에서 해소 — v1.4.0까지 깨져 있었다).
    실기: `media-ingest` **201**, `.jpg` 객체 생성, `animal_media` 행 + 스토리지 객체 일치.
    **EXIF 소거를 산출물로 검증했다** — 업로드된 JPEG을 내려받아 분해하니 세그먼트가
    `APP0(JFIF) → SOF0 → DQT → DHT → SOS`뿐이고 **APP1(EXIF) 자체가 없다**.
    Exif·GPS·ICC_PROFILE·Apple·iPhone·MakerNote 문자열 전부 0건, 2048×1536로 축소 적용.
    PRD §12.2의 "서버측 강제 소거"가 실제 파일로 확인된 것은 이번이 처음이다.

### ⚠️ 1

- **duplicate_candidates** — 테이블·순서 정규화·유니크·자동 병합 금지는 충족(pgTAP 18).
  다만 축적되는 라벨이 `different` 한 종류뿐이다(register 경로). 아래 B-3 참조.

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

## D. 화면 (95.0%)

### ✅ 8

발견 탭 세그먼트 / 위치 권한 3단(사전 설명 → `consents.location` → OS 권한, DB 실측으로
순서 확인) / 지도(`Circle`만, `Marker` 0 — 컴포넌트에 존재 자체가 없다) / "같아요" 합류
(새 프로필 0건 + 목격 +1) / 프로필 3탭 / CareBoard + 급식 안내 시트 /
**길동물 일상 게시**(흐름 11 — `posts(subject_type='community_animal', author_pet_id=null)` +
`animal_sightings(kind='daily_post')` 동시 생성, For You 11건 중 노출 0건으로 격리 확인).

**정보 Wiki**(흐름 13 — v1.3.0): 남의 제안을 승인하면 프로필에 반영되고(sex female→male,
`status='applied'`, 승인자 e2etester, `community_animals.sex` 실제 변경), **내 제안에는
승인 버튼이 없다**. 서버가 반드시 거절할 버튼(`proposed_by <> resolved_by`)을 보여주지
않는다는 뜻이다. `Alert.prompt`(iOS 전용)를 걷어내고 설계 §4가 이름 붙인 `InfoEditSheet`를
실제 컴포넌트로 만들었다 — Android에서도 열린다.

**사진 있는 등록 완주**(v1.5.0): 실패 경로(업로드 실패 시 프로필 미생성)와 성공 경로가
모두 확인됐다. 성공 실기: `media-ingest` 201 → `animal_media` 행 → 프로필에 사진.

**등록 완주**(흐름 12 — v1.2.0): 강아지로 등록해 **건너뛸 수 없는 단계**까지 통과한다.
후보 비교에서 "전부 다른 아이" → 지자체 신고 안내("Pawcket 기록은 신고를 대신하지
않아요") → 등록. DB 실측: handle 자동 생성, `dog_report_acknowledged_at` 기록,
First Discoverer 지정, `duplicate_candidates`에 `different` 라벨 1건 축적.

### ⚠️ 1

- **PostCard를 FeedScreen에서 추출·공유** (설계 §4-3) — 미수행. 일상 탭이 자체 렌더를 갖고 있다.

### 화면에서 부르지 않는 서비스 메서드 (위 ⚠️의 근거)

`getPreciseCoords` 0곳(위치 권한 2·3단계 열람 UI 없음) · `labelDuplicate` 0곳 ·
`joinCareTeam` 0곳. (`createAnimalPost`는 해소 — 일상 탭 컴포저)

### 실기가 찾아낸 결함 (수정함)

**RN `ScrollView`의 기본 `keyboardShouldPersistTaps='never'`가 첫 탭을 삼킨다.** 글을 쓰고
"남기기"를 누르면 그 탭이 키보드 해제에 쓰이고 버튼에 닿지 않는다 — 사용자는 두 번
눌러야 했다. 프로필·등록 두 화면의 ScrollView에 `"handled"`를 줬다.
같은 함정이 흐름을 통과시킬 뻔했다: 본문 문자열로 확인하는 assert가 **컴포저 입력값에
매칭돼** 게시 실패를 green으로 보고했다. 빈 상태 문구가 사라지는지로 바꿨다.

**pgTAP 17이 기능이 동작하면 깨지는 단언을 갖고 있었다.** "posts에 community_animal
주체가 없다"를 backfill 정합의 근거로 삼았는데, 일상 게시가 실제로 되는 순간 거짓이 된다.
두 주체가 각자의 규약을 지키는지로 바꿨다(펫 글은 `subject_id = author_pet_id`,
길동물 글은 `author_pet_id`가 없다).

**사진 업로드 실패가 SDK 원문으로 새어 나갔다.** 사용자에게 "Edge Function returned a
non-2xx status code"가 그대로 떴다(실기 스크린샷). 원인은 `cause`로 넘겨 Sentry가 갖고,
화면에는 사람이 읽을 문장을 준다.

**사진 업로드가 배포 환경에서 한 번도 성공한 적이 없었다** (v1.4.0 — 실기 QA가 발견).
`media-ingest` 400 × 6. 같은 시각 `video-ingest`는 201로 성공했다 — 전송 방식은 둘이
완전히 같고(`fetch → arrayBuffer → functions.invoke`), **영상만 올리기 전에 클라이언트가
재인코딩**한다는 차이뿐이었다.

가장 유력한 원인은 **HEIC 통과**다. 두 고리를 코드로 확증했다:
- expo-image-picker 17의 네이티브 기본값은 `.current`이고(ios/ImagePickerOptions.swift:44),
  CHANGELOG가 "원본 컨테이너/코덱 유지(예: JPEG 대신 HEIC)"라고 명시한다. `quality: 1` +
  `allowsEditing: false` + `.current`가 모이면 **fast-path**로 원본 파일을 복사만 한다 —
  실패한 등록 화면이 정확히 이 세 조건이었다.
- imagescript@1.3.0의 `Image.decode`는 **PNG·JPEG·리틀엔디언 TIFF**만 받는다.
  진짜 HEIC 파일로 재현: `Unsupported image type` throw.
  (초판 주석의 "JPEG/PNG/TIFF/GIF"는 두 군데가 과대 표기였다 — GIF는 `Image.decode`가
  아니라 최상위 `decode()`에서만 처리되고, `isTIFF`는 리틀엔디언만 본다.)

수정: 피커 옵션을 `lib/pick-photo.ts` 하나로 모으고(6곳이 다섯 갈래였다) `Compatible`
명시, 서버는 실패 지점마다 컨테이너 브랜드를 로그로 남긴다.

**확정 (v1.5.0 — 개입-효과 A/B).** 재빌드 후 같은 기기·같은 사용자·같은 흐름에서
`media-ingest` **201**. 서버의 decode 로직은 손대지 않았고(로깅·메시지만 추가) 클라이언트에서
바뀐 것은 피커의 표현 모드뿐이므로, **입력 컨테이너가 원인이었음이 확정된다.**
다만 그 컨테이너가 *HEIC이었다*는 직접 관측은 없다 — 수정 후 실패가 재현되지 않아
`describe()`가 찍힐 일이 없었다. 그 고리는 CHANGELOG(`.current`=원본 유지)·fast-path
3조건 충족·아이폰 기본 촬영 형식으로 지지되는 **매우 유력한 추정**으로 남는다.

**프로필 그리드의 회색 사각형은 poster 문제가 아니라 필터 누락이었다.**
`listPetPosts`에 `kind` 필터가 없어 숏폼이 사진 그리드로 들어오고, 그리드가
`storage_path`(mp4)를 그대로 `<Image>`에 넣는다. `.neq('kind','short')` 한 줄로 고쳤다.

**실패하면 빈 비교 화면에 갇혔다.** 후보를 전부 검토한 뒤 등록이 실패하면 남은 카드가
없어 "취소"밖에 남지 않았다 — 입력도 검토 결과도 버려야 했다. 실패 알림에 "다시 시도"를
붙여 그 자리에서 재시도한다.

---

## E. 계측 (100%)

### ✅ 9

`animal_profile_viewed` · `animal_registered{species}` · `animal_candidate_labeled{same}` ·
`sighting_confirmed` · `care_logged{kind}` · `care_warning_shown{kind}` ·
`info_edit_proposed{field}` · `info_edit_resolved{approved}` · 공통 속성 자동 부착.
아홉 항목 모두 **수집기가 실제 전송을 받아** 확인했다 —
"태소노미에 있다"가 아니라 "나갔다"가 근거다.

```
animal_profile_viewed × 2 → {animal_id, app_version 0.1.0, env development, locale ko-KR, pet_id}
care_logged           × 1 → {kind: watered, …공통 4종}
care_warning_shown    × 1 → {kind: fed, …공통 4종}
```

`animal_profile_viewed`는 직전 산정의 유일한 ❌였다(태소노미 등록조차 없었다). 모달이
열릴 때 `animalId`만 의존하는 `useEffect`로 한 번 발행한다 — 탭 전환·재렌더로 중복
발화하지 않는다.

`animal_registered{species}` · `animal_candidate_labeled{same}` 두 건도 v1.2.0에서 합류했다.
후자는 호출부가 아예 없던 것을 **후보 비교 카드의 탭에 배선**했다 — 서버는 등록 시점에
`different` 라벨을 한꺼번에 쌓지만, 그 판단이 언제 몇 번 일어났는지는 화면만 안다.

```
animal_registered        → {species: dog, …공통 4종}
animal_candidate_labeled → {same: false, …공통 4종}
```

`info_edit_proposed{field}` · `info_edit_resolved{approved}`도 v1.3.0에서 실수신했다.
**설계 §5가 요구한 8종 + 공통 속성이 모두 실제 전송으로 확인됐다.**

*(설계 §5 목록 밖인 `animal_post_created`·`care_reminder_set`도 배선돼 있다.)*

---

## F. 테스트 계획 (100%)

### ✅ 5

1. **pgTAP 17** 39 assertion — 원좌표 3계층·스냅 서버 계산·멱등·dog ack·is_guardian 비간섭·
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
| P4 지도·UI | ✅ | 흐름 10~13 green — 완료 기준(등록→비교→같아요 / 급식 경고 / 프로필 3탭)을 전부 넘어 등록 완주·Wiki까지 실기했다 |
| P5 마감 | ⚠️ | 0029·0030 + pgTAP 19·20 + 신고 킬스위치 실기 + iOS 12흐름 green. 남은 ⚠️ 9건 중 절반은 설계 결정(§`same` 라벨)과 호스트 제약(사진)이라 코드로 닫을 수 없다 |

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

1. ~~`animal_profile_viewed` 태소노미 등록 + 발화~~ — **완료** (v1.1.0).
2. ~~일상 게시 진입점~~ — **완료** (v1.1.0). ~~Wiki 제안·승인 실기~~ — **완료** (v1.3.0).
3. ~~등록 완주~~ — **완료** (v1.2.0, 흐름 12). 사진 업로드 성공 경로만 남았고
   이는 콜리마 아키텍처 제약이라 **preview 빌드 실기 QA**로 이월한다.
4. **`same` 라벨 설계 재정의** — 등록 전에는 페어가 없다. "같아요"를 A↔B 두 기존 동물
   사이에서만 라벨로 쌓을지, 별도 신호로 남길지 결정이 먼저다(설계 변경).
5. **설계 문서 드리프트 3건 수정** — radius_bucket 표기, `CARE_RECENTLY_LOGGED`,
   register `AGE_RESTRICTED`. 코드가 아니라 문서가 틀렸다.

---

## Version History

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0.0 | 2026-08-18 | P5 마감 시점 초회 산정 — 83.9% (✅39/⚠️16/❌1, 56항목) |
| v1.1.0 | 2026-08-18 | `animal_profile_viewed` 발화 실증 + 일상 게시 진입점 → **86.6%** (✅41/⚠️15/❌0). 계측 수집기로 이벤트 8종 실수신 확인 |
| v1.2.0 | 2026-08-18 | 등록 완주 흐름 12 + `animal_candidate_labeled` 배선 → **88.4%** (✅43/⚠️13/❌0). 사진 업로드 성공 경로는 호스트 제약으로 preview 빌드 이월 |
| v1.3.0 | 2026-08-18 | Wiki 제안·승인 실기(흐름 13) + `InfoEditSheet` 신설 → **92.0%** (✅47/⚠️9/❌0). **90% 게이트 통과**, 계측 9/9 실수신 |
| v1.4.0 | 2026-08-19 | preview 빌드 실기 QA — **사진 업로드가 배포 환경에서 한 번도 성공한 적 없음**을 발견. 점수 불변(해당 항목은 이미 ⚠️였다): 이월 사유가 "실행 불가"에서 "실패 확인·수정 미검증"으로 바뀌었을 뿐이다. 프로필 그리드 회색 사각형(숏폼 필터 누락)도 함께 수정 |
| — | 2026-08-20 | **V1.1(개인 별명·피드 잠금·내가 돌보는 아이들)이 별도 착수·완료** — 0031·pgTAP 21·흐름 14. V1 산정 56항목 범위 밖이라 점수 불변, 설계 §3.2에 기록 |
| v1.5.0 | 2026-08-19 | 재빌드 후 `media-ingest` **201** — 사진 업로드 성공 경로 확인 + **EXIF 소거를 산출물로 검증** → **93.8%** (✅49/⚠️7/❌0). 원인은 개입-효과 A/B로 확정(입력 컨테이너), HEIC 자체는 직접 관측 없이 유력 추정 |
