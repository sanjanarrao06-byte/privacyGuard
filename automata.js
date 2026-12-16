/* ==========================================================================
   automata.js  -  PrivacyGuard
   Explicit finite-automata engine (no RegExp used for DFA execution).

   Contents
   1. DFA class         : explicit transition table, delta(), run() with trace
   2. DFA definitions   : mobile (simplified), Aadhaar-like, PAN-like, card-like, email
   3. NFA utilities     : parser, epsilon-closure, simulation
   4. Subset construction (NFA -> DFA)

   Everything is attached to the global PG namespace so it also works with
   plain <script> tags (no build step) and can be loaded in Node for testing.
   ========================================================================== */
(function (g) {
  'use strict';
  const PG = (g.PG = g.PG || {});

  /* ------------------------------------------------------------------------
     Character-class helpers.
     The input alphabet (all characters) is partitioned into DISJOINT classes.
     A DFA over these classes is a DFA over the full alphabet, because every
     character belongs to exactly one class (or to the implicit class "other").
     ------------------------------------------------------------------------ */
  const isDig = (c) => c >= '0' && c <= '9';
  const isLet = (c) => (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z');
  const mk = (id, label, test) => ({ id, label, test });

  /* ------------------------------------------------------------------------
     1. DFA class
     Formal definition  M = (Q, Sigma, delta, q0, F)
       Q      : cfg.states (+ the trap/dead state qD)
       Sigma  : cfg.alphabet (character classes)
       delta  : cfg.rules   (missing entries go to qD, making delta total)
       q0     : cfg.start
       F      : cfg.accept
     ------------------------------------------------------------------------ */
  class DFA {
    constructor(cfg) {
      Object.assign(this, cfg);
      this.dead = 'qD';
      this.byId = new Map(this.alphabet.map((a) => [a.id, a]));
      this.table = new Map(); // "state|classId" -> target state
      for (const r of this.rules) {
        for (const c of r.on) {
          if (!this.byId.has(c)) throw new Error('Unknown class ' + c);
          const key = r.from + '|' + c;
          if (this.table.has(key)) throw new Error('Non-deterministic rule: ' + key);
          this.table.set(key, r.to);
        }
      }
    }

    /** Which character class does ch belong to? (null = outside the alphabet) */
    classify(ch) {
      for (const a of this.alphabet) if (a.test(ch)) return a;
      return null;
    }

    /** One transition: delta(state, ch). Always returns a state (total function). */
    delta(state, ch) {
      if (state === this.dead) return { to: this.dead, cls: null, label: 'any', trap: true };
      const cls = this.classify(ch);
      const to = cls ? this.table.get(state + '|' + cls.id) : undefined;
      if (to) {
        const rule = this.rules.find((r) => r.from === state && r.on.indexOf(cls.id) >= 0);
        return { to, cls, label: (rule && rule.label) || cls.label, trap: false };
      }
      return { to: this.dead, cls, label: cls ? cls.label : 'other', trap: true };
    }

    /** Run the DFA over a whole string, recording every transition. */
    run(input) {
      const chars = Array.from(String(input));
      let state = this.start;
      const steps = [];
      chars.forEach((ch, i) => {
        const r = this.delta(state, ch);
        steps.push({
          index: i, char: ch, from: state, to: r.to,
          label: r.label, classId: r.cls ? r.cls.id : null, toDead: r.to === this.dead,
        });
        state = r.to;
      });
      return { steps, finalState: state, accepted: this.accept.indexOf(state) >= 0 };
    }

    accepts(str) { return this.run(str).accepted; }

    /** Determinism check: every ASCII character may belong to at most one class. */
    checkDeterminism() {
      const issues = [];
      for (let code = 0; code < 128; code++) {
        const ch = String.fromCharCode(code);
        const hits = this.alphabet.filter((a) => a.test(ch));
        if (hits.length > 1) issues.push('Character code ' + code + ' is in classes ' + hits.map((h) => h.id).join(', '));
      }
      return { ok: issues.length === 0, issues };
    }
  }

  /* ------------------------------------------------------------------------
     2a. Builder: "digit-counting" DFAs (mobile, Aadhaar-like, card-like)
     States q0..qN count the digits read. Optional separator states s<k> allow a
     single space or hyphen after digit k.
     ------------------------------------------------------------------------ */
  function buildDigitDFA(o) {
    const alphabet = [];
    let firstIds;
    if (o.first) {
      alphabet.push(mk('D_OK', o.first.okLabel, o.first.okTest), mk('D_BAD', o.first.badLabel, o.first.badTest));
      firstIds = ['D_OK'];
    } else {
      alphabet.push(mk('D', '[0-9]', isDig));
    }
    const digitIds = o.first ? ['D_OK', 'D_BAD'] : ['D'];
    if (o.seps.length) alphabet.push(mk('SEP', '[\u2423-]', (c) => c === ' ' || c === '-'));

    const states = [];
    for (let i = 0; i <= o.total; i++) {
      states.push({ id: 'q' + i, note: i === 0 ? 'start, nothing read' : i + ' digit' + (i > 1 ? 's' : '') + ' read' });
      if (o.seps.indexOf(i) >= 0) states.push({ id: 's' + i, note: 'separator after digit ' + i });
    }

    const rules = [];
    if (o.first) rules.push({ from: 'q0', to: 'q1', on: firstIds, label: o.first.okLabel });
    else rules.push({ from: 'q0', to: 'q1', on: digitIds, label: '[0-9]' });
    for (let i = 1; i < o.total; i++) {
      rules.push({ from: 'q' + i, to: 'q' + (i + 1), on: digitIds, label: '[0-9]' });
      if (o.seps.indexOf(i) >= 0) {
        rules.push({ from: 'q' + i, to: 's' + i, on: ['SEP'], label: '[\u2423-]' });
        rules.push({ from: 's' + i, to: 'q' + (i + 1), on: digitIds, label: '[0-9]' });
      }
    }
    return new DFA({
      key: o.key, title: o.title, description: o.description, ruleText: o.ruleText,
      regexEq: o.regexEq, examples: o.examples, layout: { cols: o.cols },
      alphabet, states, start: 'q0', accept: ['q' + o.total], rules,
    });
  }

  /* ------------------------------------------------------------------------
     2b. The DFAs
     ------------------------------------------------------------------------ */

  // --- Indian mobile number (SIMPLIFIED rule set) --------------------------
  const mobileDFA = buildDigitDFA({
    key: 'mobile', title: 'Indian Mobile Number (simplified)', total: 10, seps: [], cols: 6,
    first: { okLabel: '[6-9]', okTest: (c) => c >= '6' && c <= '9', badLabel: '[0-5]', badTest: (c) => c >= '0' && c <= '5' },
    description:
      'Simplified rule set: the string must consist of exactly 10 decimal digits and the first digit must be 6, 7, 8 or 9. ' +
      'Optional prefixes (+91, 91, 0) and a space/hyphen in the middle are removed by the scanner front-end, so the DFA reads the 10 core digits. ' +
      'This is a pattern check only; it cannot tell whether the number is actually allocated to anyone.',
    ruleText: 'q0 --[6-9]--> q1, then 9 more digits [0-9] to reach q10. Anything else falls into the trap state qD.',
    regexEq: '[6-9][0-9]{9}',
    examples: { valid: ['9876543210', '6000000000', '7012345678'], invalid: ['1234567890', '98765', '98765432101', '98765abcde', '5876543210'] },
  });

  // --- Aadhaar-like: 12 digits, first digit 2-9, optional separators -------
  const aadhaarDFA = buildDigitDFA({
    key: 'aadhaar', title: 'Aadhaar-like 12-digit Number', total: 12, seps: [4, 8], cols: 7,
    first: { okLabel: '[2-9]', okTest: (c) => c >= '2' && c <= '9', badLabel: '[0-1]', badTest: (c) => c === '0' || c === '1' },
    description:
      'Pattern rule: 12 digits, first digit 2-9, optionally written as three groups of four separated by one space or hyphen. ' +
      'PrivacyGuard checks the shape only. It does not verify that a number is a real Aadhaar.',
    ruleText: 'q0 --[2-9]--> q1, then digits up to q12; after digit 4 and digit 8 one separator is allowed (s4, s8).',
    regexEq: '[2-9][0-9]{3}(\u2423|-)?[0-9]{4}(\u2423|-)?[0-9]{4}',
    examples: { valid: ['2345 6789 0123', '234567890123', '9999-8888-7777'], invalid: ['1234 5678 9012', '2345 6789 012', '2345  6789 0123', '2345 6789 01234'] },
  });

  // --- Card-like: 16 digits, optional separators after 4/8/12 --------------
  const cardDFA = buildDigitDFA({
    key: 'card', title: 'Card-like 16-digit Number', total: 16, seps: [4, 8, 12], cols: 7,
    first: null,
    description:
      'Pattern rule: 16 digits, optionally grouped as 4-4-4-4 with a single space or hyphen between groups. ' +
      'No checksum (Luhn) is computed, so this only says "looks like a card number".',
    ruleText: 'Count 16 digits (q0 .. q16); after digit 4, 8 and 12 one separator is allowed (s4, s8, s12).',
    regexEq: '[0-9]{4}(\u2423|-)?[0-9]{4}(\u2423|-)?[0-9]{4}(\u2423|-)?[0-9]{4}',
    examples: { valid: ['4111 1111 1111 1111', '5500-0000-0000-0004', '1234567812345678'], invalid: ['4111 1111 1111 111', '4111 1111 1111 11112', '4111_1111_1111_1111'] },
  });

  // --- PAN-like: 5 letters, 4 digits, 1 letter ------------------------------
  const panDFA = (function () {
    const alphabet = [mk('UP', '[A-Z]', (c) => c >= 'A' && c <= 'Z'), mk('DG', '[0-9]', isDig)];
    const states = [];
    for (let i = 0; i <= 10; i++) {
      const note = i === 0 ? 'start' : i <= 5 ? i + ' letter(s) read' : i <= 9 ? i - 5 + ' digit(s) read' : 'final letter read';
      states.push({ id: 'q' + i, note });
    }
    const rules = [];
    for (let i = 0; i < 5; i++) rules.push({ from: 'q' + i, to: 'q' + (i + 1), on: ['UP'], label: '[A-Z]' });
    for (let i = 5; i < 9; i++) rules.push({ from: 'q' + i, to: 'q' + (i + 1), on: ['DG'], label: '[0-9]' });
    rules.push({ from: 'q9', to: 'q10', on: ['UP'], label: '[A-Z]' });
    return new DFA({
      key: 'pan', title: 'PAN-like Identifier', alphabet, states, start: 'q0', accept: ['q10'], rules, layout: { cols: 6 },
      description:
        'Pattern rule: 5 uppercase letters, 4 digits, 1 uppercase letter (for example ABCDE1234F). ' +
        'Only the layout is checked; the meaning of individual letters is not interpreted.',
      ruleText: '5 x [A-Z] (q0..q5), 4 x [0-9] (q5..q9), 1 x [A-Z] (q10).',
      regexEq: '[A-Z]{5}[0-9]{4}[A-Z]',
      examples: { valid: ['ABCDE1234F', 'PQRST9876K'], invalid: ['abcde1234f', 'ABCD12345F', 'ABCDE1234', 'ABCDE12345'] },
    });
  })();

  // --- Email (simplified) ----------------------------------------------------
  const emailDFA = (function () {
    const alphabet = [
      mk('LET', '[A-Za-z]', isLet),
      mk('DIG', '[0-9]', isDig),
      mk('HYP', '-', (c) => c === '-'),
      mk('DOT', '.', (c) => c === '.'),
      mk('AT', '@', (c) => c === '@'),
      mk('LX', '[_%+]', (c) => c === '_' || c === '%' || c === '+'),
    ];
    const LOCAL = 'local char';
    const DOMC = 'a-z 0-9 -';
    const states = [
      { id: 'q0', note: 'start' },
      { id: 'q1', note: 'inside local part (before @)' },
      { id: 'q2', note: '@ just read' },
      { id: 'q3', note: 'inside a domain label (not a valid TLD yet)' },
      { id: 'q4', note: 'a dot was just read' },
      { id: 'q5', note: 'first letter of a possible TLD' },
      { id: 'q6', note: 'TLD has 2+ letters (accepting)' },
    ];
    const rules = [
      { from: 'q0', to: 'q1', on: ['LET', 'DIG', 'HYP', 'LX', 'DOT'], label: LOCAL },
      { from: 'q1', to: 'q1', on: ['LET', 'DIG', 'HYP', 'LX', 'DOT'], label: LOCAL },
      { from: 'q1', to: 'q2', on: ['AT'], label: '@' },
      { from: 'q2', to: 'q3', on: ['LET', 'DIG', 'HYP'], label: DOMC },
      { from: 'q3', to: 'q3', on: ['LET', 'DIG', 'HYP'], label: DOMC },
      { from: 'q3', to: 'q4', on: ['DOT'], label: '.' },
      { from: 'q4', to: 'q5', on: ['LET'], label: '[A-Za-z]' },
      { from: 'q4', to: 'q3', on: ['DIG', 'HYP'], label: '0-9 -' },
      { from: 'q5', to: 'q6', on: ['LET'], label: '[A-Za-z]' },
      { from: 'q5', to: 'q3', on: ['DIG', 'HYP'], label: '0-9 -' },
      { from: 'q5', to: 'q4', on: ['DOT'], label: '.' },
      { from: 'q6', to: 'q6', on: ['LET'], label: '[A-Za-z]' },
      { from: 'q6', to: 'q3', on: ['DIG', 'HYP'], label: '0-9 -' },
      { from: 'q6', to: 'q4', on: ['DOT'], label: '.' },
    ];
    return new DFA({
      key: 'email', title: 'Email Address (simplified)', alphabet, states, start: 'q0', accept: ['q6'], rules, layout: { cols: 7 },
      legend: 'local char = [A-Za-z0-9._%+-]   a-z 0-9 - = [A-Za-z0-9-]   0-9 - = digit or hyphen',
      description:
        'Simplified rule: a non-empty local part, one @, then dot-separated domain labels whose LAST label is made of at least two letters. ' +
        'This is a regular language, so a DFA is enough. Full RFC 5322 syntax is more complex and is not modelled.',
      ruleText: 'Local part loops in q1, "@" moves to q2, labels loop in q3, each "." goes to q4, and a final label of 2+ letters ends in q6.',
      regexEq: '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\\.[A-Za-z0-9-]+)*\\.[A-Za-z]{2,}',
      examples: { valid: ['student@example.com', 'a.b-c@mail.co.in', 'x_y+z@d.io'], invalid: ['student@', '@example.com', 'a@b.c', 'a@b.c1', 'a@@b.com', 'a@b..com'] },
    });
  })();

  PG.DFAS = { mobile: mobileDFA, aadhaar: aadhaarDFA, pan: panDFA, card: cardDFA, email: emailDFA };
  PG.DFA_ORDER = ['mobile', 'aadhaar', 'pan', 'card', 'email'];
  PG.DFA = DFA;

  /* ------------------------------------------------------------------------
     3. NFA utilities (for the NFA -> DFA conversion demo)
     Text format:
        start: q0
        accept: q2,q3
        q0 a q0,q1        <- from  symbol  to1,to2
        q1 eps q2         <- "eps" (or the character epsilon) = empty move
     ------------------------------------------------------------------------ */
  const EPS = '';
  const SEPKEY = '\u0000';

  function parseNFA(text) {
    const nfa = { start: null, accept: new Set(), states: new Set(), alphabet: new Set(), trans: new Map() };
    const errors = [];
    const nameOk = (s) => /^[A-Za-z0-9_']+$/.test(s);
    String(text).split(/\r?\n/).forEach((raw, idx) => {
      const line = raw.replace(/#.*/, '').trim();
      if (!line) return;
      const ln = idx + 1;
      let m;
      if ((m = /^start\s*:\s*(.+)$/i.exec(line))) {
        const s = m[1].trim();
        if (!nameOk(s)) errors.push('Line ' + ln + ': invalid start state name "' + s + '".');
        else { nfa.start = s; nfa.states.add(s); }
        return;
      }
      if ((m = /^accept\s*:\s*(.+)$/i.exec(line))) {
        m[1].split(/[\s,]+/).filter(Boolean).forEach((s) => {
          if (nameOk(s)) { nfa.accept.add(s); nfa.states.add(s); } else errors.push('Line ' + ln + ': invalid accept state name "' + s + '".');
        });
        return;
      }
      const p = line.split(/\s+/);
      if (p.length !== 3) { errors.push('Line ' + ln + ': expected "from symbol to1,to2" but got "' + line + '".'); return; }
      const from = p[0];
      let sym = p[1];
      const tos = p[2].split(',').filter(Boolean);
      if (!nameOk(from)) { errors.push('Line ' + ln + ': invalid state name "' + from + '".'); return; }
      if (sym.toLowerCase() === 'eps' || sym === '\u03b5') sym = EPS;
      else if (Array.from(sym).length !== 1) { errors.push('Line ' + ln + ': symbol must be one character or "eps" (got "' + sym + '").'); return; }
      if (!tos.length || !tos.every(nameOk)) { errors.push('Line ' + ln + ': invalid target state list "' + p[2] + '".'); return; }
      nfa.states.add(from);
      tos.forEach((t) => nfa.states.add(t));
      if (sym !== EPS) nfa.alphabet.add(sym);
      const key = from + SEPKEY + sym;
      if (!nfa.trans.has(key)) nfa.trans.set(key, new Set());
      tos.forEach((t) => nfa.trans.get(key).add(t));
    });
    if (!nfa.start) errors.push('Missing "start: <state>" line.');
    if (!nfa.accept.size) errors.push('Missing "accept: <states>" line.');
    if (nfa.states.size > 12) errors.push('Please use at most 12 NFA states for this demo.');
    if (!nfa.alphabet.size) errors.push('The NFA has no input symbols.');
    return { nfa: errors.length ? null : nfa, errors };
  }

  function epsClosure(nfa, set) {
    const out = new Set(set);
    const stack = Array.from(set);
    while (stack.length) {
      const s = stack.pop();
      const t = nfa.trans.get(s + SEPKEY + EPS);
      if (t) t.forEach((x) => { if (!out.has(x)) { out.add(x); stack.push(x); } });
    }
    return out;
  }

  function moveSet(nfa, set, sym) {
    const out = new Set();
    set.forEach((s) => {
      const t = nfa.trans.get(s + SEPKEY + sym);
      if (t) t.forEach((x) => out.add(x));
    });
    return out;
  }

  const setName = (s) => (s.size ? '{' + Array.from(s).sort().join(',') + '}' : '\u2205');

  /** Simulate the NFA on a string, tracking the SET of active states. */
  function simulateNFA(nfa, str) {
    let cur = epsClosure(nfa, new Set([nfa.start]));
    const steps = [{ char: null, set: Array.from(cur).sort() }];
    for (const ch of Array.from(str)) {
      cur = epsClosure(nfa, moveSet(nfa, cur, ch));
      steps.push({ char: ch, set: Array.from(cur).sort() });
    }
    return { steps, accepted: Array.from(cur).some((s) => nfa.accept.has(s)) };
  }

  /* ------------------------------------------------------------------------
     4. Subset construction:  NFA -> DFA
     Each DFA state is a SET of NFA states. Only reachable subsets are built.
     ------------------------------------------------------------------------ */
  function nfaToDFA(nfa) {
    const alphabet = Array.from(nfa.alphabet).sort();
    const startSet = epsClosure(nfa, new Set([nfa.start]));
    const log = ['Start state = \u03b5-closure({' + nfa.start + '}) = ' + setName(startSet)];
    const states = new Map(); // name -> {name, members, isStart, isAccept}
    const delta = {};
    const queue = [];
    const add = (set, isStart) => {
      const name = setName(set);
      if (!states.has(name)) {
        states.set(name, { name, members: Array.from(set).sort(), isStart: !!isStart, isAccept: Array.from(set).some((s) => nfa.accept.has(s)) });
        queue.push(set);
        return true;
      }
      return false;
    };
    add(startSet, true);
    while (queue.length) {
      const S = queue.shift();
      const sName = setName(S);
      delta[sName] = {};
      for (const sym of alphabet) {
        const T = epsClosure(nfa, moveSet(nfa, S, sym));
        const tName = setName(T);
        delta[sName][sym] = tName;
        const isNew = add(T, false);
        if (states.size > 64) throw new Error('Too many DFA states (limit 64 for this demo).');
        log.push('\u03b4(' + sName + ', ' + sym + ') = ' + tName + (isNew ? '   \u2190 new DFA state' : ''));
      }
    }
    return { alphabet, states: Array.from(states.values()), delta, log };
  }

  /** Run the converted DFA on a string (symbols outside the alphabet reject). */
  function simulateDFA(dfa, str) {
    const start = dfa.states.find((s) => s.isStart).name;
    let cur = start;
    const steps = [{ char: null, state: cur }];
    let dead = false;
    for (const ch of Array.from(str)) {
      if (!dead && dfa.delta[cur] && dfa.delta[cur][ch] !== undefined) cur = dfa.delta[cur][ch];
      else dead = true;
      steps.push({ char: ch, state: dead ? '(invalid symbol)' : cur });
    }
    const st = dfa.states.find((s) => s.name === cur);
    return { steps, accepted: !dead && !!st && st.isAccept };
  }

  PG.NFA_PRESETS = {
    endsab: {
      label: 'Strings over {a,b} ending in "ab"',
      text: '# Guess where the final "ab" begins (non-determinism)\nstart: q0\naccept: q2\nq0 a q0,q1\nq0 b q0\nq1 b q2\n',
      sample: 'abbab',
    },
    third1: {
      label: 'Third symbol from the end is 1 (DFA needs 8 states)',
      text: '# Classic example where the DFA is much bigger than the NFA\nstart: q0\naccept: q3\nq0 0 q0\nq0 1 q0,q1\nq1 0 q2\nq1 1 q2\nq2 0 q3\nq2 1 q3\n',
      sample: '0100',
    },
    epsilon: {
      label: 'a*b* using epsilon (empty) moves',
      text: '# epsilon move: q0 --eps--> q1 without consuming input\nstart: q0\naccept: q1\nq0 a q0\nq0 eps q1\nq1 b q1\n',
      sample: 'aabb',
    },
  };

  PG.parseNFA = parseNFA;
  PG.nfaToDFA = nfaToDFA;
  PG.simulateNFA = simulateNFA;
  PG.simulateDFA = simulateDFA;
})(typeof globalThis !== 'undefined' ? globalThis : window);
