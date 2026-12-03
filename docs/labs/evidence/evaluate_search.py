from pathlib import Path
from difflib import SequenceMatcher
from collections import defaultdict
import csv, json, math, sys, time, unicodedata
from sklearn.feature_extraction.text import TfidfVectorizer

def norm(value):
    return unicodedata.normalize('NFKC', value).casefold()

base = Path(__file__).resolve().parent
root = base.parents[2]
books = json.loads((root / 'dist/books.json').read_text(encoding='utf-8'))
short = [norm(f'{b[1]} {b[2]}') for b in books]
long = [norm(f'{b[1]} {b[1]} {b[2]} {b[3]} {b[6]}') for b in books]
model = TfidfVectorizer(analyzer='char_wb', ngram_range=(2, 4))
matrix = model.fit_transform(long)

def rank(query, method):
    query = norm(query)
    if method == 'baseline':
        return [b[0] for b, t in zip(books, short) if all(w in t for w in query.split())][:3]
    if method == 'fuzzy':
        scores = [max(SequenceMatcher(None, query, norm(b[1])).ratio(), SequenceMatcher(None, query, norm(b[2])).ratio()) for b in books]
        threshold = 0.60
    else:
        scores = (matrix @ model.transform([query]).T).toarray().ravel()
        threshold = 0.12
    return [books[i][0] for i in sorted(range(len(books)), key=lambda i: -scores[i]) if scores[i] >= threshold][:3]

with (base / 'search-benchmark.csv').open(encoding='utf-8-sig') as src:
    cases = list(csv.DictReader(src))
results = {}
for method in ('baseline', 'fuzzy', 'tfidf'):
    rows = []
    for case in cases:
        q = case['Сұраныс']
        expected = [int(x) for x in case['Күтілетін ID'].split()]
        started = time.perf_counter_ns()
        found = rank(q, method)
        rows.append({'query': q, 'expected': expected, 'found': found, 'ok': bool(set(expected)&set(found)) if expected else not found, 'ms': round((time.perf_counter_ns()-started)/1e6, 4)})
    results[method] = rows
print(json.dumps(results, ensure_ascii=False, indent=2))
