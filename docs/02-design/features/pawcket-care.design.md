# pawcket-care Design — Community Animal Network V1

> **Version**: 1.0
> **Date**: 2026-08-16
> **Plan**: [pawcket-care.plan.md](../../01-plan/features/pawcket-care.plan.md)
> **PRD**: v2.1 §7.4·§9.2·§10·§11·§12.1
> **규약 승계**: 마이그레이션+pgTAP 같은 커밋, RLS 없는 테이블 금지, RPC hint 에러, revoke/grant 재적용(0011), Result·레이어 규약, AppErrorCode 3곳 동시 갱신

---

## 1. 데이터 모델 (마이그레이션 0026~, pgTAP 17~)

서두: `create extension if not exists postgis with schema extensions;` (0011 관행 — extensions 스키마)

### 1.1 community_animals

```
id uuid PK · handle citext unique (pets.handle과 형식 동일 '^[a-z0-9_.]{3,30}$')
name text · species check in ('dog','cat') · sex check in ('unknown','male','female')
neutered check in ('unknown','yes','no')   -- 준공개 (TNR 귀 표시 — pets와 반대로 공개)
features_text text(300) · area_label text  -- "○○동" 동네 라벨 (좌표 아님)
status check in ('active','inactive','rescued','adopted','deceased','merged','suspended')
first_discoverer_id uuid null ref auth.users on delete set null  -- 익명화 보존
merged_into_id uuid null ref community_animals
is_verified boolean default false           -- 기관 확인 (is_official 보호 트리거 패턴 복제)
dog_report_acknowledged_at timestamptz null -- §10.1 지자체 신고 안내 확인 (dog 필수)
created_at/updated_at
```

- RLS: select는 인증 사용자(단 suspended는 뷰에서 위치 마스킹). insert/update 정책 없음 — **RPC only**
- 상태 전이 가드 트리거(`tg_pets_status_guard` 패턴 복제): active↔inactive, active→rescued/adopted/deceased, any→merged(merged_into_id 필수, **service_role only**), any→suspended(신고 훅·운영). 종결·suspended 진입 시 효과 트리거(`tg_pets_status_effects` 패턴): 신규 sighting·care 기록 차단 플래그
- handle: register RPC가 advisory lock 하에 `community_animals.handle` + `pets.handle` 이중 검사 (`HANDLE_TAKEN`)

### 1.2 animal_sightings — 위치의 유일한 원천 (Sightings 구조)

```
id uuid PK · animal_id ref community_animals on delete cascade
user_id uuid null ref auth.users on delete set null   -- 탈퇴 익명화·기록 보존 (v1.1 §22.3)
kind check in ('sighted','fed','watered','med','daily_post')
note text(200) · post_id uuid null ref posts          -- daily_post일 때 게시물 참조
snapped_geom extensions.geometry(Point)               -- ★서버 BEFORE INSERT 트리거가 ST_SnapToGrid(~300m) 계산
idempotency_key uuid unique                            -- 오프라인 큐 멱등 (0002 패턴)
created_at
```

- **원좌표 컬럼이 이 테이블에 없다.** RLS select: 인증 사용자. insert: RPC only
- Contributors 자동 등재·sighting_count 갱신은 AFTER INSERT 트리거

### 1.3 animal_sighting_coords — 정확 좌표 분리 테이블 (§12.1 계층 1)

```
sighting_id uuid PK ref animal_sightings on delete cascade
geom extensions.geography(Point)                       -- 원좌표
```

- RLS select: `user_id = auth.uid()`(자기 기록 — 권한 2단계) or `is_trusted_contributor(animal_id)`(3단계) or service_role
- **PostgREST 비노출**: authenticated에 테이블 grant 자체를 하지 않고 RPC·뷰 경유만. anon 전면 차단
- pgTAP 필수: "일반 인증 사용자 원좌표 select 0건"

### 1.4 animal_contributors

```
(animal_id, user_id) PK · tier check in ('contributor','trusted')
first_sighting_at · sighting_count int (트리거 갱신)
```

- 승격: sighting_count ≥ 5 AND 최초 기록 후 7일 경과 시 트리거 승격 — 단 **`is_minor(auth.uid())`면 trusted 승격 차단**(0001 is_minor 재사용, v1.1 §11.4)
- 변경은 트리거/RPC only. select 인증

### 1.5 animal_info_edits (Wiki)

```
id PK · animal_id · field check in ('name','sex','neutered','features_text','area_label')
old_value/new_value text · proposed_by ref users
status check in ('pending','applied','rejected') · resolved_by null
check (proposed_by <> resolved_by)                      -- 자기 승인 금지 (DB 레벨)
partial unique (animal_id, field) where status='pending' -- 필드당 pending 1건
```

- resolve 시 트리거가 community_animals 해당 필드 반영 (RPC 경유)

### 1.6 duplicate_candidates

```
(animal_a, animal_b, labeled_by) PK · label check in ('same','different','unknown')
check (animal_a < animal_b)  -- 순서 정규화
```

- **라벨 축적 전용. 자동 병합 로직 없음** (PRD §10.1 불변)

### 1.7 animal_media

```
id PK · sighting_id ref animal_sightings · storage_path text ('{userId}/' 규약)
```

- media-ingest EF **무수정 재사용** (EXIF/GPS 소거 기보장)

### 1.8 posts 폴리모픽 확장 (V2 선반영 — CA-13)

```
alter posts add subject_type check in ('pet','community_animal') not null default 'pet'
alter posts add subject_id uuid not null  -- backfill: ('pet', author_pet_id)
check ((subject_type='pet') = (author_pet_id is not null))
check (subject_type='pet' → subject_id = author_pet_id)
```

- INSERT 정책 분기: `subject_type='pet'` → 기존 is_guardian 경로 불변 / `'community_animal'` → `is_caretaker(subject_id)` + 대상 status='active'
- **홈·For You·팔로잉·펫 그리드 쿼리 전부에 `subject_type='pet'` 명시 필터 추가** — pgTAP 10·14 재실행으로 무회귀 증명. `for_you_feed`(0023)에 `and p.subject_type='pet'` 1줄
- 길동물 타임라인: `where subject_type='community_animal' and subject_id=...` 별도 쿼리(POST_SELECT의 pets 임베딩 대신 animal 조인)
- **V2 통합 = 필터 개방 + follows 확장** (아래 1.9)

### 1.9 follows 확장 설계 노트 (V1 구현 없음 — V2 계약)

V2에서: `alter follows add target_type check in ('pet','community_animal') default 'pet'` + `target_id`(backfill=followee_pet_id) → PK 재구성. **팔로우 주체는 pet 유지**(v2.0 규약 — 사용자 스케치의 user 주체 대신 pet 주체 확정: 다두 가정의 주체 표시·감사 축과 일관). 카운터 트리거·홈 Following 쿼리가 target_type 분기.

### 1.10 공개 뷰 community_animal_cards (발견 탭·지도의 유일한 조회면)

```
animal 기본 필드(neutered 포함 — pets와 달리 준공개)
+ last_seen_at · cell_center(스냅 셀 중심) · radius_bucket ('~300m'|'~500m')
+ area_label · contributor_count · sighting_count
+ fed_today boolean · watered_today boolean (오늘 kind별 집계)
- suspended면 cell_center·radius_bucket NULL (킬스위치 마스킹)
```

- pet_public_profiles 패턴(소유자 권한 뷰). **radius_bucket과 셀 중심만 노출 — 원좌표·개별 스냅점 미노출**

### 1.11 권한 함수

```
is_caretaker(p_animal_id)          — animal_contributors 존재 (tier 무관)
is_trusted_contributor(p_animal_id) — tier='trusted'
```

security definer·stable. **is_guardian()·pets 불변식(0004/0012)과 완전 비간섭** — pgTAP 회귀: 길동물 생성·기록이 pets/pet_guardians에 행을 만들지 않음을 assert.

## 2. RPC (전부 security definer + hint 에러 + revoke/grant 재적용 + check_rate_limit)

| RPC | 시그니처 요지 | 동작 | 에러 hint |
|---|---|---|---|
| `find_nearby_animal_candidates` | (p_lat, p_lng, p_species) | 스냅 셀 기준 근사 거리·최근 목격·대표 사진의 후보 목록 (원좌표 미사용 — 요청 좌표도 스냅 후 비교). **동의를 서버에서 확인한다**(0030) — register가 내부에서 부르므로 등록도 같은 문을 지난다 | `CONSENT_REQUIRED`(location 동의 부재) |
| `register_community_animal` | (payload, p_reviewed_ids uuid[], p_dog_ack bool, p_lat, p_lng, p_idem) | ① 후보 미검토 시 거부 ② dog면 p_dog_ack 필수 ③ 프로필+첫 sighting+coords+First Discoverer+contributor+`different` 라벨 일괄 생성 (멱등) | `DUPLICATE_REVIEW_REQUIRED` · `HANDLE_TAKEN` · `RATE_LIMITED`(5/d) · `CONSENT_REQUIRED` |
| `confirm_sighting` | (p_animal_id, p_kinds text[], p_lat, p_lng, p_note, p_idem) | "이 아이 맞아요" — sighted+fed/watered를 **단일 호출**로 기록, coords 저장, `same` 라벨 축적, contributor 등재. 멱등 재호출 시 기존 결과 | `ANIMAL_NOT_ACTIVE` · `RATE_LIMITED`(30/d) |
| `log_care` | (p_animal_id, p_kind, p_idem, p_force bool) | 같은 kind 최근 90분 내 기록 존재 + p_force=false → `(logged=false, recent_recorder, recent_minutes_ago)` **정상 반환**(에러 아님 — 클라가 경고 시트를 띄운다). p_force=true → 기록 허용 | `ANIMAL_SUSPENDED` |
| `propose_info_edit` | (p_animal_id, p_field, p_new) | contributor만. 필드당 pending 1건 | `NOT_CONTRIBUTOR` · `EDIT_CONFLICT` |
| `resolve_info_edit` | (p_edit_id, p_approve) | 타 contributor만. applied 시 트리거 반영 | `SELF_APPROVE_FORBIDDEN` · `NOT_CONTRIBUTOR` |
| `label_duplicate` | (p_a, p_b, p_same) | 라벨 축적 전용 | `NOT_FOUND` |
| `create_animal_post` | (p_animal_id, p_body, p_media, p_idem) | posts(subject='community_animal') + sighting(kind daily_post) 원자 생성 | `NOT_CONTRIBUTOR` · `ANIMAL_NOT_ACTIVE` |

신규 AppErrorCode (result.ts 3곳 동시): `DUPLICATE_REVIEW_REQUIRED` · `NOT_CONTRIBUTOR` · `SELF_APPROVE_FORBIDDEN` · `EDIT_CONFLICT` · `ANIMAL_NOT_ACTIVE` · `ANIMAL_SUSPENDED`. `CONSENT_REQUIRED`는 기존 코드 재사용.

설계 초판에 있던 `CARE_RECENTLY_LOGGED`와 register의 `AGE_RESTRICTED`는 두지 않는다 — 전자는 급식 중복이 에러가 아니라 정상 반환이 되었고(차단이 아니라 안내라는 PRD §10.5에 그쪽이 맞다), 후자는 PRD §10.3의 연령 제한이 trusted 승격·상세 위치에 걸리지 등록에는 걸리지 않기 때문이다.

## 3. 신고·킬스위치

- `reports.target_type`에 `'community_animal'` 추가 (report-tiers.ts 동시 — **T1 `location_exposed`·`poison_trap` 라벨 기존재**)
- `tg_reports_triage` 예약 훅(0003:168 주석 자리): community_animal 대상 T1 접수 → `status='suspended'` + 뷰 위치 마스킹 (운영 해제 전까지)

## 3.1 돌봄 알림 (0029 — P5 추가)

0027이 `notification_schedules.category`에 `care_task`를 넣었지만 `pet_id`가 NOT NULL +
`is_guardian` 정책이라 도달 불가였다. 0029가 `animal_id`를 더하고(pet과 XOR, category↔주체 짝
제약) 정책에 `is_caretaker` 분기를 얹어 **Contributor만, 길동물에만** 걸 수 있게 했다.
`due_notifications`가 길동물 분기를 갖고, 상태 전환 트리거가 suspended·종결 시 `active=false`로
끈다. 화면은 프로필 돌봄 탭의 "돌봄 알림" 한 줄.

## 3.2 개인 관리 면 — 별명·피드 잠금 (V1.1, 0031 — 2026-08-20 추가)

제품 결정: 발견자는 프로필 탭에서 길동물을 내 펫처럼 관리한다. 발견자가 여럿이므로:

- **`animal_aliases`** — 개인 별명. `(user_id, animal_id)` PK, 1~30자.
  **나만 본다**(RLS 행 격리 — contributors에 컬럼을 얹으면 서클에 샌다).
  쓰기는 caretaker만(`with check`), using에는 안 건다 — 자격을 잃어도 내 별명 행은 내 것.
  공용 이름(Wiki 승인제)과 별개 축: 목록·표기명은 별명 우선, 공동 프로필 헤더는 공용 이름.
- **피드 내용 잠금** — `posts_animal_feed_lock` BEFORE UPDATE 트리거.
  community_animal 주체 게시물의 body·kind·challenge_id·featured는 작성자 본인도 불변.
  RLS로 못 하는 이유: 삭제가 soft delete(UPDATE status)라 UPDATE를 닫으면 삭제가 죽고,
  RLS는 컬럼을 구분하지 못한다. status 전이·service_role은 그대로.
- 화면: ProfileScreen 펫 전환 칩 줄에 길동물 칩 합류(별도 섹션 없음 — 2026-08-20 사용자 결정.
  display_name=별명??공용, 공용 이름은 접근성 라벨 병기, 점선 테두리로 돌봄 관계 표시),
  AnimalProfileScreen 정보 탭 "내 별명" 행(즉시 반영, InfoEditSheet sub·submitLabel·onClear 분기).
- 검증: pgTAP 21(12) · vitest 3 · Maestro 흐름 14.

## 4. 화면 (`apps/mobile/src/features/care/` 신설)

```
screens/ NearbyAnimalsSection(발견 탭 내), RegisterAnimalScreen, AnimalProfileScreen
components/ AnimalMapSection(rn-maps Circle only), AnimalCard, CandidateCompareCard,
            CareBoard(오늘 밥/물/목격/약 + 경고 시트), InfoEditSheet(Wiki)
services/ care-service.ts (subjectRef {type,id} 시그니처 · Result 규약 · 오프라인 큐)
```

흐름:
1. **발견 탭 (2026-08-19 개정)**: 세그먼트 없이 전체 화면 지도 하나. 탭 최초 진입(=lazy 마운트) →
   사전 설명 → 법정 동의 → OS 권한 → 좌표. 길동물은 종별 핀으로 뜨고 핀 탭 → 공동 프로필.
   핀 좌표는 **원 안의 결정적 산점**(`domain/pin-scatter` — 동물 id 해시 파생, 반경 30~85%,
   vitest 5건으로 고정). 카드 리스트 없음. 펫·챌린지 면은 홈 탭 '펫·챌린지' 세그먼트로 이주
   (`PetChallengeSection`, FeedScreen 마운트)
2. **등록**: [새 동물 발견하기] → 사진(media-ingest) → 최소 정보(모름 허용) → `find_nearby_candidates` 비교 카드 → 같아요=confirm_sighting 합류 / 전부 달라요=(dog면 지자체 안내 필수 단계)→register
3. **프로필**: 헤더 + 일상|돌봄|정보. 일상=posts 타임라인(PostCard를 FeedScreen에서 추출·공유, CommentsModal·ReportSheet 재사용, **XP·배지 호출 금지**). 돌봄=CareBoard+log_care(경고 시트 "최근 급식 기록이 있습니다. 그래도 기록하시겠어요?"). 정보=필드+pending 배지+제안/승인
4. **"이 아이 맞아요"**: 카드→맞아요→목격+밥/물 토글+(선택)사진→confirm_sighting 1회 (오프라인 큐)

## 5. 계측 (태소노미 확장)

`animal_registered` · `animal_candidate_labeled{same|different}` · `sighting_confirmed{kinds}` · `care_logged{kind, forced}` · `care_warning_shown` · `info_edit_proposed/resolved` · `animal_profile_viewed`. 공통 속성(env 포함) 자동 부착.

## 6. 테스트 계획

- **pgTAP 17 (P1)**: 원좌표 차단 3계층(일반 0건·본인 가능·trusted 가능) / 스냅 서버 계산(입력≠저장) / register 멱등·후보 미검토 거부·dog ack / confirm_sighting 멱등·same 라벨 / is_guardian 비간섭(pets·pet_guardians 무변화) / posts backfill 정합 / **pgTAP 10·14 재실행 무회귀**
- **pgTAP 18 (P2)**: log_care 임계 soft 에러·force 허용 / Wiki 자기 승인 금지·pending 유니크·반영 트리거 / suspended 마스킹·기록 차단 / 미성년 trusted 차단
- **vitest (P3)**: care-service Result 규약·에러 매핑·큐 통합
- **Maestro (P4-b)**: `10-care.yaml` 등록→비교→같아요 분기 / `11-care-log.yaml` 급식 경고→force / 프로필 3탭 렌더. 시뮬레이터 위치는 simctl location 주입
- **위치 유출 시나리오 QA (P5)**: 뷰·RPC 응답 전수에서 원좌표 부재 grep + 반복 조회 시 셀 불변(재랜덤화 없음) assert

## 7. V1→V2 계약 요약

| V1이 남기는 것 | V2가 하는 것 |
|---|---|
| posts.subject_type/subject_id (backfill 완료) | 홈·For You 필터 개방 + 길동물 게시물 노출 |
| follows 확장 설계 노트(1.9) | target_type/target_id 컬럼 추가 + 길동물 팔로우 |
| duplicate_candidates 라벨 축적 | AI 매칭 학습 데이터·병합 도구 |
| contributor/trusted 2단계 | 수습→정식 승인·코디네이터 |
| subjectRef 서비스 시그니처 | 확장 무변경 재사용 |
