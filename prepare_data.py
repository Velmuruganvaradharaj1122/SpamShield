"""Prepare local records from the official UCI SMS Spam Collection."""
from io import BytesIO
import json
import sys
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

URL = "https://archive.ics.uci.edu/static/public/228/sms+spam+collection.zip"

def main():
    with urlopen(URL, timeout=60) as response:
        archive = response.read()
    with ZipFile(BytesIO(archive)) as source:
        content = source.read("SMSSpamCollection").decode("utf-8")
    records = []
    seen = set()
    for line in content.splitlines():
        if "\t" not in line:
            continue
        label, text = line.split("\t", 1)
        text = text.strip()
        if label not in {"spam", "ham"} or not text or text in seen:
            continue
        seen.add(text)
        records.append([text, label])
    Path(__file__).with_name("data.json").write_text(
        json.dumps(records, ensure_ascii=False), encoding="utf-8"
    )
    print(f"Prepared {len(records)} messages.")

if __name__ == "__main__":
    main()
