# PrivacyGuard – Academic Documentation

**Subject:** Theory of Computation (TOC), 5th semester
**Project:** PrivacyGuard – Personal Data & Privacy Leak Detector

---

## 1. Project Abstract

PrivacyGuard is a browser-based tool that scans pasted text for substrings that *resemble* sensitive personal data (email addresses, Indian mobile numbers, Aadhaar-like 12-digit numbers, PAN-like identifiers, card-like 16-digit numbers, URLs and user-defined patterns). Candidates are located with regular expressions and then confirmed by **explicitly implemented deterministic finite automata (DFAs)**. Detections are masked, highlighted and summarised in a privacy report with an educational risk heuristic. An Automata Visualizer shows each DFA's states, transitions and a character-by-character trace, and an interactive NFA-to-DFA converter demonstrates subset construction. All processing happens locally in the browser.

## 2. Problem Statement

People often paste messages, e-mails or documents into public forums, chats or forms without noticing that they contain personal identifiers. Manual checking is slow and error-prone. A lightweight, offline tool is needed that flags likely sensitive patterns before sharing, without sending the text to any server. At the same time, the tool should make the underlying formal-language theory visible for learning.

## 3. Objectives

1. Detect text patterns resembling common personal identifiers, entirely client-side.
2. Mask results so that full identifiers are not needlessly displayed or exported.
3. Implement explicit DFAs (not just library regular expressions) for the main patterns and expose their execution step by step.
4. Explain the relationship between regular expressions, NFAs and DFAs, with an interactive subset construction.
5. Provide an honest, explained risk heuristic and a downloadable masked report.
6. Deliver a polished, responsive interface suitable for demonstration.

## 4. Existing System and Proposed System

**Existing systems.** Cloud DLP (data-loss-prevention) services and enterprise scanners need accounts, APIs or servers, so the text leaves the user's machine. Simple "find" tools or one-off regular expressions give a yes/no with no explanation, no masking and no insight into how the match was decided.

**Proposed system.** A single-page, offline web application that (a) runs entirely in the browser, (b) confirms each candidate with an explicit finite automaton, (c) masks output, (d) explains the theory, and (e) lets the user watch the machine work.

## 5. System Architecture

```
                 ┌────────────────────────────── Browser (no server) ──────────────────────────────┐
 user text ───► │ script.js (UI)                                                                   │
                 │    │                                                                             │
                 │    ▼                                                                             │
                 │ patterns.js                                                                      │
                 │   1. Regex front-end finds CANDIDATES (per category)                             │
                 │   2. automata.js DFA confirms / rejects each candidate  ◄── explicit δ tables    │
                 │   3. Overlap resolution (earliest start, longest, priority)                      │
                 │   4. Masking (length-preserving) + risk heuristic + report builders              │
                 │    │                                                                             │
                 │    ▼                                                                             │
                 │ script.js renders: highlights, tables, risk meter, report, downloads (masked)    │
                 │ Automata Visualizer / Simulator / Playground use the SAME DFA objects            │
                 └──────────────────────────────────────────────────────────────────────────────────┘
```

| Module | Responsibility |
|---|---|
| `automata.js` | `DFA` class (transition table, `delta`, `run` with trace, determinism check), builders for 5 DFAs, NFA parser, ε-closure, NFA simulation, subset construction |
| `patterns.js` | Category definitions (regex source, explanation, mask, risk, advice), `scan()`, overlap resolution, risk score, TXT/CSV report |
| `script.js` | DOM wiring, highlighting, SVG state-diagram drawing, step simulator, playground, NFA→DFA UI |
| `index.html`, `style.css` | Structure and theme |

## 6. Technologies Used

HTML5, CSS3 (custom properties, grid, `color-mix`), vanilla JavaScript (ES2015+), JavaScript regular expressions, inline SVG for diagrams, Blob API for downloads. No frameworks, no build tools, no network calls, no persistent storage.

## 7. Theory of Computation Concepts Implemented

| Feature in the application | TOC concept |
|---|---|
| Pattern definitions (e.g. `[6-9]\d{9}`) and the "How the regular expression is built" breakdown | **Regular expressions**: concatenation, union (alternation), Kleene star / bounded repetition, character classes |
| `DFA` class, five concrete machines, transition tables | **Deterministic finite automaton** M = (Q, Σ, δ, q0, F); total transition function via a trap (dead) state qD |
| Character classes `[6-9]`, `[0-5]`, `[0-9]`, `[A-Z]`… | **Alphabet partitioning**: Σ is split into disjoint classes so the DFA stays deterministic |
| "Determinism check" badge | Verifies each character belongs to at most one class and each (state, class) has at most one rule |
| Step-by-step simulator and trace table | **Extended transition function** δ*(q0, w) computed one symbol at a time |
| Accepted / Rejected verdict | **Language membership**: w ∈ L(M) iff δ*(q0, w) ∈ F |
| Rejection of `1234567890` | The first symbol `1` is outside [6-9], so δ(q0, 1) = qD; qD is absorbing and non-accepting |
| Counting 10, 12 or 16 digits | Bounded counting is regular; a chain of states remembers the count (an unbounded count such as aⁿbⁿ would not be) |
| Separator states s4, s8, s12 | Optional symbols at fixed positions give a small branching in the state graph |
| NFA parser, ε-closure, NFA simulation | **Nondeterminism**: sets of active states, ε-moves |
| NFA → DFA converter | **Subset construction**: DFA states are sets of NFA states; up to 2ⁿ states |
| Comparison section | **Kleene's theorem**: regex ≡ NFA ≡ DFA (Thompson, subset construction, state elimination) |
| Regex as candidate finder + DFA as confirmer | Practical use of the equivalence: two descriptions of the same regular language cross-check each other |

## 8. Algorithms Used

1. **DFA simulation** – O(|w|): for each input character, classify it, look up δ(state, class) in a map, append a trace row.
2. **Candidate extraction** – JavaScript `RegExp` with the global flag and a boundary group `(^|\D)` so matches never start inside a longer digit run.
3. **Mobile number normalisation** – strip non-digits from the candidate and keep the last 10 digits; feed them to the mobile DFA.
4. **Overlap resolution** – sort candidates by (start ascending, length descending, category priority) and greedily keep non-overlapping ones; the rest are counted as "resolved overlaps".
5. **Masking** – length-preserving replacement of letters/digits by `*` keeping a small, category-specific visible part (for example the last 2 digits of a mobile number), so character positions stay valid.
6. **Risk heuristic** – risk = Σ over categories of weight × (1 + 0.25 × min(count−1, 4)), capped at 100; privacy score = 100 − risk; level = the higher of the score band (Low < 25, Medium < 60, High ≥ 60) and the riskiest category found. This is an educational heuristic, not a validated security score.
7. **ε-closure and subset construction** – worklist algorithm over reachable subsets only.
8. **State-diagram layout** – "snake" grid so consecutive states are adjacent; quadratic Bézier curves for non-adjacent and reverse edges.

## 9. Applications and Limitations

**Applications:** checking messages and documents before posting; teaching finite automata; demonstrating the equivalence of regular expressions and DFAs; a base for lightweight in-browser DLP checks.

**Limitations (stated honestly):**
* Only the *shape* of identifiers is checked. Aadhaar, PAN, card and phone numbers are **not verified**, and no checksums (Luhn, Verhoeff) are computed.
* The mobile DFA uses a simplified rule set (10 digits, first digit 6–9).
* Names, postal addresses, passwords, API keys and other free-text secrets are not detected.
* An unspaced 12-digit number beginning with 91 can be read as a mobile number with prefix or as an Aadhaar-like number; the mobile interpretation wins.
* JavaScript's `RegExp` is a backtracking engine with non-regular extensions, so it is **not** literally a DFA; this is why the DFAs are implemented separately. Very complex custom regular expressions can be slow.
* Email handling follows a simplified regular language, not the full RFC 5322 grammar.
* The risk score is a heuristic for teaching.

## 10. Future Enhancements

* Checksum validators (Luhn for cards, Verhoeff for Aadhaar) clearly labelled as "format and checksum consistent".
* Regex-to-NFA (Thompson) visualiser and DFA minimisation (table-filling) demo.
* More identifier types (IFSC, GSTIN, passport, IP address) and international phone formats.
* Scanning uploaded files (PDF, DOCX) in the browser.
* Exporting a redacted copy of the text, and a browser-extension version.
* Configurable risk weights and a high-contrast / localisation option.

## 11. Conclusion

PrivacyGuard solves a practical problem – spotting accidental disclosure of personal data – while making the Theory of Computation concrete. Regular expressions locate candidates, explicit DFAs decide membership and can be traced state by state, and the NFA-to-DFA converter shows why all three formalisms describe the same class of languages. Because everything runs locally, the tool respects the privacy it is designed to protect.

---

# Feature ↔ TOC Concept Quick Reference (for viva)

* **Scanner highlight** → membership of substrings in regular languages.
* **"DFA accepted" badge** → δ*(q0, w) ∈ F.
* **Rejected candidates table** → strings that look right to a loose regex but are outside the stricter language L(M).
* **State diagram + table** → the 5-tuple drawn and tabulated.
* **Trap state qD** → making δ a total function.
* **Playground** → testing many strings for membership.
* **NFA→DFA** → subset construction, exponential blow-up example (third symbol from the end is 1: 4 NFA states → 8 DFA states).

---

# 5-Minute Demonstration Script

Open `index.html` full-screen before you start. Keep **Educational mode** on.

**0:00 – 0:30 | Introduction (Dashboard)**
*Show:* the landing page and the four statistic cards.
*Say:* "PrivacyGuard detects text that looks like personal data before you share it. It runs fully in the browser, so nothing is uploaded. The key idea for TOC is that every detection is confirmed by an explicit finite automaton, not just a library call." Click **Start Scanning**.

**0:30 – 1:30 | Scenarios 1–3 (Scanner)**
*Click* chip **1 Email**. *Show:* total 1, category Email, masked value `s******@e******.com`, position 15–33, the "DFA accepted" badge, risk Medium.
*Say:* "The regular expression found the candidate and the email DFA accepted it. Only the masked value is displayed."
*Click* chip **2 Mobile**, then chip **3 Multiple**. *Show:* two categories listed separately and highlighted in different colours. Toggle **Show original text** on and off to show masking is the default.
*Say:* "Overlapping matches are resolved so nothing is counted twice."

**1:30 – 2:00 | Scenario 4 and the report**
*Click* chip **4**. *Show:* "No sensitive patterns detected", privacy score 100.
*Click* **Load sample text**, scroll to the **Privacy report**. *Show:* category, occurrences, risk, recommended action, overall score, the risk-meter note ("educational heuristic, not a validated security score"). Click **Download CSV** and mention it holds masked values only.

**2:00 – 3:30 | Scenarios 5 and 6 (Automata Visualizer) – the core of the demo**
*Click* chip **5 Invalid mobile**. *Show:* 0 detections and the "Candidates rejected by the DFA" table. Click **trace in DFA**.
*Show:* the mobile DFA diagram; Play runs `1234567890`: first digit `1` moves q0 → qD (red), verdict **REJECTED**.
*Say:* "Simplified rule: exactly 10 digits, first digit 6 to 9. The machine is M = (Q, Σ, δ, q0, F) with Q = q0…q10 plus the trap state qD, start q0, F = {q10}. A missing transition goes to qD, which makes δ total."
*Type* `9876543210`, press **Step** four times, then **Run all**. *Point to:* the highlighted current character, the current state glowing, the trace table row "q3 → q4 on [0-9]", and the green **ACCEPTED** at q10.
*Say:* "This is the DFA's own transition table. JavaScript's RegExp does not give an accessible DFA trace, so the DFA is implemented separately in automata.js."
*Quick extras:* switch the tab to **Email** or **PAN**, click **Fill with examples** in the Playground to show many accept/reject results; open "How the regular expression is built".

**3:30 – 4:30 | DFA / NFA / Regular expressions**
*Click* **DFA / NFA / RegEx** in the navigation.
*Say:* "Regular expressions, NFAs and DFAs all describe exactly the regular languages (Kleene's theorem): Thompson's construction goes regex to NFA, subset construction goes NFA to DFA, state elimination goes back."
*Show:* choose **Third symbol from the end is 1**, press **Convert to DFA**. *Point to:* 4 NFA states becoming 8 DFA states, the construction log, and the test string showing both machines agree.
*Say:* "Non-determinism makes machines easier to design but adds no recognising power; the price is a possible exponential size in the DFA."

**4:30 – 5:00 | Wrap-up and limitations**
*Show:* the About section.
*Say:* "It only checks format; it does not verify Aadhaar, PAN or card numbers, and the risk score is a teaching heuristic. Future work: checksum validation, Thompson visualiser and DFA minimisation. Thank you."

### Likely viva questions

1. **Why is the mobile-number language regular?** Fixed length 10 and a finite alphabet, so a finite number of states (count 0…10 plus trap) suffices.
2. **Why is a trap state needed?** To make δ a total function; once an invalid symbol is read no continuation can be accepted.
3. **Is JavaScript RegExp a DFA?** No. It is a backtracking engine with extensions such as look-ahead and back-references; the DFAs here are separate explicit implementations.
4. **What is the relationship between NFA and DFA?** They accept the same languages; the subset construction converts an NFA with n states into a DFA with at most 2ⁿ states.
5. **What would not be regular?** Languages that need unbounded counting or matching, such as aⁿbⁿ or balanced brackets.
6. **How is double counting prevented?** Candidates are sorted and a greedy non-overlap selection keeps the earliest, longest match.
