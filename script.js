/* ==========================================================================
   script.js  -  PrivacyGuard user interface
   Wires the page to the logic in automata.js (DFA / NFA) and patterns.js
   (scanner, masking, risk, reports). No network access, no storage.
   Sections: 1 helpers  2 navigation  3 scanner  4 results  5 downloads
             6 automata visualizer  7 playground  8 NFA->DFA  9 init
   ========================================================================== */
(function () {
  'use strict';
  const PG = window.PG;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const show = (el, on) => el.classList.toggle('hidden', !on);
  const vis = (ch) => (ch === ' ' ? '␣' : ch); // make spaces visible
  const riskClass = (r) => 'r-' + r.toLowerCase();

  /* ------------------------------------------------------------------
     2. Navigation
     ------------------------------------------------------------------ */
  function goTo(id) {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const menuBtn = $('#menu-btn');
  const navLinks = $('#nav-links');
  menuBtn.addEventListener('click', () => {
    const open = navLinks.classList.toggle('open');
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  $$('#nav-links a').forEach((a) => a.addEventListener('click', () => {
    navLinks.classList.remove('open');
    menuBtn.setAttribute('aria-expanded', 'false');
  }));
  (function scrollSpy() {
    const links = new Map($$('#nav-links a').map((a) => [a.getAttribute('href').slice(1), a]));
    if (!('IntersectionObserver' in window)) return;
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        links.forEach((l) => l.classList.remove('active'));
        const l = links.get(e.target.id);
        if (l) l.classList.add('active');
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    $$('main > section[id]').forEach((s) => obs.observe(s));
  })();
  $('#start-btn').addEventListener('click', () => { goTo('scanner'); setTimeout(() => $('#scan-input').focus({ preventScroll: true }), 500); });
  $('#demo-btn').addEventListener('click', () => goTo('automata'));

  /* ------------------------------------------------------------------
     3. Scanner
     ------------------------------------------------------------------ */
  const input = $('#scan-input');
  const statusEl = $('#scan-status');
  let lastResult = null;
  let lastText = '';
  let customPatterns = [];
  let liveTimer = null;

  const SCENARIOS = {
    1: 'Contact me at student@example.com for further details.',
    2: 'Call me at 9876543210.',
    3: 'My email is student@example.com and my contact number is 9876543210.',
    4: 'Theory of Computation explains finite automata and formal languages.',
    5: 'Call me at 1234567890.',
  };
  const SAMPLE_TEXT =
    'Hi Ravi,\n' +
    'Please send the fee to my card 4111 1111 1111 1111 (fictional test number).\n' +
    'My Aadhaar is 2345 6789 0123 and my PAN is ABCDE1234F.\n' +
    'You can reach me at ravi.kumar@example.com or +91 98765 43210.\n' +
    'The form is here: https://example.com/form?id=123\n' +
    'Order reference 1234567890 is not a phone number.\n' +
    'Regards, Ravi';

  function setStatus(msg, kind) {
    statusEl.textContent = msg || '';
    statusEl.className = 'status' + (kind ? ' ' + kind : '');
  }

  function updateCounters() {
    const t = input.value;
    $('#char-count').textContent = t.length.toLocaleString();
    $('#word-count').textContent = (t.trim() ? t.trim().split(/\s+/).length : 0).toLocaleString();
  }

  function markScenario(n) {
    $$('[data-scenario]').forEach((b) => b.classList.toggle('on', b.dataset.scenario === String(n)));
  }

  function runScan(origin) {
    const text = input.value;
    if (!text.trim()) {
      if (origin !== 'live') setStatus('Please enter or paste some text to scan.', '');
      else setStatus('');
      show($('#results'), false);
      lastResult = null;
      return;
    }
    setStatus('');
    lastText = text;
    lastResult = PG.scan(text, customPatterns);
    renderResults(lastResult);
    if (origin === 'button') {
      setStatus('Scan complete: ' + lastResult.totalCount + ' pattern(s) found.', 'ok');
      $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  input.addEventListener('input', () => {
    updateCounters();
    markScenario('');
    if ($('#live-toggle').checked) {
      clearTimeout(liveTimer);
      liveTimer = setTimeout(() => runScan('live'), 250);
    }
  });
  $('#live-toggle').addEventListener('change', () => { if ($('#live-toggle').checked) runScan('live'); });
  $('#edu-toggle').addEventListener('change', (e) => document.body.classList.toggle('edu-on', e.target.checked));
  $('#btn-scan').addEventListener('click', () => runScan('button'));
  $('#btn-sample').addEventListener('click', () => {
    input.value = SAMPLE_TEXT; updateCounters(); markScenario(''); runScan('button');
  });
  $('#btn-clear').addEventListener('click', () => {
    input.value = ''; updateCounters(); markScenario(''); lastResult = null; lastText = '';
    show($('#results'), false); setStatus('Cleared.', 'ok'); input.focus();
  });
  $('#btn-rescan').addEventListener('click', () => {
    input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    input.focus();
    setStatus('Edit the text, then press "Scan text" again (or leave Live detection on).', '');
  });

  $$('[data-scenario]').forEach((b) => b.addEventListener('click', () => {
    const n = b.dataset.scenario;
    markScenario(n);
    if (n === '6') {
      goTo('automata');
      selectCategory('mobile');
      setSimInput('9876543210');
      setTimeout(() => playSim(), 600);
      return;
    }
    input.value = SCENARIOS[n]; updateCounters(); runScan('button');
  }));

  /* ---- custom patterns ---- */
  function renderCustomList() {
    const ul = $('#custom-list');
    ul.innerHTML = customPatterns.map((c, i) =>
      '<li><span>' + esc(c.name) + ' <code>' + esc(c.source) + '</code></span><button type="button" data-rm="' + i + '" aria-label="Remove ' + esc(c.name) + '">&times;</button></li>').join('');
  }
  $('#btn-add-custom').addEventListener('click', () => {
    const name = $('#custom-name').value, src = $('#custom-regex').value;
    const err = $('#custom-error');
    const v = PG.compileCustom(name, src);
    if (!v.ok) { err.textContent = v.error; return; }
    if (customPatterns.length >= 5) { err.textContent = 'Up to 5 custom patterns are allowed.'; return; }
    if (customPatterns.some((c) => c.name.toLowerCase() === name.trim().toLowerCase())) { err.textContent = 'A pattern with that name already exists.'; return; }
    err.textContent = '';
    customPatterns.push({ name: name.trim(), source: src });
    $('#custom-name').value = ''; $('#custom-regex').value = '';
    renderCustomList();
    if (input.value.trim()) runScan('live');
  });
  $('#custom-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm]');
    if (!b) return;
    customPatterns.splice(Number(b.dataset.rm), 1);
    renderCustomList();
    if (input.value.trim()) runScan('live');
  });

  /* ------------------------------------------------------------------
     4. Results
     ------------------------------------------------------------------ */
  function highlightHTML(text, dets, reveal) {
    let out = '', cur = 0;
    dets.forEach((d) => {
      out += esc(text.slice(cur, d.start));
      out += '<span class="hl hl-' + d.color + '" title="' + esc(d.label) + ' (chars ' + (d.start + 1) + '-' + d.end + ')">' + esc(reveal ? d.raw : d.masked) + '</span>';
      cur = d.end;
    });
    return out + esc(text.slice(cur));
  }

  function renderHighlight() {
    if (!lastResult) return;
    $('#highlight-box').innerHTML = highlightHTML(lastText, lastResult.detections, $('#reveal-toggle').checked);
  }
  $('#reveal-toggle').addEventListener('change', renderHighlight);

  function traceButton(item, key) {
    if (!item.dfaKey && !item.catId) return '';
    const dfaKey = item.dfaKey || (PG.DFAS[item.catId] ? item.catId : null);
    if (!dfaKey) return '<span class="muted">regex only</span>';
    return '<button class="link-btn" type="button" data-trace="' + key + '">trace in DFA</button>';
  }

  function renderResults(res) {
    show($('#results'), true);
    $('#stat-total').textContent = res.totalCount;
    $('#stat-cats').textContent = res.uniqueCategories;
    const riskEl = $('#stat-risk');
    riskEl.textContent = res.riskLevel;
    riskEl.className = 'stat-value risk-' + res.riskLevel.toLowerCase();
    $('#stat-score').textContent = res.privacyScore + '/100';
    $('#risk-score-text').textContent = 'Risk score ' + res.riskScore + '/100';
    $('#risk-fill').style.width = (100 - res.riskScore) + '%';

    renderHighlight();

    // legend
    const seen = new Map();
    res.detections.forEach((d) => seen.set(d.catId, d));
    $('#legend').innerHTML = Array.from(seen.values()).map((d) => '<span class="badge b-' + d.color + '">' + esc(d.label) + '</span>').join('') ||
      '<span class="muted">No categories to show.</span>';

    // detections table
    const body = $('#detections-body');
    if (!res.detections.length) {
      body.innerHTML = '<tr><td colspan="6">&#10003; No sensitive patterns detected.</td></tr>';
    } else {
      body.innerHTML = res.detections.map((d, i) =>
        '<tr><td>' + d.id + '</td><td><span class="badge b-' + d.color + '">' + esc(d.label) + '</span></td>' +
        '<td class="mono">' + esc(d.masked) + '</td><td>' + (d.start + 1) + '&ndash;' + d.end + '</td><td>' + d.line + ':' + d.col + '</td>' +
        '<td>' + (d.dfaAccepted ? '<span class="badge ok">DFA accepted</span> ' + traceButton(d, 'd:' + i) : '<span class="muted">regex only</span>') + '</td></tr>').join('');
    }
    $('#overlap-note').textContent = res.overlapsResolved
      ? res.overlapsResolved + ' overlapping candidate(s) were resolved (longest match first) so nothing is counted twice.'
      : 'No overlapping candidates.';

    // rejected
    show($('#rejected-wrap'), res.rejected.length > 0);
    $('#rejected-body').innerHTML = res.rejected.map((r, i) =>
      '<tr><td>' + r.id + '</td><td>' + esc(r.label) + '</td><td class="mono">' + esc(r.masked) + '</td><td>' + (r.start + 1) + '&ndash;' + r.end + '</td>' +
      '<td><span class="badge no">DFA rejected</span> <button class="link-btn" type="button" data-trace="r:' + i + '">trace in DFA</button></td></tr>').join('');

    // report
    $('#report-score').textContent = res.privacyScore;
    $('#report-verdict').textContent = res.totalCount
      ? 'Risk level: ' + res.riskLevel + '. Review the actions below before sharing this text. (Educational heuristic, not a validated security score.)'
      : 'No patterns resembling sensitive data were found. This does not guarantee the text is safe: names, addresses and other free-text details are not checked.';
    const rb = $('#report-body');
    if (!res.categories.length) {
      rb.innerHTML = '<tr><td colspan="4">&#10003; Nothing detected.</td></tr>';
    } else {
      rb.innerHTML = res.categories.map((c) =>
        '<tr><td><span class="badge b-' + c.color + '">' + esc(c.label) + '</span></td><td>' + c.count + '</td>' +
        '<td><span class="badge ' + riskClass(c.risk) + '">' + c.risk + '</span></td><td>' + esc(c.action) + '</td></tr>' +
        '<tr class="edu-only toc-row"><td colspan="4">&#127891; TOC note: ' + esc(c.toc) + '</td></tr>').join('');
    }
  }

  // "trace in DFA" buttons (detections + rejected candidates)
  function onTraceClick(e) {
    const b = e.target.closest('[data-trace]');
    if (!b || !lastResult) return;
    const [kind, idx] = b.dataset.trace.split(':');
    const item = (kind === 'd' ? lastResult.detections : lastResult.rejected)[Number(idx)];
    if (!item) return;
    const key = PG.DFAS[item.catId] ? item.catId : item.dfaKey;
    if (!key) return;
    goTo('automata');
    selectCategory(key);
    setSimInput(item.traceInput);
    setTimeout(() => playSim(), 600);
  }
  $('#detections-body').addEventListener('click', onTraceClick);
  $('#rejected-body').addEventListener('click', onTraceClick);

  /* ------------------------------------------------------------------
     5. Downloads (masked data only)
     ------------------------------------------------------------------ */
  function download(name, mime, content) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  $('#btn-dl-txt').addEventListener('click', () => {
    if (!lastResult) return;
    download('privacyguard-summary-' + stamp() + '.txt', 'text/plain;charset=utf-8', PG.buildTXTReport(lastResult));
  });
  $('#btn-dl-csv').addEventListener('click', () => {
    if (!lastResult) return;
    download('privacyguard-summary-' + stamp() + '.csv', 'text/csv;charset=utf-8', '﻿' + PG.buildCSVReport(lastResult));
  });

  /* ------------------------------------------------------------------
     6. Automata Visualizer
     ------------------------------------------------------------------ */
  const viz = { key: null, dfa: null, input: '', result: null, pos: 0, finished: false, timer: null };
  const SVGNS = 'http://www.w3.org/2000/svg';

  function stopTimer() {
    if (viz.timer) { clearInterval(viz.timer); viz.timer = null; }
    $('#sim-play').textContent = 'Play';
  }

  function buildTabs() {
    const wrap = $('#viz-tabs');
    wrap.innerHTML = PG.DFA_ORDER.map((k) =>
      '<button class="tab" role="tab" type="button" data-key="' + k + '" aria-selected="false">' + esc(PG.DFAS[k].title.replace(/ \(.*\)/, '')) + '</button>').join('');
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('[data-key]');
      if (b) selectCategory(b.dataset.key);
    });
  }

  function selectCategory(key) {
    const dfa = PG.DFAS[key];
    if (!dfa) return;
    stopTimer();
    viz.key = key; viz.dfa = dfa;
    $$('#viz-tabs .tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.key === key)));
    $('#viz-title').textContent = dfa.title;
    $('#viz-desc').textContent = dfa.description;
    const cat = PG.categoryById(key);
    $('#viz-regex').textContent = cat ? cat.source : '';
    $('#viz-regex-eq').textContent = dfa.regexEq + '   (␣ = space)';
    $('#viz-start').textContent = dfa.start + '  (no input read yet)';
    $('#viz-accept').textContent = dfa.accept.join(', ') + '  (input accepted only if it ends here)';
    $('#viz-rule').textContent = dfa.ruleText;
    const det = dfa.checkDeterminism();
    $('#viz-det').innerHTML = det.ok
      ? '<span class="badge ok">deterministic</span> each (state, character class) has at most one transition; classes are disjoint; undefined moves go to trap state qD.'
      : '<span class="badge no">problem</span> ' + esc(det.issues.join('; '));
    $('#viz-regex-parts').innerHTML = cat
      ? cat.explain.map((p) => '<li><code>' + esc(p[0]) + '</code> ' + esc(p[1]) + '</li>').join('')
      : '';
    $('#viz-edu').textContent = cat ? '🎓 ' + cat.toc : '';
    $('#viz-legend').textContent = dfa.legend ? 'Label key: ' + dfa.legend : '';
    renderFormal();
    // example chips
    const ex = dfa.examples;
    $('#sim-examples').innerHTML = '<span class="chips-label">Try:</span>' +
      ex.valid.map((s) => '<button class="chip" type="button" data-ex="' + esc(s) + '">' + esc(s) + ' ✓</button>').join('') +
      ex.invalid.map((s) => '<button class="chip" type="button" data-ex="' + esc(s) + '">' + esc(s) + ' ✗</button>').join('');
    $('#pg-lines').value = '';
    $('#pg-out').innerHTML = '';
    setSimInput(ex.valid[0]);
  }

  function renderFormal() {
    const d = viz.dfa;
    const Q = d.states.map((s) => s.id).concat([d.dead]).join(', ');
    const sigma = d.alphabet.map((a) => a.label).join('  ');
    const notes = d.states.map((s) => '  ' + s.id + ' : ' + s.note).join('\n');
    $('#viz-formal').textContent =
      'Q  = { ' + Q + ' }\n' +
      'Σ  = character classes: ' + sigma + '  (any other character is "other")\n' +
      'δ  = see the transition table below (missing moves go to ' + d.dead + ')\n' +
      'q0 = ' + d.start + '\n' +
      'F  = { ' + d.accept.join(', ') + ' }\n\n' +
      'Meaning of states:\n' + notes + '\n  ' + d.dead + ' : trap/dead state (input already rejected)';
  }

  /* ---- SVG state diagram ---- */
  function svgEl(name, attrs, text) {
    const e = document.createElementNS(SVGNS, name);
    Object.keys(attrs || {}).forEach((k) => e.setAttribute(k, attrs[k]));
    if (text != null) e.textContent = text;
    return e;
  }

  function drawDFA(current, lastStep, finished, accepted) {
    const dfa = viz.dfa;
    const ids = dfa.states.map((s) => s.id);
    const cols = dfa.layout.cols, GX = 96, GY = 112, R = 20, PX = 60, PY = 64;
    const rows = Math.ceil(ids.length / cols);
    const pos = {};
    ids.forEach((id, i) => {
      const row = Math.floor(i / cols), c = i % cols;
      const x = row % 2 === 0 ? c : cols - 1 - c; // snake layout keeps neighbours adjacent
      pos[id] = { x: PX + x * GX, y: PY + row * GY, i };
    });
    pos[dfa.dead] = { x: PX + (cols - 1) * GX, y: PY + rows * GY, i: -10 };
    const W = PX * 2 + (cols - 1) * GX, H = PY + rows * GY + 56;

    const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'State diagram of ' + dfa.title });
    const defs = svgEl('defs');
    const mk = svgEl('marker', { id: 'arr', viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: '7', markerHeight: '7', orient: 'auto' });
    mk.appendChild(svgEl('path', { d: 'M0 0 10 5 0 10z', class: 'arrowhead' }));
    const mk2 = svgEl('marker', { id: 'arr-on', viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: '7', markerHeight: '7', orient: 'auto' });
    mk2.appendChild(svgEl('path', { d: 'M0 0 10 5 0 10z', fill: '#fbbf24' }));
    defs.appendChild(mk); defs.appendChild(mk2); svg.appendChild(defs);

    // aggregate edges per (from,to)
    const edges = new Map();
    dfa.rules.forEach((r) => {
      const k = r.from + '>' + r.to;
      if (!edges.has(k)) edges.set(k, { from: r.from, to: r.to, labels: [] });
      const lab = r.label || r.on.map((id) => dfa.byId.get(id).label).join(',');
      if (edges.get(k).labels.indexOf(lab) < 0) edges.get(k).labels.push(lab);
    });

    edges.forEach((e) => {
      const on = !!lastStep && lastStep.from === e.from && lastStep.to === e.to;
      const a = pos[e.from], b = pos[e.to];
      const label = e.labels.join(' ');
      if (e.from === e.to) {
        svg.appendChild(svgEl('path', {
          d: 'M' + (a.x - 9) + ',' + (a.y - R + 1) + ' C' + (a.x - 32) + ',' + (a.y - R - 36) + ' ' + (a.x + 32) + ',' + (a.y - R - 36) + ' ' + (a.x + 9) + ',' + (a.y - R + 1),
          class: 'edge' + (on ? ' on' : ''), 'marker-end': on ? 'url(#arr-on)' : 'url(#arr)',
        }));
        svg.appendChild(svgEl('text', { x: a.x, y: a.y - R - 31, class: 'elabel' + (on ? ' on' : '') }, label));
        return;
      }
      const dist = Math.abs(a.i - b.i);
      const hasReverse = edges.has(e.to + '>' + e.from);
      let bulge = 0;
      if (dist > 1) bulge = 44 + Math.min(dist, 4) * 6;
      else if (hasReverse) bulge = 22;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
      const cx = mx + (dy / len) * bulge, cy = my - (dx / len) * bulge;
      const l1 = Math.hypot(cx - a.x, cy - a.y) || 1, l2 = Math.hypot(cx - b.x, cy - b.y) || 1;
      const sx = a.x + ((cx - a.x) / l1) * R, sy = a.y + ((cy - a.y) / l1) * R;
      const ex = b.x + ((cx - b.x) / l2) * (R + 3), ey = b.y + ((cy - b.y) / l2) * (R + 3);
      svg.appendChild(svgEl('path', {
        d: 'M' + sx + ',' + sy + ' Q' + cx + ',' + cy + ' ' + ex + ',' + ey,
        class: 'edge' + (on ? ' on' : ''), 'marker-end': on ? 'url(#arr-on)' : 'url(#arr)',
      }));
      const lx = 0.25 * sx + 0.5 * cx + 0.25 * ex, ly = 0.25 * sy + 0.5 * cy + 0.25 * ey;
      const vertical = Math.abs(dx) < 1;
      svg.appendChild(svgEl('text', { x: lx + (vertical ? 22 : 0), y: ly + (vertical ? 4 : -6), class: 'elabel' + (on ? ' on' : '') }, label));
    });

    // start arrow
    const s0 = pos[dfa.start];
    svg.appendChild(svgEl('path', { d: 'M' + (s0.x - 46) + ',' + s0.y + ' L' + (s0.x - R - 4) + ',' + s0.y, class: 'startarrow', 'marker-end': 'url(#arr)' }));

    // nodes
    const allIds = ids.concat([dfa.dead]);
    allIds.forEach((id) => {
      const p = pos[id];
      const isDead = id === dfa.dead;
      let cls = 'node';
      if (id === dfa.start) cls += ' start';
      if (isDead) cls += ' dead';
      if (id === current) {
        cls += ' active';
        if (finished) cls += accepted ? ' verdict-ok' : ' verdict-bad';
      }
      const g = svgEl('g', { class: cls });
      g.appendChild(svgEl('title', {}, id + (isDead ? ': trap state' : ': ' + (dfa.states.find((s) => s.id === id) || {}).note)));
      if (dfa.accept.indexOf(id) >= 0) g.appendChild(svgEl('circle', { cx: p.x, cy: p.y, r: R + 5, class: 'ring' }));
      g.appendChild(svgEl('circle', { cx: p.x, cy: p.y, r: R, class: 'body' }));
      g.appendChild(svgEl('text', { x: p.x, y: p.y }, id));
      svg.appendChild(g);
    });
    const holder = $('#viz-svg');
    holder.innerHTML = '';
    holder.appendChild(svg);
  }

  /* ---- transition table ---- */
  function renderTable(current, lastStep) {
    const dfa = viz.dfa;
    let h = '<table class="dt"><thead><tr><th>δ</th>' +
      dfa.alphabet.map((a) => '<th>' + esc(a.label) + '</th>').join('') + '<th>other</th></tr></thead><tbody>';
    const rowIds = dfa.states.map((s) => s.id).concat([dfa.dead]);
    rowIds.forEach((id) => {
      const mark = (id === dfa.start ? '→' : '') + (dfa.accept.indexOf(id) >= 0 ? '*' : '');
      h += '<tr' + (id === current ? ' class="cur"' : '') + '><td>' + mark + id + '</td>';
      dfa.alphabet.forEach((a) => {
        const to = id === dfa.dead ? dfa.dead : dfa.table.get(id + '|' + a.id) || dfa.dead;
        const hit = lastStep && lastStep.from === id && lastStep.classId === a.id;
        h += '<td class="' + (hit ? 'hit' : to === dfa.dead ? 'dim' : '') + '">' + to + '</td>';
      });
      const hitOther = lastStep && lastStep.from === id && lastStep.classId === null;
      h += '<td class="' + (hitOther ? 'hit' : 'dim') + '">' + dfa.dead + '</td></tr>';
    });
    $('#viz-table').innerHTML = h + '</tbody></table><p class="fine">→ start state &nbsp; * accepting state &nbsp; Columns are disjoint character classes.</p>';
  }

  /* ---- simulation ---- */
  function setSimInput(str) {
    stopTimer();
    $('#sim-input').value = str;
    viz.input = str;
    viz.result = viz.dfa.run(str);
    viz.pos = 0;
    viz.finished = false;
    renderSim();
  }

  function renderSim() {
    const d = viz.dfa, r = viz.result;
    const chars = Array.from(viz.input);
    const cur = viz.pos === 0 ? d.start : r.steps[viz.pos - 1].to;
    const lastStep = viz.pos > 0 ? r.steps[viz.pos - 1] : null;

    // character strip
    $('#sim-chars').innerHTML = chars.length
      ? chars.map((c, i) => {
        let cls = 'ch';
        if (i < viz.pos) cls += r.steps[i].toDead ? ' bad' : ' done';
        else if (i === viz.pos && !viz.finished) cls += ' next';
        return '<span class="' + cls + '">' + esc(vis(c)) + '</span>';
      }).join('')
      : '<span class="muted">Empty input. Press Step or Run all to see the verdict.</span>';

    // status line
    let now;
    if (viz.pos === 0 && !viz.finished) {
      now = 'Ready. Current state: <b>' + cur + '</b>.' + (chars.length ? ' Next input character: <b>' + esc(vis(chars[0])) + '</b>.' : '');
    } else if (lastStep) {
      now = 'Read <b>' + esc(vis(lastStep.char)) + '</b> (character ' + (lastStep.index + 1) + ' of ' + chars.length + '). Transition taken: <b>' + lastStep.from +
        ' → ' + lastStep.to + '</b> on ' + esc(lastStep.label) + (lastStep.toDead ? ' (no rule for this character, so the machine falls into the trap state)' : '') +
        '. Current state: <b>' + cur + '</b>.';
    } else {
      now = 'Empty input: the machine stays in start state <b>' + cur + '</b>.';
    }
    $('#sim-now').innerHTML = now;

    // verdict
    const vEl = $('#sim-verdict');
    const accepted = d.accept.indexOf(cur) >= 0;
    if (viz.finished) {
      show(vEl, true);
      vEl.className = 'verdict ' + (accepted ? 'ok' : 'no');
      let why;
      if (accepted) why = 'The whole input was read and the machine stopped in accepting state ' + cur + '.';
      else if (cur === d.dead) why = 'The machine entered the trap state qD, so no continuation can be accepted.';
      else why = 'The input ended in state ' + cur + ', which is not an accepting state (' + d.accept.join(', ') + ').';
      vEl.innerHTML = (accepted ? '✅ ACCEPTED' : '❌ REJECTED') + ' &mdash; final state ' + cur + '<span>' + esc(why) + '</span>';
    } else {
      show(vEl, false);
    }

    // trace table
    $('#sim-trace').innerHTML = r.steps.slice(0, viz.pos).map((s) =>
      '<tr><td>' + (s.index + 1) + '</td><td class="mono">' + esc(vis(s.char)) + '</td><td>' + s.from + '</td><td>' + esc(s.label) + '</td><td>' + (s.toDead ? '<span class="badge no">' + s.to + '</span>' : s.to) + '</td></tr>').join('') ||
      '<tr><td colspan="5" class="muted">No steps yet.</td></tr>';

    drawDFA(cur, lastStep, viz.finished, accepted);
    renderTable(cur, lastStep);
  }

  function stepSim() {
    const n = Array.from(viz.input).length;
    if (viz.finished) return false;
    if (viz.pos < n) viz.pos++;
    if (viz.pos >= n) viz.finished = true;
    renderSim();
    return !viz.finished;
  }
  function playSim() {
    if (viz.timer) { stopTimer(); return; }
    if (viz.finished) { viz.pos = 0; viz.finished = false; renderSim(); }
    $('#sim-play').textContent = 'Pause';
    viz.timer = setInterval(() => { if (!stepSim()) stopTimer(); }, Number($('#sim-speed').value));
  }

  $('#sim-step').addEventListener('click', () => { stopTimer(); stepSim(); });
  $('#sim-play').addEventListener('click', playSim);
  $('#sim-run').addEventListener('click', () => {
    stopTimer();
    viz.pos = Array.from(viz.input).length; viz.finished = true; renderSim();
  });
  $('#sim-reset').addEventListener('click', () => { stopTimer(); viz.pos = 0; viz.finished = false; renderSim(); });
  $('#sim-input').addEventListener('input', (e) => setSimInput(e.target.value));
  $('#sim-speed').addEventListener('change', () => { if (viz.timer) { stopTimer(); playSim(); } });
  $('#sim-examples').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ex]');
    if (b) setSimInput(b.dataset.ex);
  });

  /* ------------------------------------------------------------------
     7. Automata Playground (batch tester)
     ------------------------------------------------------------------ */
  $('#pg-fill').addEventListener('click', () => {
    const ex = viz.dfa.examples;
    $('#pg-lines').value = ex.valid.concat(ex.invalid).join('\n');
    runPlayground();
  });
  $('#pg-run').addEventListener('click', runPlayground);
  function runPlayground() {
    const lines = $('#pg-lines').value.split(/\r?\n/).filter((l) => l !== '').slice(0, 200);
    const out = $('#pg-out');
    if (!lines.length) { out.innerHTML = '<li class="muted">Enter at least one line to test.</li>'; return; }
    out.innerHTML = lines.map((l) => {
      const r = viz.dfa.run(l);
      return '<li><code>' + esc(l) + '</code>' + (r.accepted ? '<span class="badge ok">accepted</span>' : '<span class="badge no">rejected</span>') +
        '<small>final state ' + r.finalState + ' &middot; ' + r.steps.length + ' step(s)</small></li>';
    }).join('');
  }

  /* ------------------------------------------------------------------
     8. NFA -> DFA conversion
     ------------------------------------------------------------------ */
  let nfaCur = null, dfaCur = null;

  function initNFA() {
    const sel = $('#nfa-preset');
    sel.innerHTML = Object.keys(PG.NFA_PRESETS).map((k) => '<option value="' + k + '">' + esc(PG.NFA_PRESETS[k].label) + '</option>').join('');
    sel.addEventListener('change', () => { $('#nfa-text').value = PG.NFA_PRESETS[sel.value].text; convertNFA(); });
    $('#nfa-text').value = PG.NFA_PRESETS[sel.value].text;
    $('#nfa-convert').addEventListener('click', convertNFA);
  }

  function convertNFA() {
    const err = $('#nfa-error');
    const out = $('#nfa-out');
    const parsed = PG.parseNFA($('#nfa-text').value);
    if (!parsed.nfa) { err.textContent = parsed.errors.join(' '); return; }
    err.textContent = '';
    let dfa;
    try { dfa = PG.nfaToDFA(parsed.nfa); } catch (e) { err.textContent = e.message; return; }
    nfaCur = parsed.nfa; dfaCur = dfa;

    let t = '<table class="dt"><thead><tr><th>DFA state (set of NFA states)</th>' + dfa.alphabet.map((a) => '<th>' + esc(a) + '</th>').join('') + '</tr></thead><tbody>';
    dfa.states.forEach((s) => {
      t += '<tr><td>' + (s.isStart ? '→' : '') + (s.isAccept ? '*' : '') + esc(s.name) + '</td>' +
        dfa.alphabet.map((a) => '<td>' + esc(dfa.delta[s.name][a]) + '</td>').join('') + '</tr>';
    });
    t += '</tbody></table>';
    out.innerHTML =
      '<p><b>NFA:</b> ' + parsed.nfa.states.size + ' states &rarr; <b>DFA:</b> ' + dfa.states.length + ' reachable states (∅ is the dead state).</p>' +
      '<h5>Resulting DFA (→ start, * accepting)</h5><div class="table-wrap">' + t + '</div>' +
      '<h5>Construction log</h5><ol>' + dfa.log.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ol>' +
      '<h5>Test a string on both machines</h5>' +
      '<div class="nfa-test"><input id="nfa-test" type="text" maxlength="40" spellcheck="false" aria-label="String to test on the NFA and DFA"><button id="nfa-test-btn" class="btn primary" type="button">Run both</button></div>' +
      '<div id="nfa-res" class="nfa-res muted">Enter a string over the alphabet {' + esc(dfa.alphabet.join(', ')) + '}.</div>';
    const sample = PG.NFA_PRESETS[$('#nfa-preset').value] ? PG.NFA_PRESETS[$('#nfa-preset').value].sample : '';
    $('#nfa-test').value = sample;
    $('#nfa-test-btn').addEventListener('click', testNFA);
    $('#nfa-test').addEventListener('keydown', (e) => { if (e.key === 'Enter') testNFA(); });
    testNFA();
  }

  function testNFA() {
    if (!nfaCur || !dfaCur) return;
    const s = $('#nfa-test').value;
    const n = PG.simulateNFA(nfaCur, s);
    const d = PG.simulateDFA(dfaCur, s);
    const same = n.accepted === d.accepted;
    $('#nfa-res').className = 'nfa-res';
    $('#nfa-res').innerHTML =
      '<p><b>NFA</b> (set of active states after each symbol): ' + n.steps.map((x) => (x.char === null ? '<code>start</code>' : '<code>' + esc(x.char) + '</code>') + ' → ' + esc(x.set.length ? '{' + x.set.join(',') + '}' : '∅')).join(' &nbsp; ') +
      '<br>Result: <span class="badge ' + (n.accepted ? 'ok' : 'no') + '">' + (n.accepted ? 'accepted' : 'rejected') + '</span></p>' +
      '<p><b>DFA</b> (one state after each symbol): ' + d.steps.map((x) => (x.char === null ? '<code>start</code>' : '<code>' + esc(x.char) + '</code>') + ' → ' + esc(x.state)).join(' &nbsp; ') +
      '<br>Result: <span class="badge ' + (d.accepted ? 'ok' : 'no') + '">' + (d.accepted ? 'accepted' : 'rejected') + '</span></p>' +
      '<p>' + (same ? '✅ Both machines agree, as the equivalence of NFAs and DFAs guarantees.' : '⚠ The machines disagree. Check the input for symbols outside the alphabet.') + '</p>';
  }

  /* ------------------------------------------------------------------
     9. Init
     ------------------------------------------------------------------ */
  buildTabs();
  selectCategory('mobile');
  initNFA();
  convertNFA();
  updateCounters();
})();
