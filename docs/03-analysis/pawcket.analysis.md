# Pawcket Analysis Report

> **Analysis Type**: Gap Analysis (PDCA Check)
>
> **Project**: Pawcket
> **Version**: 0.1.0 (pre-release)
> **Date**: 2026-08-13 (v2.0.0 — baseline 리셋)
> **Design Doc**: [pawcket.design.md](../02-design/features/pawcket.design.md) (v2.0)
> **Plan Doc**: [pawcket.plan.md](../01-plan/features/pawcket.plan.md) (v2.0)
> **Overall Match Rate**: **미산정** — Animal SNS 전환(P1~P7) 진행 중, 첫 산정은 P2 완료 후

---

## Baseline 리셋 안내

게이트 1 구조에 대한 Gap 분석(v0.1~v0.9, 최종 **85.1%**)은
[archive/pawcket.analysis-v0.9-gate1-final.md](../archive/pawcket.analysis-v0.9-gate1-final.md)로 보존했다.
제품이 Animal SNS(PRD v2.0)로 전환되어 분모(체크리스트)가 바뀌므로 Match Rate를 리셋한다 —
숫자의 연속 비교는 무의미하며, v0.9의 수치를 새 구조의 달성도로 인용하지 않는다.

**승계 원칙** (v0.3의 교훈 유지):
- **코드가 있다는 것은 ✅의 근거가 아니다** — 판정은 실행 근거(테스트·E2E·실기기) 기준.
- 게이트 1에서 검증 완료된 기존 구현(로그인·미션 엔진·오프라인 큐·EXIF 등)도 전환 후 재검증 전까지 ⚠️로 시작한다 — 주체 전환(P1·P2)이 해당 경로를 건드리기 때문이다.
- 산식 동일: `(✅ + ⚠️×0.5) / 전체`.

**새 체크리스트 구성(예정)**: Plan v2.0 FR-01~28 + Design v2.0 §3(0013~0020)·§4(API)·§5(화면)·§8(테스트) — 첫 산정(P2 완료 후)에서 항목을 확정한다.

**게이트 1에서 이월된 미해결 차단 항목** (전환과 무관하게 잔존):
1. 푸시 실발송 — FCM 미연동, `cron.schedule` 0건 (구 🔴#4)
2. Kakao·Google 로그인 — 코드 완료, 콘솔 키 배선·실기기 검증 잔여 (구 🔴#6)
3. PostHog·Sentry 키 미배선 — 계측·crash-free 실수집 0건 (구 🔴#7·#8)
4. CI EXIF 스텝 — edge_runtime 설정으로 `db` 잡 실패 중 (`main` 라우터 또는 `[functions.*]` 선언 필요)

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 2.0.0 | 2026-08-13 | Baseline 리셋 — Animal SNS 전환(PRD·Plan·Design v2.0)에 따라 게이트 1 분석(v0.9, 85.1%)을 아카이브하고 새 체크리스트 기준으로 재시작. 첫 산정은 P2 완료 후 | 메인 세션 |
