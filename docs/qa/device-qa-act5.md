# 실기 QA 체크리스트 — Act-5 (preview 빌드)

> **대상 빌드**: EAS preview — iOS `592a1baa`(Ad Hoc) · Android `037c0b34` (2026-08-15)
> **환경**: preview Supabase(`yuowtahjkfzqhcgqluoi`) + 계측 키 실물 포함 (preflight 7종 통과 빌드)
> **목적**: 시뮬레이터 E2E가 못 덮는 4개 영역의 실행 근거 확보 → ⚠️ 항목 일괄 전환
>
> **설치**: iOS는 Ad Hoc — 기기 UDID가 프로비저닝에 등록돼 있어야 한다
> (미등록이면 `eas device:create` 후 재빌드). TestFlight 배포가 필요하면
> production 프로필 빌드 + `eas submit -p ios` (App Store Connect 인증 필요).

## A. 소셜 로그인 (FR-01, 🔴#11 잔여)

- [ ] A-1 Kakao 로그인 — 버튼 노출(키 포함 빌드) → 카카오 앱/웹 → 세션 성립 → 홈 진입
- [ ] A-2 Google 로그인 — iOS URL 스킴 동작 → 세션 성립
- [ ] A-3 Apple 로그인 회귀 + **revoke 후 재로그인** (Apple 설정 → Apple로 로그인 → 사용 중단)
- [ ] A-4 로그아웃 → 다른 계정 로그인 시 이전 계정 데이터 미노출 (identify/reset 검증)

## B. 영상 업로드 (FR-24, E-8·9 잔여)

- [ ] B-1 갤러리 영상(60초 이하) 업로드 → 재인코딩 → 숏폼 탭 재생
- [ ] B-2 61초+ 영상 → `VIDEO_REJECTED` 안내
- [ ] B-3 위치 정보 포함 영상(카메라 GPS on) → 업로드 후 저장본에 위치 메타 부재
      (og-card 공유 → 다운로드 → exiftool 확인이 가장 확실)
- [ ] B-4 업로드 직후 홈 For You에 숏폼 미혼입 (0022 회귀)

## C. Universal Link (FR-25, 🔴#7 실기 검증)

- [ ] C-1 사파리에서 `https://pawcketapp.com/@pawcket_daily` → 미리보기(OG) 정상
- [ ] C-2 같은 링크를 메모 앱에서 길게 눌러 → "Pawcket에서 열기" 노출 → 앱이 열린다
      (안 되면: 설치 직후 AASA 캐시 지연 — 기기 재부팅 또는 하루 대기 후 재시도)
- [ ] C-3 게시물 링크 `/p/{id}` → 앱 진입
- [ ] C-4 Android: 같은 링크 → 앱 선택지에 Pawcket 노출 (assetlinks 검증)

## D. 초대 딥링크 (FR-28 잔여 ⚠️)

- [ ] D-1 기기 A: 프로필 → "친구 초대하기" → 공유 시트에 `?invite=코드` 링크
- [ ] D-2 기기 B(신규 계정): 링크 클릭 → 가입 → 펫 등록 완료 직후
      "🐾 친구가 되었어요!" Alert → 양쪽 프로필 팔로워 +1
- [ ] D-3 기기 A가 자기 링크 클릭 → 아무 일도 없음 (INVITE_SELF 무시)

## E. 계측·안정성 (실기 확인)

- [ ] E-1 PostHog Activity에 실기 이벤트 유입 + **공통 속성 3종**(pet_id·app_version·locale) 부착 확인
- [ ] E-2 Sentry: 크래시 0 유지 (세션 종료 후 대시보드)
- [ ] E-3 전역 펫 스위처 — 다두 계정에서 전환 → 홈 "○○(으)로 활동 중" 즉시 반영

## 1차 수행 결과 (2026-08-16 — 시뮬레이터+로컬 대행, Claude)

물리 기기·실계정이 필요한 항목을 제외한 전 항목을 시뮬레이터(iPhone 17 Pro)와
로컬·원격 인프라로 대행 수행했다. 기기 필요 항목은 사유와 함께 미수행으로 남긴다.

| 항목 | 결과 | 근거 |
|---|---|---|
| A-1~A-4 소셜 로그인 | ⏸ 미수행 | 실계정 자격 증명 필요(자동화 불가) + dev-client는 소셜 플러그인 미포함 빌드 |
| B-1~B-4 영상 업로드 | ⏸ 미수행 | 이 머신 storage-api 부팅 불가 — preview 빌드 실기 필요 |
| C-1 OG 미리보기 | ❌ **결함 발견** | **Supabase가 EF의 text/html을 text/plain으로 강제 재작성**(플랫폼 정책, Pro+커스텀 도메인만 예외). Safari가 소스 텍스트를 표시하고 딥링크 리다이렉트 스크립트 미실행 — **첫 배포부터 결함**(기존 검증이 status·본문만 확인). 수정 방향: HTML 렌더를 Vercel(랜딩) API 함수로 이전 |
| C-2/C-3 universal link | ⚠️ 시뮬레이터 미성립 | 앱 대신 Safari로 열림 — 앱 설치 시점 SWC 캐시 가능성. 실기(재설치 후) 재확인 필요 |
| D-1~D-3 초대 딥링크 | ✅ (시뮬레이터) | 링크 수신→클레임→**상호 팔로우 DB 2행**→"친구가 되었어요!" Alert 실행 확인. 자기 초대 차단은 pgTAP 15-⑧. '가입 직후 클레임' 타이밍 변형만 실기 잔여 |
| E-1 공통 속성 | ✅ | PostHog 실이벤트에 **app_version 0.1.0·env development·locale ko-KR·pet_id(전환 반영)** 4종 부착 + Identify 수신 확인 |
| E-2 Sentry | ✅ | 세션 크래시 0 |
| E-3 스위처 전환 | ✅ | 시트→두부 전환→"두부(으)로 활동 중" 반영 (Maestro qa-switcher + 스크린샷). 발견 결함 1건 수정: 시트 backdrop의 접근성 병합(accessible=false) |

## 기록 규칙

각 항목 통과 시 체크 + 특이사항을 이 파일에 남긴다. 실패 항목은 재현 절차와 함께
`docs/03-analysis/pawcket.analysis.md` Act-5 섹션으로 옮겨 ❌/⚠️ 판정 근거로 쓴다.
