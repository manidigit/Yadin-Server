"""Export only reviewed Android release notes from the project changelog."""
import json
import re
import sys
from pathlib import Path


def catalog(text):
    entries = {}
    pattern = r"<!-- android:((?:\d+:)?[\d.]+):(fa|en) -->\s*(.*?)\s*<!-- /android -->"
    blocks = re.findall(pattern, text, flags=re.S)
    if len(blocks) != text.count("<!-- android:"):
        raise ValueError("Malformed Android release notes")
    for key, language, note in blocks:
        fields = entries.setdefault(key, {})
        field = "releaseNotes" + language.title()
        if field in fields or not 0 < len(note) <= 2000 or "<!--" in note:
            raise ValueError(f"Invalid or duplicate release notes for {key} {language}")
        fields[field] = note
    return entries


if __name__ == "__main__":
    data = catalog(Path("CHANGELOG.md").read_text(encoding="utf-8"))
    Path(sys.argv[1]).write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
