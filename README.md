# SpamShield

SMS spam classification with TF-IDF, class-balanced logistic regression and FastAPI.

Check a message for spam. Local, single-user demonstration. No external AI service, API key or GPU required.

## Start locally

Use Python 3.12 from this folder. On Windows activate with `.venv\Scripts\activate.bat` in Command Prompt instead of the source line. Installation requires internet access once.

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python prepare_data.py
python app.py train
python test.py
python app.py 8808
```

Open http://127.0.0.1:8808/ and try the prefilled example or sample file. Stop with Ctrl+C. Keep the same port to retain browser data.

Paste one English SMS. The decision is spam or ham (ordinary message). Unknown vocabulary needs manual review. Accuracy alone can hide missed spam. Treat all dataset messages as inert text.

## Model and evaluation

UCI SMS Spam Collection, Almeida & Hidalgo, doi:10.24432/C5CC84, CC BY 4.0. Deduplicated texts.

Run prepare_data.py to download the official corpus and generate local input/label pairs. Raw SMS messages stay outside Git. The reference evaluation is from the original local dataset; corpus and preprocessing differences may change the result. TF-IDF followed by class-balanced logistic regression. A seeded 80/20 split uses seed 42. Training starts from scratch on CPU. Run `python app.py train` with the server stopped to regenerate local.joblib and metrics.txt. Only load models you trained yourself. The server also trains automatically on first run.

Measured locally with Python 3.12

**Accuracy 0.9767 • 4128 training / 1032 test**

Accuracy is the fraction correctly classified. MAE is mean absolute prediction error. See app.py for feature extraction and validation. Use only non-sensitive test examples. Any ledger, ticket, kitchen or board entries are saved in browser local storage and can be cleared there. Corrections do not automatically retrain the model.

## Files and tests

- app.py contains training, inference and a loopback-only FastAPI server.
- index.html contains the interface, CSS and browser logic.
- config.json defines labels, example values and provenance.
- requirements.txt lists dependencies.
- test.py retrains and verifies the web routes, blank input rejection and sample prediction. Run with Python assertions enabled.
- GET /config returns UI settings. POST /run accepts a JSON array of strings in field order. Image input uses base64. Open /docs for the schema.

## Dataset attribution

Almeida, T. and Hidalgo, J. (2011), SMS Spam Collection, UCI Machine Learning Repository. DOI: [10.24432/C5CC84](https://doi.org/10.24432/C5CC84). The [source corpus](https://archive.ics.uci.edu/dataset/228/sms+spam+collection) uses [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The preparation script trims whitespace and deduplicates messages.

## Portfolio

[Velmurugan V — AI & Software Engineering Lab](https://velmuruganvaradharaj1122.github.io/MY_portfolio/#projects)
