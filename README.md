# SpamShield

## Live preview

Open the [GitHub Pages interface](https://velmuruganvaradharaj1122.github.io/SpamShield/). GitHub Pages hosts the static frontend. SMS classification and live model metrics require the FastAPI backend, which is not hosted on GitHub Pages. Run the backend locally using the Quick start instructions below for full classification.

Local SMS spam detection console with a full-width split-pane scanner, batch mode, token-level explanations, scan history telemetry, interactive model insights, and a guided Spotlight Tour. No external AI service, API key, or GPU required.

## Highlights

- **Single & batch scanning (`/`):** Classify one message or up to 50 lines at once with a sticky verdict console showing status pill (`IDLE` / `SPAM` / `SAFE` / `REVIEW`), confidence, matched features, risk level, dual Spam/Ham probability bar, and weighted term signals.
- **Scan history (`/history`):** Browser-only `localStorage` log with a live 4-card summary strip (`Total scans`, `Spam flagged`, `Safe (Ham)`, `Avg confidence`), search, verdict filters, **Inspect** re-analysis, and formula-injection-safe CSV export.
- **Model insights (`/model`):** Live KPI cards (`Accuracy`, `Precision`, `Recall`, `F1`) with progress bars and fraction notes, confusion matrix with `TN`/`FP`/`FN`/`TP` quadrant percentages, dataset balance, interactive **decision threshold explorer** (`0.10`–`0.90`), and strongest word/bigram indicators.
- **Guide & API (`/guide`):** Pipeline overview, dynamic feature counts, keyboard shortcuts (`Ctrl+K`, `Ctrl+Enter`, `Esc`), REST reference, and tour replay button.
- **Interactive Spotlight Tour:** Auto-launches once for first-time users on `/` (stored in `localStorage` under `spamshield_tour_v1`); never overrides deep links. Replayable from the header **Tour** button, `/guide`, or `Ctrl+K`.
- **Responsive security-console UI:** Top header bar + full-width split-pane workspace (light & dark themes), crisp slate/indigo/emerald card surfaces, mobile slide-down drawer, and a fixed bottom footer (`© 2026 Velmurugan V`) with a GitHub profile preview card (hover/focus on desktop, info toggle on touch devices).
- **Production security:** Vite + Terser minified/mangled hashed bundles with `sourcemap: false`, strict CSP (`script-src 'self'`), security headers (`nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy`), hidden `Server` header, `/docs` disabled by default, and explicit `404` blocks on `*.map`, `/src/*`, `/node_modules/*`, and dotfiles.

## Project structure

```text
SpamShield/
├── .github/workflows/
│   └── ci.yml               # CI: frontend build, no-.map check & backend tests
├── backend/
│   ├── app.py               # FastAPI server: ML training/inference, API, security headers & SPA serving
│   ├── config.json          # App metadata, quick samples & dataset provenance
│   ├── data.json            # UCI SMS Spam Collection (deduplicated)
│   ├── metrics.txt          # Latest evaluation summary
│   ├── requirements.txt     # Python dependencies (pinned numpy<2.3.0, joblib)
│   └── test_app.py          # API, batch, threshold, security & SPA route tests
├── frontend/
│   ├── index.html           # Minimal app shell (no inline CSS/JS)
│   ├── package.json         # Vite + Terser production build
│   ├── vite.config.js       # Minification, mangling & sourcemap: false
│   ├── public/
│   │   └── favicon.svg      # Brand shield mark
│   ├── src/
│   │   ├── components/      # Header, footer preview, command palette & spotlight tour
│   │   ├── js/              # Router, API client, storage, theme, toast & tour config
│   │   ├── pages/           # Separate HTML templates & JS controllers (scanner, history, model, guide, 404)
│   │   └── styles/          # External stylesheets (tokens, base, layout, components, pages, tour)
│   └── dist/                # Built, minified, hashed production bundle served by FastAPI
├── .gitignore
└── README.md
```

## Quick start

### 1. Build the frontend

Requires Node.js 18+:

```sh
cd frontend
npm install
npm run build
```

Production output goes to `frontend/dist/` with **source maps disabled**, console/debugger stripped, and comments removed.

### 2. Run the backend

Requires Python 3.12+:

```sh
python -m venv .venv
# Windows Command Prompt: .venv\Scripts\activate.bat
# macOS/Linux: source .venv/bin/activate
python -m pip install -r backend/requirements.txt
python backend/app.py train
python backend/test_app.py
python backend/app.py 8808
```

Open `http://127.0.0.1:8808/`. Keep the same port to retain browser `localStorage` data.

Interactive FastAPI docs (`/docs`, `/redoc`, `/openapi.json`) are disabled by default. Enable them for local API development with:

```sh
SPAMSHIELD_ENV=development python backend/app.py 8808
```

### 3. Frontend dev mode

Run backend and Vite dev server in separate terminals:

```sh
python backend/app.py 8765
```

```sh
cd frontend
npm run dev
```

## API endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/config` (alias: `/config`) | App metadata, quick samples, provenance & latest summary. |
| `POST` | `/api/predict` | Classify JSON `{ "message": "..." }`; returns verdict, confidence, probabilities, notes & weighted word signals. |
| `POST` | `/api/predict-batch` | Classify JSON `{ "messages": ["...", "..."] }` (up to 50 items) with per-line verdicts & summary counts. |
| `POST` | `/api/run` (alias: `/run`) | Legacy endpoint accepting a JSON array of strings in field order. |
| `GET` | `/api/insights` | Accuracy, precision, recall, F1, ROC-AUC, 17-point threshold curve, confusion matrix, class balance, feature counts & top terms. |
| `GET` | `/api/health` | Local liveness check. |

## AI training & benchmark

- **Dataset:** UCI SMS Spam Collection, Almeida & Hidalgo, `doi:10.24432/C5CC84`, CC BY 4.0 (5,160 deduplicated SMS texts: 4,518 ham / 642 spam).
- **Pipeline:** Combined word `(1–2)` + character `char_wb (3–5)` sublinear TF-IDF (`110,103` total features; `42,630` word n-grams) + class-balanced Logistic Regression, stratified 80/20 split (`random_state=42`).
- **Measured locally (4,128 train / 1,032 test):**

| Metric | Value |
| --- | ---: |
| Accuracy | **98.84%** (`1,020 / 1,032`) |
| Precision | **95.31%** (`122 / 128`) |
| Recall | **95.31%** (`122 / 128`) |
| F1 score | **95.31%** |
| ROC-AUC | **0.9974** |
| Confusion matrix | `TN: 898` · `FP: 6` · `FN: 6` · `TP: 122` |

## Author

© 2026 [Velmurugan V](https://github.com/Velmuruganvaradharaj1122) — Software Development Engineer (SDE-1) at Walkaroo International, Coimbatore, Tamil Nadu, India.
