#!/usr/bin/env python3
"""pawcket_landing_web에서 법적 문서 전용 정적 사이트(L-0)를 조립한다.

랜딩 본체(index.html)는 아직 미출시 앱의 스토어 다운로드 CTA를 포함하므로 제외하고,
스토어 제출에 필요한 문서 4종 + 고객지원 페이지만 담은 사이트를 만든다.
"""
import re
import shutil
import sys
from pathlib import Path

SRC = Path("/Volumes/DevSSD/dev/lobit/pawcket_landing_web")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "./pawcket-legal").resolve()

# canonical 기준 주소. 2026-08-11 pawcketapp.com을 구매해 여기로 옮겼다 —
# Vercel 프로젝트에 도메인을 붙인 뒤 다시 빌드·배포하면 canonical이 따라간다.
# 도메인 연결 전에 배포해야 한다면 두 번째 인자로 *.vercel.app 별칭을 넘길 것.
BASE_URL = sys.argv[2] if len(sys.argv) > 2 else "https://pawcketapp.com"
SOURCE_BASE = "https://pawcketapp.com"

COPY = [
    "privacy.html",
    "terms.html",
    "location-terms.html",
    "account-deletion.html",
    "support.html",
    "styles.css",
    "app.js",
]

CARDS = [
    ("privacy.html", "개인정보 처리방침",
     "수집 항목·처리 목적·보유 기간·위탁·정보주체 권리를 안내합니다."),
    ("terms.html", "서비스 이용약관",
     "회원 가입, 콘텐츠, 유료 서비스, 지역 돌봄 특칙 등 이용 조건입니다."),
    ("location-terms.html", "위치기반서비스 이용약관",
     "지역 돌봄 기능의 개인위치정보 처리와 이용자 권리를 다룹니다. 해당 기능 개시 시점에 시행됩니다."),
    ("account-deletion.html", "계정 및 데이터 삭제",
     "앱 내 삭제 경로와 웹 요청 방법, 삭제·보관되는 데이터를 안내합니다."),
]

HUB_CSS = """
/* legal index hub */
.legal-index { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 12px; }
.legal-index-card { display: block; padding: 18px 20px; border: 1px solid var(--line, #e6e1d8);
  border-radius: 14px; text-decoration: none; transition: border-color .18s ease, transform .18s ease; }
.legal-index-card:hover { border-color: var(--ink, #23201c); transform: translateY(-2px); }
.legal-index-card strong { display: block; font-size: 17px; margin-bottom: 4px; color: var(--ink, #23201c); }
.legal-index-card span { display: block; font-size: 14px; line-height: 1.6; color: var(--ink-3, #6b645a); }
"""

VERCEL_JSON = '{\n  "cleanUrls": true,\n  "trailingSlash": false\n}\n'


def build() -> None:
    # .vercel(프로젝트 링크)과 .env.local은 남긴다 — 지우면 다음 배포가 엉뚱한 프로젝트로 간다
    OUT.mkdir(parents=True, exist_ok=True)
    for stale in OUT.iterdir():
        if stale.name.startswith("."):
            continue
        shutil.rmtree(stale) if stale.is_dir() else stale.unlink()
    for name in COPY:
        shutil.copy2(SRC / name, OUT / name)

    shell = (SRC / "privacy.html").read_text()
    head = shell[shell.index("<!DOCTYPE html>"):shell.index("<main>")]
    tail = shell[shell.index("</main>") + len("</main>"):]
    head = (head
            .replace("<title>개인정보 처리방침 — Pawcket</title>",
                     "<title>Pawcket 법적 고지 — 처리방침·약관·계정 삭제</title>")
            .replace("Pawcket 개인정보 처리방침. 처리 목적·항목·보유기간·위탁·정보주체 권리 안내.",
                     "Pawcket의 개인정보 처리방침, 서비스 이용약관, 위치기반서비스 약관, 계정 삭제 안내 모음.")
            .replace("https://pawcketapp.com/privacy.html", "https://pawcketapp.com/"))

    items = "\n".join(
        f'          <li><a class="legal-index-card" href="{href}">\n'
        f"            <strong>{title}</strong>\n"
        f"            <span>{desc}</span>\n"
        f"          </a></li>"
        for href, title, desc in CARDS
    )
    body = f"""<main>
    <section class="subpage-head">
      <div class="container">
        <p class="pill">LEGAL</p>
        <h1 class="feature-title">법적 고지</h1>
        <p class="subpage-sub">Pawcket 서비스에 적용되는 약관과 개인정보 처리 기준입니다.</p>
      </div>
    </section>

    <div class="container">
      <article class="legal-doc">
        <span class="legal-draft">DRAFT · 정식 시행 전 법무 검토 예정</span>
        <ul class="legal-index">
{items}
        </ul>
        <div class="legal-meta">
          개인정보처리자: BAE DEUL · 문의: <a href="mailto:privacy@pawcketapp.com">privacy@pawcketapp.com</a><br />
          최종 수정일: 2026-08-09
        </div>
      </article>
    </div>
  </main>"""
    (OUT / "index.html").write_text(head + body + tail)

    css = OUT / "styles.css"
    css.write_text(css.read_text() + HUB_CSS)

    for page in OUT.glob("*.html"):
        text = page.read_text()
        # 마케팅 랜딩이 이 사이트에 없으므로 홈 링크는 법적 고지 허브로 돌린다
        text = text.replace('href="index.html"', 'href="/"')
        # canonical은 실제 서비스 중인 주소를 가리켜야 한다 (.html은 cleanUrls로 제거)
        text = text.replace(f'{SOURCE_BASE}/index.html', f"{BASE_URL}/")
        text = text.replace(f"{SOURCE_BASE}/", f"{BASE_URL}/")
        text = re.sub(
            r'(<link rel="canonical" href="[^"]*?)\.html(")',
            r"\1\2",
            text,
        )
        page.write_text(text)

    (OUT / "vercel.json").write_text(VERCEL_JSON)
    print(f"built → {OUT}")
    for f in sorted(OUT.iterdir()):
        print(f"  {f.name:24} {f.stat().st_size:>7,}B")


if __name__ == "__main__":
    build()
