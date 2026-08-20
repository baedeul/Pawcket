# pawcket-care Plan — 발견 탭 Community Animal Network (V1)

> **Feature**: pawcket-care (pawcket.plan.md §Out-of-Scope에서 예약된 사이클)
> **Version**: 1.0
> **Date**: 2026-08-16
> **PRD**: [pawcket-PRD-v2.0.md](../../pawcket-PRD-v2.0.md) v2.1 — §7.4·§9.2·§10·§11·§12.1
> **Design**: [pawcket-care.design.md](../../02-design/features/pawcket-care.design.md)
> **상위 결정**: community_animals 별도 모델(`pets.kind='street'` 금지) · posts 폴리모픽 선반영 · react-native-maps · V1 분리/V2 통합

---

## 1. 목표

발견 탭을 **"주변 길동물을 발견하고, 중복 없이 하나의 프로필에 연결되어, 여러 사람이 함께 일상·돌봄을 기록하는 공간"**으로 재구성한다. V1의 성공 기준: 한 동물을 서로 다른 사람 2명 이상이 기록하는 프로필이 생긴다(공동 기록의 성립).

### 비목표 (V2 이연 — 명시적)
- 길동물 팔로우 → 홈 Following 노출 (데이터 모델만 선반영)
- AI 사진 유사도 매칭 (V1은 위치+메타 후보 축소 + 수동 비교)
- 돌봄팀 정식 2단계(수습→정식 승인)·코디네이터 선출·교체
- 구조 요청·병원 이동·임시 보호 요청 (법정 신고 게이트 필요)
- 프로필 병합 실행 UI (V1은 라벨 축적만, merged 전이는 운영 수동)
- 급식소 배경 경고·블러 옵션
- 공통 handles 테이블 (V1은 RPC 이중 검사)

## 2. 기능 요구사항

| FR | 내용 | 우선순위 |
|---|---|---|
| CA-01 | 발견 탭 세그먼트: 기존(펫·챌린지) \| 주변 길동물(지도+카드) | High |
| CA-02 | 지도: react-native-maps + 흐린 원(Circle)만 — Marker 금지, Sightings 집계 기반 | High |
| CA-03 | 주변 카드: 이름·거리 버킷·마지막 목격·Contributors N·오늘 밥/물 상태 | High |
| CA-04 | 신규 등록 플로우: 사진→최소 정보→**사전 중복 비교(미검토 시 등록 거부)**→등록 | High |
| CA-05 | "같은 동물이에요" → 목격 기록으로 분기 + duplicate 라벨 축적 (자동 병합 금지) | High |
| CA-06 | "이 아이 맞아요": 목격+밥/물 확인+(선택)일상을 단일 흐름·단일 RPC로 | High |
| CA-07 | 길동물 프로필: 헤더(@handle·First Discoverer·Contributors·기록 N) + 일상\|돌봄\|정보 3탭 | High |
| CA-08 | Care Log: 오늘의 밥/물/목격/약 보드 + 상태 기반 중복 안내(임계 90분, 경고 후 허용) | High |
| CA-09 | Wiki식 정보 수정: 제안→타 Contributor 승인→반영, 자기 승인 금지 | Medium |
| CA-10 | Contributors 자동 등재 + trusted 승격(기록 횟수·기간), 14~18세 승격 제외 | Medium |
| CA-11 | 위치 3단계 권한(§12.1): 일반=흐린 원 / 발견자 본인=자기 기록 위치 / trusted=활동 영역 | High |
| CA-12 | 신고: community_animal 대상 추가, T1(location_exposed·poison_trap) → suspended 킬스위치 | High |
| CA-13 | posts 폴리모픽 주체 선반영(subject_type/subject_id + backfill), 홈·For You pet 필터 무회귀 | High |
| CA-14 | 위치 동의: consents location·location_third_party 개방(설정 필터 해제) + 세그먼트 진입 시 설명 시트 | High |
| CA-15 | 강아지 등록 시 지자체 신고 안내 필수 단계 (건너뛰기 불가) | Medium |
| CA-16 | 오프라인 기록: 멱등키+큐 패턴으로 목격·돌봄 기록 | Medium |
| CA-17 | 길동물 일상 게시물의 좋아요·댓글·신고 (posts 재사용 — 기존 컴포넌트) | Medium |
| CA-18 | 계측: animal_registered·sighting_confirmed·care_logged·info_edit_proposed 등 태소노미 확장 | Medium |

## 3. 아키텍처 결정 (Design에 상세)

1. **community_animals 별도 모델** — pets 수용 배제 근거: owner≥1 불변식(0012)·탈퇴 시 삭제(0004)·is_guardian 23곳·enum 전이 가드·루틴 자동 시드·XP 축 분리 원칙
2. **posts 폴리모픽 선반영** — subject_type/subject_id + 기존 행 backfill. 홈·For You·팔로잉은 `subject_type='pet'` 명시 필터로 기존 동작 완전 불변. V2는 필터 개방으로 통합
3. **follows 확장 경로 명문화** — V2에 `(follower_pet_id, target_type, target_id)` 확장 + backfill. 팔로우 주체는 v2.0 규약(pet) 유지
4. **위치 3계층 저장** — 정확 좌표 분리 테이블(RLS 잠금·PostgREST 비노출) / 서버 트리거 스냅 그리드 / 공개 집계 뷰. 클라이언트는 원좌표를 RPC 인자로만 전달
5. **Care Log는 routine 엔진 재사용 안 함** — routine_logs의 슬롯 유니크(중복 차단)와 Care Log(다중 기록 축적)는 의미론이 반대. 멱등키+오프라인 큐 **패턴만** 복제. XP·포인트 미적립(점수 축 분리)
6. **권한 함수 신설** — is_caretaker()·is_trusted_contributor(). is_guardian() 및 pets 불변식과 완전 비간섭(pgTAP 회귀 고정)
7. **서비스 API 경계** — 주체를 `{type: 'pet'|'community_animal', id}` subjectRef로 받는 시그니처(petId 명시 인자 원칙의 일반화)

## 4. 완료 기준 (Phase별 — 실행 근거 기반)

| Phase | 완료 기준 |
|---|---|
| P0 문서 (본 사이클) | PRD v2.1 개정 + plan/design 리뷰 통과, v1.1 §10~12 승계 대조표 |
| P1 스키마 코어 | 0026+pgTAP 17 green: **일반 사용자 원좌표 select 0건** · is_guardian 비간섭 · 홈/For You pet 필터 무회귀(pgTAP 10·14 재실행) · register/confirm 멱등 |
| P2 스키마 확장 | pgTAP 18 green: 급식 임계 soft 에러·자기 승인 금지·suspended 마스킹·신고 훅 |
| P3 서비스 | vitest green (Result 규약·throw 0·오프라인 큐 통합) |
| P4-a 지도 스파이크 | ✅ react-native-maps 1.20.1 리빌드 후 iOS 시뮬 렌더 확인 — 반경 버킷별 `Circle` 3개, `Marker` 0개(컴포넌트에 아예 없다), 폴백 불필요 |
| P4-b UI | ✅ Maestro 10~13 green — 등록→사전 비교→같아요 합류(새 프로필 0건, 목격 +1) / 급식 중복 안내(차단 아님) / 프로필 3탭 + 돌봄 기록 / 등록 완주(지자체 안내 필수 단계) / Wiki 제안·승인 |
| V1.1 개인 관리 면 | ✅ 0031(별명·피드 잠금) + pgTAP 21 + vitest 3 + 흐름 14 — 별명 즉시 반영·공용 이름 불변·"내가 돌보는 아이들" 실기 green. 원격 양쪽 적용 완료 |
| P5 마감 | ✅ 0029 care_task 도달 경로 + pgTAP 19·20 + 신고 킬스위치 앱 경로 실기 + iOS E2E 12흐름 green → analysis 재산정(92.0%, 90% 게이트 통과) |

## 5. 출시 게이트 (코드 외 선행 트랙 — 병행, 미충족 시 feature flag off 출시)

| 항목 | 근거 | 상태 |
|---|---|---|
| 위치기반서비스(LBS) 사업자 신고 | 위치정보법 — 목격 기록의 개인위치정보 해당 여부는 OQ-3 | ⏳ |
| 파일럿 지역 확정 | PRD §27.3 | ⏳ |
| 지자체·NGO/보호소 MOU 2~3건 | PRD §27.3, OQ-6 | ⏳ |
| 위치 보호 QA(역산·유출 시나리오) | PRD §12 | P5에서 코드측 준비 |
| 위치 접근 로그 보존 기간 법적 근거 | OQ-9 | ⏳ |

## 6. 리스크

| 리스크 | 완화 |
|---|---|
| 위치 유출(포획·학대 유인) | 원좌표 분리 테이블+비노출, 서버 스냅, 공개 금지 필드는 스키마에 부재, 신고 T1→즉시 suspended, pgTAP 필수 테스트 |
| 중복 오병합(비가역) | 자동 병합 전면 금지, 라벨 축적만, merged는 수동 |
| react-native-maps 리빌드·API 키 | P4-a 스파이크 분리 + 폴백(카드 리스트) |
| 의료 판단 오인 | 문구 고정("필요하지 않을 수 있어요"), 차단 없음 |
| 기록 스팸·허위 | check_rate_limit 전 RPC 적용, Contributor 기반 Wiki 승인, 신고 |
| LBS 법무 | 출시 게이트 분리, consents 스키마 재사용으로 동의 근거 확보 |
