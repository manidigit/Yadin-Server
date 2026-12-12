"""Rebuild affected entries from the published CSV without guessing missing grammar roles."""
import csv
import re
from pathlib import Path
from classify_20_stages import classify_item, load_manual_stages, strip_leading_article, tokenize_words

root = Path(__file__).resolve().parents[1]
csv_path = root / 'docs/learning-priority/priority-matches-20-stages.csv'
web = root / 'web/js/domain/priorityPilot.js'
android = root / 'android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/PriorityPilot.kt'
manual = load_manual_stages()
with csv_path.open(encoding='utf-8', newline='') as stream:
    header, *rows = csv.reader(stream)
ids = {r[0] for r in rows}
assert len(rows) == len(ids) == 13459 and manual.keys() <= ids
lex = {}
changes = []
for r in rows:
    cid, old, name, kind, diff, category = r
    if kind == 'WORD':
        r[2] = name.rstrip(' /') or name
        tokens = tokenize_words(strip_leading_article(r[2].lower()))
        if len(tokens) == 1:
            lex[tokens[0]] = min(int(old), lex.get(tokens[0], 20))
for r in rows:
    cid, old, name, kind, diff, category = r
    compound = re.match(r'^(el\s*/\s*la|la\s*/\s*el|los\s*/\s*las|las\s*/\s*los|un\s*/\s*una)\s+', name, re.I)
    if not (compound or manual.get(cid) in (1, 2)):
        continue
    item = dict(id=cid, contents=[dict(languageCode='es', text=name)],
                entryType=kind, defaultDifficulty=diff, categoryId=1)
    stage = classify_item(item, {1: category or 'بدون دسته'}, {}, manual, lex)
    if compound or stage == manual.get(cid):
        r[1] = str(stage)
    if old != r[1]:
        changes.append((name, old, r[1]))
        tokens = tokenize_words(strip_leading_article(name.lower()))
        if len(tokens) == 1:
            lex[tokens[0]] = int(r[1])
for r in rows:
    cid, old, name, kind, diff, category = r
    if kind == "WORD" or not re.match(r"^(?:añadir|poner|cortar|mezclar|freír|hervir|lavar|limpiar|apagar|encender|alquilar|cambiar|actualizar|apoyar)\b", name, re.I):
        continue
    if old == '6' and len(tokenize_words(name)) <= 4:
        item = dict(id=cid, contents=[dict(languageCode='es', text=name)],
                    entryType=kind, defaultDifficulty=diff, categoryId=1)
        stage = classify_item(item, {1: category or 'بدون دسته'}, {}, manual, lex)
        if stage > 6:
            changes.append((name, old, str(stage)))
            r[1] = str(stage)
rows.sort(key=lambda r: int(r[1]))
groups = [[r[0] for r in rows if int(r[1]) == i] for i in range(1, 21)]
assert all(groups) and sum(map(len, groups)) == len(ids)
assert '97584a76-8443-5ad6-8853-3ba87477e6c8' in groups[17]
js = web.read_text()
kt = android.read_text()
for i, group in enumerate(groups, 1):
    js, count = re.subn(rf'  // Stage {i}: \d+ concepts\n  "[^"]+"',
                       f'  // Stage {i}: {len(group)} concepts\n  "{",".join(group)}"', js)
    assert count == 1
    method = f'private fun stage{i:02d}(): List<String> = buildList({len(group)}) {{\n'
    for k in range(0, len(group), 900):
        method += '        addAll("' + ','.join(group[k:k+900]) + '".split(\',\'))\n'
    kt, count = re.subn(rf'private fun stage{i:02d}\(\).*?\n    }}', method + '    }', kt, flags=re.S)
    assert count == 1
for source in (js, kt):
    assert re.findall('[a-f0-9-]{36}', source) == [r[0] for r in rows]
with csv_path.open('w', encoding='utf-8', newline='') as stream:
    csv.writer(stream).writerows([header, *rows])
web.write_text(js)
android.write_text(kt)
print(len(changes), list(map(len, groups)), changes[:10])
