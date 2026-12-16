/* ==========================================================================
   patterns.js  -  PrivacyGuard
   Pattern definitions (regular expressions), scanning pipeline, masking,
   risk heuristic and report builders.

   Pipeline:
     text --> regex "front-end" finds candidate substrings
          --> explicit DFA (automata.js) accepts / rejects each candidate
          --> overlapping detections are resolved (longest-first, then priority)
          --> masking, scoring, report
   Depends on automata.js (PG.DFAS). Works in the browser and in Node.
   ========================================================================== */
(function (g) {
  'use strict';
  const PG = (g.PG = g.PG || {});

  /* ------------------------------------------------------------------------
     Masking helpers. All masks are LENGTH-PRESERVING so that character
     positions in the masked view match the original text.
     ------------------------------------------------------------------------ */
  const isAlnum = (c) => /[A-Za-z0-9]/.test(c);

  /** Replace letters/digits by '*', keeping the first `ks` and last `ke` ones. */
  function maskKeep(str, ks, ke) {
    const chars = Array.from(str);
    const idx = [];
    chars.forEach((c, i) => { if (isAlnum(c)) idx.push(i); });
    const out = chars.slice();
    idx.forEach((pos, n) => {
      if (n >= ks && n < idx.length - ke) out[pos] = '*';
    });
    return out.join('');
  }

  function maskEmail(s) {
    const at = s.lastIndexOf('@');
    if (at < 0) return maskKeep(s, 1, 0);
    const local = maskKeep(s.slice(0, at), 1, 0);
    const labels = s.slice(at + 1).split('.');
    const domain = labels.map((l, i) => (i === labels.length - 1 ? l : maskKeep(l, 1, 0))).join('.');
    return local + '@' + domain;
  }

  function maskUrl(s) {
    const m = /^((?:https?:\/\/)?[^\/?#]+)(.*)$/i.exec(s);
    if (!m) return maskKeep(s, 4, 0);
    return m[1] + maskKeep(m[2], 0, 0);
  }

  /* ------------------------------------------------------------------------
     Category definitions
       source   : regular expression (string, compiled fresh for each scan)
       prefix   : true when group 1 is a boundary character and group 2 the match
       explain  : token-by-token breakdown of the regular expression
       dfaKey   : explicit DFA used to confirm each candidate (null = regex only)
     ------------------------------------------------------------------------ */
  const CATEGORIES = [
    {
      id: 'card', label: 'Card-like Number', color: 'card', risk: 'High', weight: 40, priority: 1, dfaKey: 'card', prefix: true,
      source: '(^|\\D)(\\d{4}[ -]?\\d{4}[ -]?\\d{4}[ -]?\\d{4})(?!\\d)',
      explain: [
        ['(^|\\D)', 'Boundary: start of text or any non-digit, so we never start in the middle of a longer number.'],
        ['\\d{4}', 'Exactly four digits (a group).'],
        ['[ -]?', 'Optionally one space or hyphen between groups.'],
        ['(...) x 4', 'Four groups of four digits give 16 digits.'],
        ['(?!\\d)', 'Lookahead: the next character must not be another digit.'],
      ],
      mask: (s) => maskKeep(s, 0, 4),
      action: 'Never share card numbers in messages. If exposed, contact your bank to block or reissue the card.',
      toc: 'Counting exactly 16 digits with optional separators is a finite-state task (states q0..q16 plus separator states). Because the count is bounded, the language is regular.',
    },
    {
      id: 'mobile', label: 'Indian Mobile Number', color: 'mobile', risk: 'Medium', weight: 15, priority: 2, dfaKey: 'mobile', prefix: true,
      source: '(^|\\D)((?:(?:\\+91|91|0)[ -]?)?\\d{5}[ -]?\\d{5})(?!\\d)',
      explain: [
        ['(^|\\D)', 'Boundary: start of text or a non-digit.'],
        ['(?:\\+91|91|0)', 'Optional country/trunk prefix: +91, 91 or 0 (union = alternation).'],
        ['[ -]?', 'Optional single space or hyphen.'],
        ['\\d{5}[ -]?\\d{5}', 'Ten digits, optionally split 5+5. The scanner strips separators/prefix and hands the 10 core digits to the DFA.'],
        ['(?!\\d)', 'The number must not continue with more digits.'],
      ],
      mask: (s) => maskKeep(s, 0, 2),
      action: 'Share a phone number only with trusted recipients. Consider removing it or using a work/alias number.',
      toc: 'The regex finds 10-digit candidates; the explicit DFA then applies the simplified rule "first digit 6-9, exactly 10 digits". A number like 1234567890 is rejected by the DFA.',
    },
    {
      id: 'aadhaar', label: 'Aadhaar-like Number', color: 'aadhaar', risk: 'High', weight: 35, priority: 3, dfaKey: 'aadhaar', prefix: true,
      source: '(^|\\D)([2-9]\\d{3}[ -]?\\d{4}[ -]?\\d{4})(?!\\d)',
      explain: [
        ['(^|\\D)', 'Boundary before the number.'],
        ['[2-9]', 'First digit is 2-9 (a character class).'],
        ['\\d{3}', 'Three more digits to finish the first group of four.'],
        ['[ -]?\\d{4}[ -]?\\d{4}', 'Two further groups of four digits, each optionally preceded by a space or hyphen.'],
        ['(?!\\d)', 'No extra digit may follow.'],
      ],
      mask: (s) => maskKeep(s, 0, 4),
      action: 'Do not post Aadhaar-like numbers. Share a masked copy (last 4 digits only) when a form allows it.',
      toc: 'A fixed length of 12 digits and optional separators at fixed positions: a chain of 12 digit states plus two separator states. This only checks the SHAPE; real Aadhaar validation is not performed.',
    },
    {
      id: 'pan', label: 'PAN-like Identifier', color: 'pan', risk: 'High', weight: 30, priority: 4, dfaKey: 'pan', prefix: false,
      source: '\\b[A-Z]{5}[0-9]{4}[A-Z]\\b',
      explain: [
        ['\\b', 'Word boundary: the identifier stands alone.'],
        ['[A-Z]{5}', 'Five uppercase letters (concatenation of five character classes).'],
        ['[0-9]{4}', 'Four digits.'],
        ['[A-Z]', 'One final uppercase letter.'],
        ['\\b', 'Closing word boundary.'],
      ],
      mask: (s) => maskKeep(s, 0, 2),
      action: 'Avoid sharing PAN-like identifiers in open text. Send them only through trusted, secure channels.',
      toc: 'Concatenation of 5 + 4 + 1 symbol classes is the simplest kind of regular expression, and its DFA is a straight line of 11 states.',
    },
    {
      id: 'email', label: 'Email Address', color: 'email', risk: 'Medium', weight: 10, priority: 5, dfaKey: 'email', prefix: false,
      source: '[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\\.[A-Za-z0-9-]{1,63})*\\.[A-Za-z]{2,}',
      explain: [
        ['[A-Za-z0-9._%+-]{1,64}', 'Local part: a bounded run of allowed characters (Kleene-star style repetition).'],
        ['@', 'The literal symbol @.'],
        ['[A-Za-z0-9-]{1,63}', 'First domain label.'],
        ['(?:\\.[A-Za-z0-9-]{1,63})*', 'Zero or more further labels, each starting with a dot (Kleene star on a group).'],
        ['\\.[A-Za-z]{2,}', 'A dot followed by a top-level domain of at least two letters.'],
      ],
      mask: maskEmail,
      action: 'Remove or obfuscate personal email addresses in public posts to reduce spam and phishing exposure.',
      toc: 'Email syntax in this simplified form is a regular language: local part loop, @, label loops separated by dots. A 7-state DFA recognises it.',
    },
    {
      id: 'url', label: 'URL', color: 'url', risk: 'Low', weight: 3, priority: 6, dfaKey: null, prefix: false,
      source: '\\b(?:https?:\\/\\/|www\\.)[^\\s<>"\']+',
      trim: (t) => t.replace(/[.,;:!?)\]]+$/, ''),
      explain: [
        ['\\b', 'Word boundary.'],
        ['(?:https?:\\/\\/|www\\.)', 'Union of "http://", "https://" and "www.".'],
        ['[^\\s<>"\']+', 'One or more characters that are not whitespace or quotes (complement of a character class).'],
      ],
      mask: maskUrl,
      action: 'Check links for tokens, session IDs or personal query parameters before sharing.',
      toc: 'A scheme prefix followed by "anything except whitespace" is regular. (No DFA is drawn for URLs in this project; the regex alone is used.)',
    },
  ];
  PG.CATEGORIES = CATEGORIES;
  PG.categoryById = (id) => CATEGORIES.find((c) => c.id === id);

  const RISK_RANK = { Low: 1, Medium: 2, High: 3 };

  /* ------------------------------------------------------------------------
     Custom (user-defined) patterns
     ------------------------------------------------------------------------ */
  PG.compileCustom = function (name, source) {
    name = String(name || '').trim();
    source = String(source || '');
    if (!name) return { ok: false, error: 'Please give the pattern a name.' };
    if (name.length > 30) return { ok: false, error: 'Name is too long (max 30 characters).' };
    if (!source) return { ok: false, error: 'Please enter a regular expression.' };
    if (source.length > 200) return { ok: false, error: 'Expression is too long (max 200 characters).' };
    try { new RegExp(source, 'g'); } catch (e) { return { ok: false, error: 'Invalid regular expression: ' + e.message }; }
    return { ok: true };
  };

  function customCategory(c, n) {
    return {
      id: 'custom' + n, label: c.name, color: 'custom', risk: 'Medium', weight: 10, priority: 7 + n, dfaKey: null, prefix: false,
      source: c.source, mask: (s) => maskKeep(s, 1, 1), isCustom: true,
      action: 'Review these matches of your custom pattern and remove anything you do not want to share.',
      toc: 'User-defined regular expression, compiled with the same engine as the built-in categories.',
    };
  }

  /* ------------------------------------------------------------------------
     Scanning
     ------------------------------------------------------------------------ */
  const MAX_MATCHES_PER_CATEGORY = 1000;

  function lineStarts(text) {
    const starts = [0];
    for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
    return starts;
  }
  function lineCol(starts, pos) {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= pos) lo = mid; else hi = mid - 1;
    }
    return { line: lo + 1, col: pos - starts[lo] + 1 };
  }

  function riskFromScore(score) { return score >= 60 ? 'High' : score >= 25 ? 'Medium' : 'Low'; }

  /**
   * Scan text. Returns detections, rejected candidates and the risk summary.
   * @param {string} text
   * @param {Array<{name:string, source:string}>} custom
   */
  PG.scan = function (text, custom) {
    text = String(text == null ? '' : text);
    const cats = CATEGORIES.slice();
    (custom || []).forEach((c, i) => cats.push(customCategory(c, i)));

    const cands = [];
    const rejectedRaw = [];

    for (const cat of cats) {
      let re;
      try { re = new RegExp(cat.source, 'g'); } catch (e) { continue; }
      let m, guard = 0;
      while ((m = re.exec(text)) !== null) {
        if (m[0].length === 0) { re.lastIndex++; continue; }
        if (++guard > MAX_MATCHES_PER_CATEGORY) break;
        let start, body;
        if (cat.prefix) { start = m.index + m[1].length; body = m[2]; }
        else { start = m.index; body = m[0]; }
        if (cat.trim) body = cat.trim(body);
        if (!body) continue;
        let traceInput = body;
        let dfaAccepted = null;

        if (cat.dfaKey) {
          const dfa = PG.DFAS[cat.dfaKey];
          if (cat.id === 'mobile') {
            // The DFA reads the 10 core digits (prefix and separators removed).
            traceInput = body.replace(/\D/g, '').slice(-10);
          }
          dfaAccepted = dfa.accepts(traceInput);
          if (!dfaAccepted) {
            rejectedRaw.push({ catId: cat.id, label: cat.label, start, end: start + body.length, raw: body, traceInput, masked: cat.mask(body) });
            continue;
          }
        }
        cands.push({
          catId: cat.id, label: cat.label, color: cat.color, risk: cat.risk, priority: cat.priority,
          start, end: start + body.length, raw: body, masked: cat.mask(body), traceInput, dfaAccepted, dfaKey: cat.dfaKey,
        });
      }
    }

    // Overlap resolution: earliest start, then longest, then category priority.
    cands.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start) || a.priority - b.priority);
    const kept = [];
    let lastEnd = -1;
    let overlapsResolved = 0;
    for (const c of cands) {
      if (c.start >= lastEnd) { kept.push(c); lastEnd = c.end; } else overlapsResolved++;
    }

    const starts = lineStarts(text);
    const detections = kept.map((d, i) => {
      const lc = lineCol(starts, d.start);
      return Object.assign({ id: i + 1, line: lc.line, col: lc.col }, d);
    });

    // Rejected candidates that overlap an accepted detection are not interesting.
    const rejected = rejectedRaw
      .filter((r) => !detections.some((d) => r.start < d.end && d.start < r.end))
      .sort((a, b) => a.start - b.start)
      .map((r, i) => { const lc = lineCol(starts, r.start); return Object.assign({ id: i + 1, line: lc.line, col: lc.col }, r); });

    // Category summary + risk heuristic.
    const byCat = new Map();
    detections.forEach((d) => {
      if (!byCat.has(d.catId)) {
        const cat = cats.find((c) => c.id === d.catId);
        byCat.set(d.catId, { catId: d.catId, label: d.label, color: d.color, risk: d.risk, weight: cat.weight, action: cat.action, toc: cat.toc, count: 0 });
      }
      byCat.get(d.catId).count++;
    });
    const categories = Array.from(byCat.values()).sort((a, b) => RISK_RANK[b.risk] - RISK_RANK[a.risk] || b.weight - a.weight);

    // Educational heuristic: weight x (1 + 0.25 per extra occurrence, max +100%).
    let riskScore = 0;
    let maxRank = 1;
    categories.forEach((c) => {
      riskScore += c.weight * (1 + 0.25 * Math.min(c.count - 1, 4));
      maxRank = Math.max(maxRank, RISK_RANK[c.risk]);
    });
    riskScore = Math.min(100, Math.round(riskScore));
    const byScore = RISK_RANK[riskFromScore(riskScore)];
    const riskLevel = detections.length ? ['', 'Low', 'Medium', 'High'][Math.max(maxRank, byScore)] : 'Low';

    return {
      charCount: text.length,
      wordCount: text.trim() ? text.trim().split(/\s+/).length : 0,
      detections, rejected, categories, overlapsResolved,
      totalCount: detections.length,
      uniqueCategories: categories.length,
      riskScore, privacyScore: 100 - riskScore, riskLevel,
      timestamp: new Date().toISOString(),
    };
  };

  /* ------------------------------------------------------------------------
     Report builders. NOTE: they only ever use MASKED values, never raw text.
     ------------------------------------------------------------------------ */
  const DISCLAIMER =
    'PrivacyGuard only detects text that RESEMBLES certain formats. It does not verify that any identifier is genuine. ' +
    'The risk and privacy scores are a simple educational heuristic, not a validated security score.';

  PG.buildTXTReport = function (res) {
    const L = [];
    L.push('PRIVACYGUARD - SCAN SUMMARY');
    L.push('Generated: ' + res.timestamp);
    L.push('The original text is NOT included. Only masked values are listed.');
    L.push('');
    L.push('Characters scanned : ' + res.charCount);
    L.push('Words scanned      : ' + res.wordCount);
    L.push('Total detections   : ' + res.totalCount);
    L.push('Categories found   : ' + res.uniqueCategories);
    L.push('Risk level         : ' + res.riskLevel + ' (heuristic score ' + res.riskScore + '/100)');
    L.push('Privacy score      : ' + res.privacyScore + '/100');
    L.push('');
    L.push('CATEGORY SUMMARY');
    if (!res.categories.length) L.push('  No sensitive patterns detected.');
    res.categories.forEach((c) => {
      L.push('  - ' + c.label + ': ' + c.count + ' occurrence(s), risk ' + c.risk);
      L.push('    Action: ' + c.action);
    });
    L.push('');
    L.push('DETECTIONS (masked, positions are 1-based and inclusive)');
    if (!res.detections.length) L.push('  (none)');
    res.detections.forEach((d) => {
      L.push('  #' + d.id + '  ' + d.label + '  ' + d.masked + '  chars ' + (d.start + 1) + '-' + d.end + '  line ' + d.line + ', col ' + d.col);
    });
    if (res.rejected.length) {
      L.push('');
      L.push('CANDIDATES REJECTED BY THE DFA (not counted)');
      res.rejected.forEach((r) => L.push('  #' + r.id + '  ' + r.label + '  ' + r.masked + '  chars ' + (r.start + 1) + '-' + r.end));
    }
    L.push('');
    L.push('NOTE: ' + DISCLAIMER);
    return L.join('\r\n') + '\r\n';
  };

  function csvCell(v) {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // guard against spreadsheet formula injection
    return '"' + s.replace(/"/g, '""') + '"';
  }

  PG.buildCSVReport = function (res) {
    const rows = [['Type', 'Category', 'Risk', 'Count', 'Masked Match', 'Start (1-based)', 'End (inclusive)', 'Line', 'Column', 'Recommended Action']];
    res.categories.forEach((c) => rows.push(['SUMMARY', c.label, c.risk, c.count, '', '', '', '', '', c.action]));
    res.detections.forEach((d) => rows.push(['DETECTION', d.label, d.risk, 1, d.masked, d.start + 1, d.end, d.line, d.col, '']));
    res.rejected.forEach((r) => rows.push(['REJECTED_BY_DFA', r.label, '', 0, r.masked, r.start + 1, r.end, r.line, r.col, '']));
    rows.push(['OVERALL', 'Risk level: ' + res.riskLevel + ' | privacy score ' + res.privacyScore + '/100', res.riskLevel, res.totalCount, '', '', '', '', '', DISCLAIMER]);
    return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
