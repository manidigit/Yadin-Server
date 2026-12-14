"""Verify migration 010 against a downloaded Android seed and a server delta from 136."""
import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def verify(seed, delta):
    sql = (ROOT / 'database/migrations/010_reviewed_contrasts.sql').read_text(encoding='utf8')
    expected = {key: (a, b) for key, a, b in re.findall(
        r"SELECT '([^']+)' AS rid, '([^']+)' AS aid, '([^']+)' AS bid", sql)}
    with (ROOT / 'archive/docs/review136/corrections.csv').open(encoding='utf8') as stream:
        expected.update({key: (a, b) for key, a, b, *_ in csv.reader(stream)})
    if len(expected) != 41 or seed['metadata']['seedRevision'] != 137:
        raise ValueError('Expected 41 reviewed edges and a revision 137 seed')
    changes = [x for x in delta['changes'] if x['revisionNumber'] == 137]
    endpoints = {i for p in expected.values() for i in p}
    if delta['hasMore'] or {x['conceptId'] for x in changes} != endpoints:
        raise ValueError('Incomplete change set or unexpected concepts')
    for records in (seed['data']['relations'], [r for x in changes for r in x['concept']['relations']]):
        matching = [r for r in records if r['id'] in expected]
        if len(matching) != len(expected) or {r['id'] for r in matching} != expected.keys():
            raise ValueError('Missing or duplicate edge')
        for r in matching:
            if (r['sourceConceptId'], r['targetConceptId']) != expected[r['id']] or not (
                r['relationType'] == 'CONTRAST' and r['isBidirectional']
            ):
                raise ValueError(r['id'])
    print('Verified', len(expected), 'edges across', len(endpoints), 'concepts')


if __name__ == '__main__':
    verify(*(json.loads(Path(p).read_text(encoding='utf8')) for p in sys.argv[1:]))
