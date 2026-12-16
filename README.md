# PrivacyGuard – Personal Data & Privacy Leak Detector

A Theory of Computation project. It scans text **locally in the browser** for patterns that *resemble* emails, Indian mobile numbers, Aadhaar-like and PAN-like identifiers, card-like numbers and URLs, and shows the automata theory behind each detection.

No backend, no database, no API, no installation. Nothing you type is transmitted or stored.

## 1. Project folder and files

Create a folder, for example `PrivacyGuard`, and put these six files **in the same folder** (no sub-folders):

| File | Purpose |
|---|---|
| `index.html` | Page structure and all sections |
| `style.css` | Dark cybersecurity theme, responsive layout |
| `automata.js` | Explicit DFA engine, 5 DFAs, NFA parser, subset construction |
| `patterns.js` | Regex patterns, masking, overlap resolution, risk heuristic, TXT/CSV reports |
| `script.js` | User interface logic, visualiser, simulator, playground |
| `README.md` / `DOCUMENTATION.md` | Instructions and academic write-up |

Load order matters and is already set in `index.html`: `automata.js` → `patterns.js` → `script.js`.

## 2. Creating the files in VS Code

1. Open VS Code → **File → Open Folder…** → choose `PrivacyGuard`.
2. For each file: **New File** icon in the Explorer, type the exact file name, paste the code, **Ctrl+S**.
3. (Or simply copy the delivered files into the folder.)

## 3. Running it

**Option A (simplest):** double-click `index.html`. It opens in your default browser and works offline.

**Option B (VS Code Live Server):** install the *Live Server* extension, right-click `index.html` → **Open with Live Server**.

Use a current Chrome, Edge, Firefox or Safari (16.4 or newer).

## 4. Testing the six demonstration scenarios

Go to **Scanner**. The chips above the text box load each scenario (or type the text yourself).

| # | Input | Expected result |
|---|---|---|
| 1 | `Contact me at student@example.com for further details.` | 1 detection, **Email Address**, shown as `s******@e******.com`, chars 15–33 |
| 2 | `Call me at 9876543210.` | 1 detection, **Indian Mobile Number**, shown as `********10`, chars 12–21, "DFA accepted" |
| 3 | `My email is student@example.com and my contact number is 9876543210.` | 2 detections in 2 separate categories (email + mobile) |
| 4 | `Theory of Computation explains finite automata and formal languages.` | 0 detections, privacy score 100, "No sensitive patterns detected" |
| 5 | `Call me at 1234567890.` | 0 detections; a "Candidates rejected by the DFA" table lists `********90` with a red **DFA rejected** badge; click **trace in DFA** to watch it fall into trap state `qD` at the first digit |
| 6 | Scenario chip 6, or type `9876543210` in the simulator | Step through q0→q1→…→q10 and see **ACCEPTED**; try `1234567890` for **REJECTED** |

## 5. Other things to try

* **Load sample text** – six fictional detections plus one rejected number.
* **Show original (unmasked) text** – reveals the original in the highlighted view only (off by default).
* **Download TXT / CSV** – contains masked values and positions only.
* **Custom patterns** – add your own regular expression (kept in memory only).
* **Automata Visualizer** – tabs for Mobile, Aadhaar-like, PAN-like, Card-like and Email DFAs; Step / Play / Run all / Reset; Automata Playground for batch testing.
* **DFA / NFA / RegEx** – pick a preset NFA, press *Convert to DFA*, then test any string on both machines.

## 6. Troubleshooting

* *Nothing happens when clicking buttons* – make sure all three `.js` files are in the same folder as `index.html` and keep their exact names.
* *Page looks unstyled* – `style.css` must be next to `index.html`.
* *Old behaviour after editing* – hard refresh with **Ctrl+F5**.

## 7. Honest limits

PrivacyGuard checks **format only**. It never verifies that an Aadhaar, PAN, card or phone number is real, and it computes no checksums. The risk and privacy scores are an educational heuristic, not a validated security score.
