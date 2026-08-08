# PDCA Archive — 2026-08

완료된 PDCA 사이클의 문서 보관소입니다. 각 폴더는 Plan → Design → Analysis → Report 4종 문서를 포함합니다.

| Feature | Match Rate | Iterations | 기간 | 문서 |
|---|:---:|:---:|---|---|
| [lobit-landing](lobit-landing/) | **96.1%** | 2 | 2026-08-07 ~ 2026-08-08 | [plan](lobit-landing/lobit-landing.plan.md) · [design](lobit-landing/lobit-landing.design.md) · [analysis](lobit-landing/lobit-landing.analysis.md) · [report](lobit-landing/lobit-landing.report.md) |

---

## lobit-landing

**LoBit 앱 다운로드 랜딩 페이지** — Figma `RMwjucJ1ldvC6rRKnr4iW6` node `99:3` 기준 웜 에디토리얼 디자인의 정적 웹 구현.

- **산출물**: `lobit_landing_web/` (index·support·legal HTML + styles.css + app.js, 3,032 LOC) · Figma 5개 페이지(Desktop·Mobile·Motion·Components·Tokens)
- **Match Rate 추이**: 60.3% → (Act-1) 95.0% → (Act-2) **96.1%**
- **핵심 성과**: 앱 화면 5종을 PNG가 아닌 HTML/CSS 실물 UI(container query + cqw)로 구현 · anime.js v4 모션 9종 · PRD §20.2 기부 표현 위반 1건 발견·교정(코드 + Figma 원본 동시)
- **배포 전 잔여**: 스토어 실링크 4곳, Placeholder 실데이터, 계측 SDK 연동, Lighthouse 실측, 법적 문서 법무 검토

> 관련 기능 `lobit`(게이트 1 앱 본체)은 별도 사이클로 진행 중이며 아카이브 대상이 아닙니다.
