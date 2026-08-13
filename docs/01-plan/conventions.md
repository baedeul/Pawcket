# Pawcket Coding Conventions

> Design 문서 §10에서 분리. 모든 PR은 이 규칙을 따른다.

## 네이밍

| 대상 | 규칙 | 예시 |
|---|---|---|
| React 컴포넌트 파일 | PascalCase.tsx | `RoutineCard.tsx` |
| 유틸/서비스/훅 파일 | kebab-case.ts | `routine-service.ts`, `use-routines.ts` |
| 폴더 | kebab-case | `features/pet-profile/` |
| 함수 | camelCase | `slotKeyFor()` |
| 상수 | UPPER_SNAKE_CASE | `MEMORIAL_UNDO_WINDOW_DAYS` |
| 타입/인터페이스 | PascalCase | `PetStatus`, `AppError` |
| DB 테이블·컬럼 | snake_case | `routine_logs.slot_date` |
| 계측 이벤트 | snake_case `대상_행동` | `routine_completed` |

## 레이어 규칙 (Dynamic — ESLint boundary로 강제 예정)

```
Presentation(features/*/screens,components) → Application(features/*/services, services/) → Domain(domain/) ← Infrastructure(lib/)
```

- `src/domain/`은 **어떤 외부 패키지도 import하지 않는다** (supabase-js 금지, react 금지).
- 컴포넌트에서 `lib/supabase` 직접 import 금지 — 반드시 서비스 경유.
- 서비스는 throw하지 않고 `Result<T, AppError>`를 반환한다. throw는 `lib/` 내부에서만 허용.

## Import 순서

1. 외부 라이브러리 → 2. 절대 경로(`@/`) → 3. 상대 경로 → 4. `import type` → 5. 스타일

## 환경 변수

| 접두사 | 범위 |
|---|---|
| `EXPO_PUBLIC_*` | 클라이언트 노출 허용값만 (URL, anon key, PostHog key) |
| 무접두사 | 서버 전용 (service role, Sentry auth 등) — 클라이언트 번들 유입 시 CI 실패 처리 예정 |

## DB 마이그레이션

- `supabase/migrations/` 번호순, 롤백 불가 전제로 forward-only 작성.
- 모든 신규 테이블은 같은 마이그레이션 안에서 RLS enable + 정책까지 작성한다 (RLS 없는 테이블 금지).
- 상태 변경(수명주기·신고 처리)은 트리거/RPC로만 — 자유 UPDATE를 정책으로 차단.

## 계측

- 기능 코드와 이벤트 발행은 같은 PR에서 작성한다. 이벤트 목록: Design §10 태소노미.

## v2.0 Animal SNS 추가 규칙 (Act-1 — Plan §7.2)

### 활성 펫 컨텍스트
- 소셜 행동(게시·팔로우·좋아요·댓글·챌린지 참가)의 표시 주체는 활성 펫이다.
- **서비스 계층 함수는 petId를 명시 인자로 받는다** — `active-pet-context`를 서비스에서
  직접 import하지 않는다(테스트 용이성). 화면이 컨텍스트에서 꺼내 전달한다.

### 펫 handle
- 형식 `^[a-z0-9_.]{3,30}$` — 서버(0013 check 제약)와 `domain/pet-handle.ts`가 동일 규칙을
  이중으로 강제한다. 변경 시 양쪽 동시 수정.
- `pets.handle`은 독립 네임스페이스다. `profiles.handle`은 내부용 — 공개 URL(`/@handle`)은
  펫만 해석한다.

### 신규 에러 코드 (Design §6.1)
`HANDLE_TAKEN` · `CHALLENGE_CLOSED` · `VIDEO_REJECTED` — 서버 hint/EF 본문 ↔
`domain/result.ts` SERVER_CODES 매핑을 함께 갱신한다.

### 태소노미 v2
관계 형성 퍼널(`pet_created → post_created → first_reaction_received → follow_created →
challenge_joined → D7 재방문)이 핵심 KPI의 분자다 — 신규 소셜 기능은 반드시 퍼널 이벤트를
같은 PR에서 발행한다. 전체 목록: Design §10.
