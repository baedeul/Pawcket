/* ═══════════════════════════════════════════════════════
   Pawcket 랜딩 — anime.js v4 모션 레이어 (Figma 99:3 기준)
   원칙: transform·opacity만 / 절제된 에디토리얼 모션 /
        prefers-reduced-motion에서 무한 모션 전면 제거
   ═══════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var docEl = document.documentElement;

  // anime.js 미로드 시 숨김 해제 후 종료 (콘텐츠 우선)
  if (!window.anime || typeof window.anime.animate !== 'function') {
    docEl.classList.remove('anim');
    return;
  }

  var animate = anime.animate;
  var createTimeline = anime.createTimeline;
  var stagger = anime.stagger;

  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var ANIM = docEl.classList.contains('anim') && !REDUCED;

  // 탭이 백그라운드로 가면 모든 루프를 정지한다 (배터리·CPU 절약)
  if (anime.engine) anime.engine.pauseOnDocumentHidden = true;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ───────── 루프 애니메이션은 화면에 보일 때만 재생 ───────── */
  var loopObserver = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      (entry.target.__loops || []).forEach(function (l) {
        entry.isIntersecting ? l.play() : l.pause();
      });
    });
  }, { rootMargin: '80px' });

  function registerLoops(el, loops) {
    el.__loops = (el.__loops || []).concat(loops);
    loopObserver.observe(el);
  }

  /* ═══════════════ 카운트업 ═══════════════ */
  function formatCount(el, v) {
    var decimals = parseInt(el.getAttribute('data-decimals') || '0', 10);
    var prefix = el.getAttribute('data-prefix') || '';
    var suffix = el.getAttribute('data-suffix') || '';
    var num = decimals > 0
      ? v.toFixed(decimals)
      : (el.getAttribute('data-format') === 'comma'
        ? Math.round(v).toLocaleString('ko-KR')
        : String(Math.round(v)));
    el.textContent = prefix + num + suffix;
  }

  function countUp(el) {
    if (el.__counted) return;
    el.__counted = true;
    var target = parseFloat(el.getAttribute('data-count'));
    if (!ANIM) { formatCount(el, target); return; }
    var obj = { v: 0 };
    animate(obj, {
      v: target,
      duration: 1800,
      ease: 'outExpo',
      onUpdate: function () { formatCount(el, obj.v); },
      onComplete: function () { formatCount(el, target); }
    });
  }

  /* ═══════════════ 히어로 인트로 ═══════════════ */
  function splitLines() {
    var chars = [];
    $$('#heroTitle .line').forEach(function (line) {
      var frag = document.createDocumentFragment();
      // childNodes는 라이브 컬렉션 — 스냅샷 순회 (노드 이동 시 건너뜀 방지)
      Array.prototype.slice.call(line.childNodes).forEach(function (node) {
        if (node.nodeType === Node.TEXT_NODE) {
          // 어절 단위로 감싸 keep-all 줄바꿈을 유지한다
          node.textContent.split(' ').forEach(function (word, wi, arr) {
            if (word) {
              var wordSpan = document.createElement('span');
              wordSpan.className = 'word';
              word.split('').forEach(function (ch) {
                var span = document.createElement('span');
                span.className = 'char';
                span.textContent = ch;
                span.style.opacity = '0';
                wordSpan.appendChild(span);
                chars.push(span);
              });
              frag.appendChild(wordSpan);
            }
            if (wi < arr.length - 1) frag.appendChild(document.createTextNode(' '));
          });
        } else {
          node.style.opacity = '0';
          frag.appendChild(node);
          chars.push(node);
        }
      });
      line.textContent = '';
      line.appendChild(frag);
      line.style.opacity = '1';
    });
    return chars;
  }

  function heroIntro() {
    var chars = splitLines();
    var heroCopy = $('.hero-copy');
    var tl = createTimeline({ defaults: { ease: 'outCubic', duration: 700 } });

    tl.add($('.pill', heroCopy), { opacity: [0, 1], translateY: [14, 0], duration: 500 })
      .add(chars, {
        opacity: [0, 1],
        translateY: [18, 0],
        duration: 620,
        ease: 'outCubic',
        delay: stagger(20)
      }, '-=200')
      .add($('.hero-desc'), { opacity: [0, 1], translateY: [18, 0] }, '-=380')
      .add($('.hero-copy .btn-row'), { opacity: [0, 1], translateY: [16, 0] }, '-=460')
      .add($('.hero-caption'), { opacity: [0, 1] }, '-=420')
      .add($('.hero-photo'), { opacity: [0, 1], scale: [1.04, 1], duration: 1000, ease: 'outQuart' }, 200)
      .add($('#phoneReels'), { opacity: [0, 1], translateY: [70, 0], rotate: [-4, -2], duration: 850, ease: 'outQuart' }, '-=550')
      .add($('#phoneToday'), { opacity: [0, 1], translateY: [80, 0], rotate: [5, 3], duration: 850, ease: 'outQuart' }, '-=650')
      .add($('#heroNote'), {
        opacity: [0, 1], translateY: [16, 0], duration: 600,
        onBegin: function () { $$('#heroNote [data-count]').forEach(countUp); }
      }, '-=350')
      .add($('.principle'), { opacity: [0, 1], duration: 600 }, '-=250');

    tl.then(startHeroLoops);
  }

  /* ═══════════════ 히어로 상시 루프 (폰 부유) ═══════════════ */
  function startHeroLoops() {
    // 설계 §5 HERO FLOAT: translateY ±10~12 · rotate ±1° · 5~6s · inOutSine
    // · loop+alternate · 보조 폰은 반대 방향, 위상차 1.2s
    // rotate는 CSS 정적 각도(main -2° / sub 3°)를 기준으로 ±1° 진동시킨다.
    var loops = [
      animate('#phoneReels', {
        translateY: [0, -11],
        rotate: [-3, -1],
        duration: 5600,
        ease: 'inOutSine',
        loop: true, alternate: true
      }),
      animate('#phoneToday', {
        translateY: [0, 11],
        rotate: [4, 2],
        duration: 5200,
        delay: 1200,
        ease: 'inOutSine',
        loop: true, alternate: true
      })
    ];
    registerLoops($('.hero'), loops);
  }

  /* ═══════════════ 스크롤 리빌 ═══════════════ */
  function initReveals() {
    var targets = $$('[data-reveal]').filter(function (el) {
      return !el.closest('.hero');
    });
    var io = new IntersectionObserver(function (entries) {
      entries.filter(function (e) { return e.isIntersecting; }).forEach(function (entry, i) {
        io.unobserve(entry.target);
        animate(entry.target, {
          opacity: [0, 1],
          translateY: [28, 0],
          duration: 720,
          delay: i * 80,
          ease: 'outCubic'
        });
        $$('[data-count]', entry.target).forEach(countUp);
        if (entry.target.id === 'reelStrip' || entry.target.classList.contains('reels-visual')) {
          // 설계 §5 REEL BEAT: y 6→0 · 180ms · stagger 190ms (hard-cut 느낌)
          animate($$('.reel-strip figure'), {
            opacity: [0, 1],
            translateY: [6, 0],
            duration: 180,
            ease: 'outQuad',
            delay: stagger(190)
          });
        }
      });
    }, { threshold: 0.16, rootMargin: '0px 0px -40px' });
    targets.forEach(function (el) { io.observe(el); });
  }

  /* ═══════════════ 마스코트 IDLE ═══════════════ */
  // 설계 §5 MASCOT IDLE: scale 1↔1.03 · rotate ±2° · 4~5s loop (미세하게만).
  // 신규 디자인(99:3)에서 마스코트 역할은 Final CTA의 강아지·고양이 실사진
  // 카드가 대신하므로 그 두 카드를 대상으로 한다(설계 §4-12와 동일 역할).
  function initMascotIdle() {
    var mascots = $$('[data-mascot]');
    if (!mascots.length) return;
    var loops = mascots.map(function (el, i) {
      return animate(el, {
        scale: [1, 1.03],
        rotate: i === 0 ? [-2, 2] : [2, -2],
        duration: i === 0 ? 4500 : 5000,
        delay: i * 900,
        ease: 'inOutSine',
        loop: true, alternate: true
      });
    });
    registerLoops(mascots[0].closest('.cta-visual') || mascots[0].parentElement, loops);
  }

  /* ═══════════════ 위치 보호 서클 펄스 ═══════════════ */
  function initZonePulse() {
    var zone = $('#zoneCircle');
    if (!zone) return;
    var loops = $$('.ring', zone).map(function (ring, i) {
      return animate(ring, {
        scale: [0.6, 1.4],
        opacity: [0.8, 0],
        duration: 2200,
        delay: i * 1100,
        loop: true,
        ease: 'outQuad'
      });
    });
    registerLoops(zone, loops);
  }

  /* ═══════════════ 캐러셀 ═══════════════ */
  function initCarousel() {
    var track = $('#carTrack');

    // 섹션의 실제 앱 화면을 복제해 슬라이드에 채운다 (마크업 중복 방지)
    $$('.car-slide[data-clone]', track).forEach(function (slide) {
      var src = document.getElementById(slide.getAttribute('data-clone'));
      if (!src) return;
      var clone = src.cloneNode(true);
      clone.removeAttribute('id');
      clone.removeAttribute('style');
      clone.className = 'phone';
      $$('[id]', clone).forEach(function (n) { n.removeAttribute('id'); });
      slide.insertBefore(clone, slide.firstChild);
    });

    var slides = $$('.car-slide', track);
    var dotsWrap = $('#carDots');
    var state = { x: 0 };
    var index = 0;
    var step = 244;
    var settle = null;

    function measure() {
      if (slides.length > 1) step = slides[1].offsetLeft - slides[0].offsetLeft;
    }
    function applyX() { track.style.transform = 'translateX(' + state.x + 'px)'; }

    slides.forEach(function (slide, i) {
      var dot = document.createElement('button');
      dot.className = 'car-dot';
      dot.setAttribute('data-analytics', 'carousel_interact');
      dot.setAttribute('data-method', 'dot');
      dot.setAttribute('role', 'tab');
      dot.setAttribute('aria-label', (i + 1) + '번 스크린샷: ' + slide.getAttribute('data-title'));
      dot.addEventListener('click', function () { goTo(i); });
      dotsWrap.appendChild(dot);
    });
    var dots = $$('.car-dot', dotsWrap);

    function setActive(i) {
      index = i;
      dots.forEach(function (d, j) { d.classList.toggle('active', j === i); });
      // 중앙 1 / 인접 0.91 / 외곽 0.82 — 3단 스케일
      slides.forEach(function (s, j) {
        var d = Math.abs(j - i);
        s.classList.toggle('active', d === 0);
        s.classList.toggle('near', d === 1);
        s.classList.toggle('far', d >= 2);
      });
    }

    function goTo(i, fast) {
      i = Math.max(0, Math.min(slides.length - 1, i));
      setActive(i);
      if (settle) settle.pause();
      var target = -i * step;
      if (!ANIM || fast) { state.x = target; applyX(); return; }
      settle = animate(state, { x: target, duration: 750, ease: 'outExpo', onUpdate: applyX });
    }

    $('#carPrev').addEventListener('click', function () { goTo(index - 1); });
    $('#carNext').addEventListener('click', function () { goTo(index + 1); });

    var dragging = false, startPointerX = 0, startTrackX = 0, lastX = 0, lastT = 0, velocity = 0;
    track.addEventListener('pointerdown', function (e) {
      dragging = true;
      startPointerX = e.clientX;
      startTrackX = state.x;
      lastX = e.clientX; lastT = performance.now(); velocity = 0;
      if (settle) settle.pause();
      track.classList.add('dragging');
      track.setPointerCapture(e.pointerId);
    });
    track.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var now = performance.now();
      var dt = now - lastT;
      if (dt > 0) velocity = (e.clientX - lastX) / dt;
      lastX = e.clientX; lastT = now;
      state.x = startTrackX + (e.clientX - startPointerX);
      applyX();
    });
    function endDrag() {
      if (!dragging) return;
      dragging = false;
      track.classList.remove('dragging');
      var projected = state.x + velocity * 160;
      goTo(Math.round(-projected / step));
    }
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);

    $('#carousel').addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') goTo(index - 1);
      if (e.key === 'ArrowRight') goTo(index + 1);
    });
    window.addEventListener('resize', function () { measure(); goTo(index, true); });

    measure();
    goTo(2, true); // Reels 중앙 시작
  }

  /* ═══════════════ 드로어 메뉴 ═══════════════ */
  function initDrawer() {
    var btn = $('#menuBtn');
    var drawer = $('#drawer');
    if (!btn || !drawer) return;
    var panel = $('.drawer-panel', drawer);

    function open() {
      drawer.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      if (ANIM) {
        animate($('.drawer-backdrop', drawer), { opacity: [0, 1], duration: 260, ease: 'outQuad' });
        animate(panel, { translateX: ['100%', '0%'], duration: 420, ease: 'outQuart' });
      }
    }
    function close() {
      btn.setAttribute('aria-expanded', 'false');
      if (!ANIM) { drawer.hidden = true; return; }
      animate($('.drawer-backdrop', drawer), { opacity: [1, 0], duration: 220, ease: 'inQuad' });
      animate(panel, {
        translateX: ['0%', '100%'], duration: 300, ease: 'inQuad',
        onComplete: function () { drawer.hidden = true; }
      });
    }
    btn.addEventListener('click', open);
    $$('[data-drawer-close]', drawer).forEach(function (el) { el.addEventListener('click', close); });
    $$('.drawer-group a, .drawer-cta', drawer).forEach(function (a) { a.addEventListener('click', close); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !drawer.hidden) close();
    });
  }

  /* ═══════════════ 서브페이지 탭 (hash 연동) ═══════════════ */
  function initTabs() {
    var bar = $('.tabbar');
    if (!bar) return;
    var btns = $$('.tab-btn', bar);

    function activate(name, updateHash) {
      btns.forEach(function (b) {
        var on = b.getAttribute('data-tab') === name;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      $$('.tab-panel').forEach(function (p) {
        var on = p.id === 'panel-' + name;
        p.hidden = !on;
        if (on && ANIM) animate(p, { opacity: [0, 1], translateY: [14, 0], duration: 420, ease: 'outCubic' });
      });
      if (updateHash) history.replaceState(null, '', '#' + name);
    }

    btns.forEach(function (b) {
      b.addEventListener('click', function () { activate(b.getAttribute('data-tab'), true); });
    });
    // 카드 내 "관련 FAQ 보기" 등 내부 탭 링크
    $$('[data-tab-link]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        activate(a.getAttribute('data-tab-link'), true);
        bar.scrollIntoView({ behavior: ANIM ? 'smooth' : 'auto', block: 'start' });
      });
    });
    // 진입 해시 처리 (support.html#faq 등)
    var hash = location.hash.replace('#', '');
    if (hash && $('#panel-' + hash)) activate(hash, false);
    window.addEventListener('hashchange', function () {
      var h = location.hash.replace('#', '');
      if (h && $('#panel-' + h)) activate(h, false);
    });
  }

  /* ═══════════════ 문의 폼 (Formspree) ═══════════════ */
  // 전송 대상은 support.html의 <form action="…"> 한 곳에서만 관리한다.
  // action이 아직 자리표시자면 Formspree 미개통으로 보고 메일 앱 방식으로 되돌린다.
  var FORM_PLACEHOLDER = 'FORMSPREE_FORM_ID';
  var SUPPORT_EMAIL = 'support@pawcketapp.com';

  function contactSubject(d) {
    return '[Pawcket 문의] ' + d.get('type') + ' — ' + d.get('name');
  }

  function contactMailto(d) {
    var body = '이름: ' + d.get('name')
      + '\n이메일: ' + d.get('email')
      + '\n유형: ' + d.get('type')
      + '\n\n' + d.get('message');
    return 'mailto:' + SUPPORT_EMAIL
      + '?subject=' + encodeURIComponent(contactSubject(d))
      + '&body=' + encodeURIComponent(body);
  }

  function firstError(json) {
    if (json && json.errors && json.errors.length && json.errors[0].message) {
      return json.errors[0].message;
    }
    return '전송에 실패했습니다.';
  }

  function initContact() {
    var form = $('#contactForm');
    if (!form) return;

    var status = $('#contactStatus');
    var btn = form.querySelector('button[type="submit"]');
    var endpoint = form.getAttribute('action') || '';
    var configured = endpoint && endpoint.indexOf(FORM_PLACEHOLDER) === -1;

    function setStatus(msg, kind) {
      if (!status) return;
      status.textContent = msg;
      status.className = 'form-status' + (kind ? ' is-' + kind : '');
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var d = new FormData(form);

      if (!configured) { location.href = contactMailto(d); return; }
      if (d.get('_gotcha')) return; // 봇이 채운 허니팟 — 조용히 무시

      d.set('_subject', contactSubject(d));

      var label = btn.textContent;
      btn.disabled = true;
      btn.textContent = '보내는 중…';
      setStatus('문의를 전송하고 있습니다…');

      fetch(endpoint, {
        method: 'POST',
        body: d,
        headers: { Accept: 'application/json' }
      })
        .then(function (res) {
          return res.json()
            .catch(function () { return {}; })
            .then(function (json) {
              if (!res.ok) {
                var err = new Error(firstError(json));
                err.fromServer = true; // 서버가 알려준 사유는 그대로 보여준다
                throw err;
              }
              return json;
            });
        })
        .then(function () {
          form.reset();
          setStatus('문의가 접수되었습니다. 영업일 기준 1~2일 안에 답변 메일을 보내드릴게요.', 'ok');
        })
        .catch(function (err) {
          // 네트워크 단계 실패는 브라우저 원문 대신 안내 문구로 대체한다
          var reason = (err && err.fromServer && err.message)
            ? err.message
            : '네트워크 문제로 전송하지 못했습니다.';
          setStatus(reason + ' ' + SUPPORT_EMAIL + '으로 직접 보내주시면 동일하게 접수됩니다.', 'error');
        })
        .then(function () {
          btn.disabled = false;
          btn.textContent = label;
        });
    });
  }

  /* ═══════════════ INIT ═══════════════ */
  function init() {
    initDrawer();
    initTabs();
    initContact();
    if ($('#carTrack')) initCarousel();

    if (!ANIM) {
      $$('[data-count]').forEach(countUp);
      return;
    }

    if ($('#heroTitle')) heroIntro();
    initReveals();
    initZonePulse();
    initMascotIdle();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
