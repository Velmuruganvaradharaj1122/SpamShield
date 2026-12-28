"""Verification suite for SpamShield backend API, model quality, security headers, and SPA serving."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app import FRONTEND_DIST, app, config, name, train


def run_tests() -> None:
    insights = train()
    assert insights["metrics"]["accuracy"] >= 0.98, insights["metrics"]
    assert insights["metrics"]["f1"] >= 0.94, insights["metrics"]
    assert insights["metrics"]["rocAuc"] >= 0.99, insights["metrics"]

    with TestClient(app) as client:
        # Config endpoints (legacy & /api)
        for endpoint in ("/config", "/api/config"):
            res = client.get(endpoint)
            assert res.status_code == 200, res.text
            assert res.json()["name"] == name

        # Health & insights endpoints
        assert client.get("/api/health").status_code == 200
        ins_res = client.get("/api/insights")
        assert ins_res.status_code == 200
        ins = ins_res.json()
        assert ins["vocabularySize"] > 10000
        assert ins["wordVocabularySize"] > 5000
        assert isinstance(ins.get("thresholdCurve"), list) and len(ins["thresholdCurve"]) >= 10
        assert "stratified" in ins["split"]["ratio"]
        assert "spam" in ins["topTerms"] and "ham" in ins["topTerms"]

        # Blank input rejection
        assert client.post("/run", json=[""]).status_code == 422
        assert client.post("/run", json=["   "]).status_code == 422
        assert client.post("/api/predict", json={"message": ""}).status_code == 422
        assert client.post("/api/predict-batch", json={"messages": ["  "]}).status_code == 422

        # Batch prediction endpoint
        batch_res = client.post(
            "/api/predict-batch",
            json={
                "messages": [
                    "Claim your free prize now!",
                    "Hey, see you at lunch tomorrow.",
                    "§¶†‡¤",
                ]
            },
        )
        assert batch_res.status_code == 200, batch_res.text
        batch = batch_res.json()
        assert batch["total"] == 3
        assert batch["counts"]["spam"] == 1
        assert batch["counts"]["ham"] == 1
        assert batch["counts"]["unknown"] == 1

        # Unknown API route
        assert client.get("/api/does-not-exist").status_code == 404

        # Sample prediction
        sample_msg = config["sample"][0]
        pred_res = client.post("/run", json=[sample_msg])
        assert pred_res.status_code == 200, pred_res.text
        pred = pred_res.json()
        assert pred["result"] == "spam", pred
        assert pred["matchedTerms"] > 0
        assert isinstance(pred["signals"], list) and len(pred["signals"]) > 0

        # Structured predict endpoint (ham & unknown)
        ham_res = client.post("/api/predict", json={"message": "Hey, see you at dinner tonight!"})
        assert ham_res.status_code == 200
        assert ham_res.json()["label"] == "ham"

        unk_res = client.post("/api/predict", json={"message": "§¶†‡¤"})
        assert unk_res.status_code == 200
        assert unk_res.json()["label"] == "unknown"

        # Security: docs disabled by default in production mode + raw sources/maps blocked
        for blocked in (
            "/docs",
            "/redoc",
            "/openapi.json",
            "/app.js.map",
            "/assets/fake.js.map",
            "/src/js/main.js",
            "/.env",
            "/node_modules/vite",
        ):
            assert client.get(blocked).status_code == 404, f"Expected 404 for {blocked}"

        # Verify security headers on API response
        headers = pred_res.headers
        assert headers.get("x-content-type-options") == "nosniff"
        assert headers.get("x-frame-options") == "DENY"
        assert "script-src 'self'" in headers.get("content-security-policy", "")

        # Verify SPA routes when production build exists
        if (FRONTEND_DIST / "index.html").is_file():
            for route in ("/", "/history", "/model", "/guide"):
                r = client.get(route)
                assert r.status_code == 200, f"Route {route} failed: {r.status_code}"
                assert "text/html" in r.headers.get("content-type", "")
            assert client.get("/nonexistent-page").status_code == 404

        print(
            f"{name} tests passed:",
            f"acc={insights['metrics']['accuracy']}",
            f"f1={insights['metrics']['f1']}",
            f"auc={insights['metrics']['rocAuc']}",
            f"sample={pred['result']} ({pred['confidence']})",
        )


if __name__ == "__main__":
    run_tests()
