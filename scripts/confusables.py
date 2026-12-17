"""Generate a review queue and guarded CONTRAST inserts for a published Yadin snapshot."""
import csv
import itertools
import re
import sys
import unicodedata
import uuid
from collections import defaultdict, Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / 'docs/CONFUSABLE_WORDS_ARCHITECTURE.md'
CSV = ROOT / 'docs/learning-priority/priority-matches-20-stages.csv'
ARTICLE = re.compile(r'^(?:el\s*/\s*la|la\s*/\s*el|los\s*/\s*las|las\s*/\s*los|un\s*/\s*una|el|la|los|las|un|una)\s+')
ACCENTS = str.maketrans('áéíóú', 'aeiou')
VOWELS = set('aeiouáéíóúü')


def norm(s):
    return ' '.join(unicodedata.normalize('NFC', s).lower().split()).strip('¡¿!?. ')


def sound(s, dialect=False):
    """Orthographic approximation for candidate ranking only, not IPA."""
    key = norm(s).replace('v', 'b')
    # Preserve ch and the pronounced vowel in güe/güi.
    key = re.sub(r'g(?=[eiéí])', 'j', key)
    key = re.sub(r'gu(?=[eiéí])', 'g', key)
    key = re.sub(r'qu(?=[eiéí])', 'k', key)
    key = re.sub(r'c(?![heiéí])', 'k', key)
    key = re.sub(r'(?<!c)h', '', key)
    if dialect:
        key = re.sub('c(?=[eiéí])|z', 's', key.replace('ll', 'y'))
    # Both Spain's distinción and seseo merge soft c with z.
    return re.sub(r'c(?=[eiéí])', 'z', key)


def candidates(words):
    scores = {}
    def offer(a, b, score, label):
        if a != b:
            pair = tuple(sorted((a, b)))
            scores[pair] = max(scores.get(pair, (0, '')), (score, label))

    for func, score, tag in [(lambda s: s.translate(ACCENTS), 90, 'accent'),
                             (sound, 85, 'sound'), (lambda s: sound(s, True), 75, 'dialect')]:
        buckets = defaultdict(list)
        for word in sorted(words):
            buckets[func(word)].append(word)
        for group in buckets.values():
            for a, b in itertools.combinations(group, 2):
                offer(a, b, score, tag)
    masks = defaultdict(list)
    for word in sorted(words):
        if len(word) < 3:
            continue
        for i in range(len(word)):
            short = word[:i] + word[i+1:]
            if short in words:
                offer(word, short, 60, 'edit')
            mask = (i, short)
            for other in masks[mask]:
                if (word[i] in VOWELS) == (other[i] in VOWELS):
                    offer(word, other, 60, 'edit')
            masks[mask].append(word)
            if i:
                swapped = word[:i-1] + word[i] + word[i-1] + word[i+1:]
                if swapped in words:
                    offer(word, swapped, 88, 'swap')
    return scores


def index(rows):
    exact, aliases = defaultdict(set), defaultdict(set)
    for cid, row in rows.items():
        name = norm(row['spanish_text'])
        exact[name].add(cid)
        core = ARTICLE.sub('', name)
        for variant in re.split(r'\s*/\s*', core):
            key = ARTICLE.sub('', variant)
            if key:
                aliases[key].add(cid)
    return exact, aliases


def reference(rows):
    exact, aliases = index(rows)
    def lookup(w):
        # A cleaned bare form can now collide with an established article form.
        # Do not silently prefer the recently cleaned ID for these pending pairs.
        if any(rows[cid]['spanish_text'].lower() == w for cid in exact.get(w, set())) and any(ARTICLE.sub('', norm(rows[cid]['spanish_text'])) == w
                              for cid in aliases.get(w, set()) - exact[w]):
            return exact.get(w, set()) | aliases.get(w, set())
        return exact.get(w) or aliases.get(w, set())
    edges, report = {}, []
    section = 0
    for line in DOC.read_text(encoding='utf8').splitlines():
        if line.startswith('## '):
            section = int(line.split()[1].rstrip('.')) if line.split()[1][0].isdigit() else 0
        if not line.startswith('| ') or ' · ' not in line or section == 0:
            continue
        forms = [norm(x) for x in line.split('|')[1].split(' · ')]
        if len(forms) != 2:
            report.append(('group', *forms))
            continue
        a, b = map(lookup, forms)
        if not a or not b:
            state = 'missing'
        elif len(a) != 1 or len(b) != 1:
            state = 'ambiguous'
        elif a == b:
            state = 'same-id'
        elif section not in {1, 2, 3, 4, 5, 7}:
            state = 'context'
        else:
            pair = tuple(sorted((next(iter(a)), next(iter(b)))))
            state = 'duplicate' if pair in edges else 'matched'
            edges[pair] = ' ↔ '.join(forms)
        report.append((state, *forms))
    return edges, report


def sql(rows, edges):
    def literal(value):
        if not re.fullmatch(r"[a-zA-ZáéíóúÁÉÍÓÚüÜñÑ0-9 /¿?¡!.↔-]+", value):
            raise ValueError(value)
        return "'" + value + "'"
    selects = []
    for (a, b), label in sorted(edges.items()):
        rid = uuid.uuid5(uuid.NAMESPACE_URL, f'yadin:contrast:{a}:{b}')
        left, right = (literal(rows[x]['spanish_text']) for x in (a, b))
        selects.append(f"SELECT '{rid}' AS rid, {literal(a)} AS aid, {literal(b)} AS bid, {left} AS lhs, {right} AS rhs, {literal(label)} AS label")
    if not selects:
        raise ValueError("No matching pairs")
    return """-- Reviewed reference pairs only. Preserve existing links and tombstones.
INSERT INTO concept_relations
(public_id,source_concept_id,source_concept_public_id,target_concept_id,target_concept_public_id,
 relation_type,is_bidirectional,confidence,source,note)
SELECT p.rid,a.id,a.public_id,b.id,b.public_id,'CONTRAST',1,0.95,'SEED',p.label
FROM (
""" + "\nUNION ALL\n".join(selects) + """
) p
JOIN concepts a ON a.public_id=p.aid AND a.owner_user_id IS NULL AND a.active=1
JOIN concepts b ON b.public_id=p.bid AND b.owner_user_id IS NULL AND b.active=1
WHERE EXISTS (SELECT 1 FROM contents WHERE concept_id=a.id AND language_code='es' AND HEX(content_text)=HEX(p.lhs))
AND EXISTS (SELECT 1 FROM contents WHERE concept_id=b.id AND language_code='es' AND HEX(content_text)=HEX(p.rhs))
AND NOT EXISTS (
 SELECT 1 FROM concept_relations r WHERE r.owner_user_id IS NULL
 AND r.relation_type IN ('CONTRAST','SYNONYM','ANTONYM')
 AND ((r.source_concept_id=a.id AND r.target_concept_id=b.id)
 OR (r.source_concept_id=b.id AND r.target_concept_id=a.id))
);
"""


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    with CSV.open(encoding='utf-8-sig', newline='') as stream:
        data = list(csv.DictReader(stream))
    rows = {r['concept_id']: r for r in data}
    assert len(data) == len(rows)
    edges, report = reference(rows)
    _, aliases = index(rows)
    words = {w for w in aliases if w.isalpha()}
    scored = candidates(words)
    def rank(pair):
        return (-scored[pair][0], min(int(rows[x]['stage']) for w in pair for x in aliases[w]), pair)
    with (out / 'candidates.csv').open('w', encoding='utf8', newline='') as f:
        writer = csv.writer(f)
        writer.writerow(['left', 'right', 'score', 'reason'])
        for pair in sorted(scored, key=rank):
            writer.writerow([*pair, *scored[pair]])
    with (out / 'reference.csv').open('w', encoding='utf8', newline='') as f:
        csv.writer(f).writerows(report)
    (out / 'contrast.sql').write_text(sql(rows, edges), encoding='utf8')
    print(len(rows), len(scored), len(edges), Counter(r[0] for r in report))


if __name__ == '__main__':
    main(Path(sys.argv[1]))
