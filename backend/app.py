"""SpamShield backend: local SMS spam classification API & secure SPA server."""

from __future__ import annotations

import json
import os
import sys
from collections import Counter
from pathlib import Path
from typing import Any

import joblib
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel, Field
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import FeatureUnion, Pipeline, make_pipeline

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent
CONFIG_PATH = BASE_DIR / "config.json"
DATA_PATH = BASE_DIR / "data.json"
MODEL_PATH = BASE_DIR / "local.joblib"
METRICS_PATH = BASE_DIR / "metrics.txt"
INSIGHTS_PATH = BASE_DIR / "model_insights.json"
FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"

MAX_TEXT_LENGTH = 12000
MAX_BATCH_ITEMS = 50
MAX_SIGNALS = 8
TEST_SIZE = 0.2
RANDOM_STATE = 42
SPA_ROUTES = frozenset({"/", "/history", "/model", "/guide"})

# Production-safe by default; set SPAMSHIELD_ENV=development to enable /docs
IS_DEVELOPMENT = os.getenv("SPAMSHIELD_ENV", "production").lower() == "development"

config: dict[str, Any] = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
name: str = config["name"]
model: Pipeline | None = None
insights_cache: dict[str, Any] | None = None

app = FastAPI(
    title="SpamShield API",
    version=config.get("version", "2.1.0"),
    docs_url="/docs" if IS_DEVELOPMENT else None,
    redoc_url="/redoc" if IS_DEVELOPMENT else None,
    openapi_url="/openapi.json" if IS_DEVELOPMENT else None,
)


class PredictRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=MAX_TEXT_LENGTH)


class BatchPredictRequest(BaseModel):
    messages: list[str] = Field(..., min_length=1, max_length=MAX_BATCH_ITEMS)


def _compute_threshold_curve(
    y_bin: list[int], spam_proba: Any
) -> list[dict[str, Any]]:
    curve = []
    for step in range(10, 95, 5):
        threshold = round(step / 100.0, 2)
        preds_bin = [1 if p >= threshold else 0 for p in spam_proba]
        tn, fp, fn, tp = (
            int(v) for v in confusion_matrix(y_bin, preds_bin, labels=[0, 1]).ravel()
        )
        prec = tp / (tp + fp) if (tp + fp) else 0.0
        rec = tp / (tp + fn) if (tp + fn) else 0.0
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) else 0.0
        acc = (tp + tn) / max(1, len(y_bin))
        curve.append(
            {
                "threshold": threshold,
                "accuracy": round(acc, 4),
                "precision": round(prec, 4),
                "recall": round(rec, 4),
                "f1": round(f1, 4),
                "trueHam": tn,
                "falseSpam": fp,
                "missedSpam": fn,
                "trueSpam": tp,
            }
        )
    return curve


def _extract_word_slice(clf: Pipeline) -> tuple[TfidfVectorizer, int]:
    """Return the word-level TfidfVectorizer and its starting column offset."""
    union: FeatureUnion = clf.named_steps["featureunion"]
    transformers = dict(union.transformer_list)
    word_vec: TfidfVectorizer = transformers["word"]
    return word_vec, 0


def _compute_top_terms(
    word_vec: TfidfVectorizer, classifier: LogisticRegression, limit: int = 16
) -> dict[str, list[dict[str, Any]]]:
    features = word_vec.get_feature_names_out()
    word_count = len(features)
    classes = list(classifier.classes_)
    coefs = classifier.coef_[0][:word_count]
    positive_label = str(classes[1])
    negative_label = str(classes[0])

    pos_indices = coefs.argsort()[::-1][:limit]
    neg_indices = coefs.argsort()[:limit]

    positive_terms = [
        {"term": str(features[i]), "weight": round(float(abs(coefs[i])), 4)}
        for i in pos_indices
    ]
    negative_terms = [
        {"term": str(features[i]), "weight": round(float(abs(coefs[i])), 4)}
        for i in neg_indices
    ]

    return {
        positive_label: positive_terms,
        negative_label: negative_terms,
    }


def train() -> dict[str, Any]:
    """Train the word + char_wb TF-IDF + LogisticRegression classifier with stratified split."""
    global model, insights_cache

    raw_data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    texts = [row[0] for row in raw_data]
    labels = [row[1] for row in raw_data]

    features = FeatureUnion(
        [
            ("word", TfidfVectorizer(sublinear_tf=True, ngram_range=(1, 2))),
            ("char", TfidfVectorizer(sublinear_tf=True, analyzer="char_wb", ngram_range=(3, 5))),
        ]
    )
    clf = make_pipeline(
        features,
        LogisticRegression(max_iter=500, class_weight="balanced"),
    )

    x_train, x_test, y_train, y_test = train_test_split(
        texts,
        labels,
        test_size=TEST_SIZE,
        random_state=RANDOM_STATE,
        stratify=labels,
    )
    clf.fit(x_train, y_train)
    preds = clf.predict(x_test)

    classifier: LogisticRegression = clf.named_steps["logisticregression"]
    spam_idx = list(classifier.classes_).index("spam")
    proba = clf.predict_proba(x_test)[:, spam_idx]
    y_bin = [1 if y == "spam" else 0 for y in y_test]

    acc = float(accuracy_score(y_test, preds))
    prec = float(precision_score(y_test, preds, pos_label="spam", zero_division=0))
    rec = float(recall_score(y_test, preds, pos_label="spam", zero_division=0))
    f1 = float(f1_score(y_test, preds, pos_label="spam", zero_division=0))
    auc = float(roc_auc_score(y_bin, proba))
    tn, fp, fn, tp = (
        int(v) for v in confusion_matrix(y_test, preds, labels=["ham", "spam"]).ravel()
    )

    counts = Counter(labels)
    word_vec, _ = _extract_word_slice(clf)
    char_vec: TfidfVectorizer = dict(clf.named_steps["featureunion"].transformer_list)["char"]
    word_vocab_size = int(len(word_vec.vocabulary_))
    char_vocab_size = int(len(char_vec.vocabulary_))
    total_vocab_size = word_vocab_size + char_vocab_size

    report = f"Accuracy {acc:.4f} • F1 {f1:.4f} • {len(x_train)} training / {len(x_test)} test"
    METRICS_PATH.write_text(report, encoding="utf-8")
    joblib.dump(clf, MODEL_PATH)

    insights: dict[str, Any] = {
        "summary": report,
        "algorithm": "Word (1–2) + Char (3–5) TF-IDF + Class-Balanced Logistic Regression",
        "split": {
            "trainCount": len(x_train),
            "testCount": len(x_test),
            "totalCount": len(texts),
            "ratio": "80 / 20 (stratified)",
            "seed": RANDOM_STATE,
        },
        "classDistribution": {
            "ham": int(counts.get("ham", 0)),
            "spam": int(counts.get("spam", 0)),
        },
        "metrics": {
            "accuracy": round(acc, 4),
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1": round(f1, 4),
            "rocAuc": round(auc, 4),
        },
        "confusionMatrix": {
            "trueHam": tn,
            "falseSpam": fp,
            "missedSpam": fn,
            "trueSpam": tp,
        },
        "thresholdCurve": _compute_threshold_curve(y_bin, proba),
        "vocabularySize": total_vocab_size,
        "wordVocabularySize": word_vocab_size,
        "charVocabularySize": char_vocab_size,
        "topTerms": _compute_top_terms(word_vec, classifier, limit=16),
        "source": config["source"],
    }

    INSIGHTS_PATH.write_text(json.dumps(insights, indent=2), encoding="utf-8")
    model = clf
    insights_cache = insights
    print(f"{name} {report}")
    return insights


def _get_model() -> Pipeline:
    global model
    if model is None:
        if not MODEL_PATH.exists():
            train()
        else:
            model = joblib.load(MODEL_PATH)
    assert model is not None
    return model


def _get_metrics_text() -> str:
    if not METRICS_PATH.exists():
        train()
    return METRICS_PATH.read_text(encoding="utf-8").strip()


def _get_insights() -> dict[str, Any]:
    global insights_cache
    if insights_cache is None:
        if not INSIGHTS_PATH.exists() or not MODEL_PATH.exists():
            return train()
        insights_cache = json.loads(INSIGHTS_PATH.read_text(encoding="utf-8"))
    return insights_cache


def predict(text: str) -> dict[str, Any]:
    """Classify a message and return verdict, probabilities, and word-level explanations."""
    clf = _get_model()
    union: FeatureUnion = clf.named_steps["featureunion"]
    classifier: LogisticRegression = clf.named_steps["logisticregression"]
    word_vec, word_offset = _extract_word_slice(clf)

    full_vector = union.transform([text])
    matched_count = int(full_vector.nnz)

    if matched_count == 0:
        return {
            "result": "Unknown — review manually",
            "label": "unknown",
            "confidence": None,
            "probabilities": {"spam": 0.0, "ham": 0.0},
            "matchedTerms": 0,
            "signals": [],
            "notes": [
                "None of the words or character patterns matched the trained SMS corpus.",
                "Review the sender and any links manually before trusting this message.",
            ],
            "rows": [],
        }

    pred_label = str(clf.predict([text])[0])
    proba = clf.predict_proba([text])[0]
    classes = [str(c) for c in classifier.classes_]
    prob_map = {cls: round(float(p), 4) for cls, p in zip(classes, proba)}
    confidence = round(float(prob_map.get(pred_label, 0.0)), 4)

    # Extract readable word/bigram contributions from the word TF-IDF slice
    word_vector = word_vec.transform([text])
    feature_names = word_vec.get_feature_names_out()
    word_coefs = classifier.coef_[0][word_offset : word_offset + len(feature_names)]
    pos_class = classes[1]
    neg_class = classes[0]
    row = word_vector.tocoo()
    scored_tokens = []
    for idx, val in zip(row.col, row.data):
        contrib = float(val * word_coefs[idx])
        scored_tokens.append(
            {
                "term": str(feature_names[idx]),
                "direction": pos_class if contrib >= 0 else neg_class,
                "contribution": round(abs(contrib), 4),
            }
        )
    scored_tokens.sort(key=lambda item: item["contribution"], reverse=True)
    top_signals = scored_tokens[:MAX_SIGNALS]

    notes = [
        f"Matched {matched_count} word/pattern {'feature' if matched_count == 1 else 'features'} from the training corpus.",
    ]
    if pred_label == "spam":
        if confidence >= 0.85:
            notes.append("High spam likelihood. Avoid replying, clicking links, or sharing personal details.")
        else:
            notes.append("Borderline spam signal. Verify the sender independently before acting.")
    else:
        if confidence >= 0.85:
            notes.append("Looks like an ordinary message based on language patterns.")
        else:
            notes.append("Low-confidence ham classification. Still double-check unexpected links or requests.")

    return {
        "result": pred_label,
        "label": pred_label,
        "confidence": confidence,
        "probabilities": {
            "spam": prob_map.get("spam", 0.0),
            "ham": prob_map.get("ham", 0.0),
        },
        "matchedTerms": matched_count,
        "signals": top_signals,
        "notes": notes,
        "rows": [],
    }


def _validate_message(raw_value: str) -> str:
    cleaned = raw_value.strip()
    if not cleaned or len(cleaned) > MAX_TEXT_LENGTH:
        raise HTTPException(
            status_code=422,
            detail=f"Enter a non-empty message up to {MAX_TEXT_LENGTH:,} characters.",
        )
    return cleaned


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    path = request.url.path

    # Block exposure of raw source files, source maps, and dotfiles
    lower_path = path.lower()
    if (
        lower_path.endswith(".map")
        or "/src/" in lower_path
        or lower_path.startswith("/src")
        or "/node_modules" in lower_path
        or ".." in path
        or any(segment.startswith(".") and len(segment) > 1 for segment in path.split("/"))
    ):
        return JSONResponse({"detail": "Not found"}, status_code=404)

    response: Response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self'; "
        "style-src 'self'; "
        "img-src 'self' data:; "
        "font-src 'self'; "
        "connect-src 'self'; "
        "base-uri 'self'; "
        "form-action 'self'; "
        "frame-ancestors 'none'"
    )

    if path.startswith("/assets/"):
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    elif path.startswith("/api/") or path in ("/config", "/run"):
        response.headers["Cache-Control"] = "no-store"

    return response


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": name}


@app.get("/api/config")
@app.get("/config")
def get_config() -> dict[str, Any]:
    return dict(config, metrics=_get_metrics_text())


@app.get("/api/insights")
def get_insights() -> dict[str, Any]:
    return _get_insights()


@app.post("/api/predict")
def predict_message(payload: PredictRequest) -> dict[str, Any]:
    cleaned = _validate_message(payload.message)
    return predict(cleaned)


@app.post("/api/predict-batch")
def predict_batch(payload: BatchPredictRequest) -> dict[str, Any]:
    cleaned = [msg.strip() for msg in payload.messages if msg and msg.strip()]
    if not cleaned:
        raise HTTPException(status_code=422, detail="Enter at least one non-empty message.")
    if len(cleaned) > MAX_BATCH_ITEMS:
        raise HTTPException(
            status_code=422, detail=f"Submit at most {MAX_BATCH_ITEMS} messages at once."
        )
    items = []
    for msg in cleaned:
        safe = _validate_message(msg)
        res = predict(safe)
        items.append(
            {
                "message": safe,
                "label": res["label"],
                "result": res["result"],
                "confidence": res["confidence"],
                "probabilities": res["probabilities"],
                "matchedTerms": res["matchedTerms"],
            }
        )
    counts = Counter(item["label"] for item in items)
    return {
        "total": len(items),
        "counts": {
            "spam": int(counts.get("spam", 0)),
            "ham": int(counts.get("ham", 0)),
            "unknown": int(counts.get("unknown", 0)),
        },
        "results": items,
    }


@app.post("/api/run")
@app.post("/run")
def run(values: list[str]) -> dict[str, Any]:
    if len(values) != len(config["fields"]):
        raise HTTPException(
            status_code=422,
            detail="Check input format and valid ranges.",
        )
    cleaned = _validate_message(values[0])
    return predict(cleaned)


def _serve_spa_index(status_code: int = 200) -> Response:
    index_file = FRONTEND_DIST / "index.html"
    if not index_file.is_file():
        return JSONResponse(
            {
                "detail": "Frontend production build not found. Run 'npm run build' inside frontend/.",
            },
            status_code=503,
        )
    return FileResponse(
        index_file,
        media_type="text/html; charset=utf-8",
        status_code=status_code,
        headers={"Cache-Control": "no-cache"},
    )


@app.get("/{full_path:path}")
def serve_frontend(full_path: str) -> Response:
    # Return JSON 404 for unknown API paths
    if full_path.startswith("api/"):
        return JSONResponse({"detail": "Not found"}, status_code=404)

    normalized = f"/{full_path}".rstrip("/") or "/"

    # Attempt to serve exact static file from production dist only
    if full_path:
        candidate = (FRONTEND_DIST / full_path).resolve()
        try:
            candidate.relative_to(FRONTEND_DIST.resolve())
        except ValueError:
            return JSONResponse({"detail": "Not found"}, status_code=404)

        if candidate.is_file() and candidate.suffix.lower() != ".map":
            return FileResponse(candidate)

        # Missing asset file -> real 404 (don't mask missing JS/CSS as HTML)
        if full_path.startswith("assets/") or "." in Path(full_path).name:
            return JSONResponse({"detail": "Not found"}, status_code=404)

    status = 200 if normalized in SPA_ROUTES else 404
    return _serve_spa_index(status_code=status)


if __name__ == "__main__":
    if "train" in sys.argv:
        train()
    else:
        import uvicorn

        if not MODEL_PATH.exists() or not INSIGHTS_PATH.exists():
            train()
        port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
        uvicorn.run(
            app,
            host="127.0.0.1",
            port=port,
            server_header=False,
        )
