"""Refresh public, material-specific evidence. No supplier production claims."""
from __future__ import annotations
import concurrent.futures, hashlib, json, time, urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'perfumer_core/vendor/frozen/lin_yuan/evidence/public_compounds'

def strings(info):
    value = info.get('Value', {})
    return [x.get('String', '') for x in value.get('StringWithMarkup', [])]

def extract(data):
    facts, synonyms = [], []
    refs = {x['ReferenceNumber']: x for x in data['Record'].get('Reference', [])}
    def walk(node, headings):
        if not isinstance(node, dict): return
        path = headings + [node['TOCHeading']] if node.get('TOCHeading') else headings
        heading = '/'.join(path)
        for info in node.get('Information', []):
            texts = strings(info)
            if path and path[-1] in {'Depositor-Supplied Synonyms', 'IUPAC Name', 'Title'}:
                synonyms.extend(texts)
            if path and path[-1] in {'Odor', 'Physical Description', 'FEMA Flavor Profile', 'Fragrances', 'Use and Manufacturing', 'Industry Uses', 'Consumer Uses'}:
                for quote in texts:
                    facts.append({'heading': heading, 'quote': quote, 'reference': refs.get(info.get('ReferenceNumber'), {}), 'evidence_type': 'DIRECT_EVIDENCE'})
        for child in node.get('Section', []): walk(child, path)
    walk(data['Record'], [])
    return facts, sorted(set(synonyms))

def refresh(cid):
    path = DEST / f'{cid}.json'
    if path.exists(): return 'cached'
    url = f'https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/compound/{cid}/JSON'
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'SUNSHINE-material-research/1.0'}), timeout=25) as response:
                raw = response.read()
            data = json.loads(raw); facts, synonyms = extract(data)
            record = {'cid': cid, 'title': data['Record'].get('RecordTitle'), 'url': url,
                      'retrieved_at': datetime.now(timezone.utc).isoformat(), 'response_sha256': hashlib.sha256(raw).hexdigest(),
                      'facts': facts, 'exact_synonyms': synonyms, 'production_specification_claim': False}
            path.write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding='utf-8')
            return 'retrieved'
        except Exception as exc:
            error = str(exc); time.sleep(min(2 ** attempt, 4))
    return f'error:{cid}:{error}'

def main():
    DEST.mkdir(parents=True, exist_ok=True)
    cache = json.loads((DEST.parent/'original_pubchem_cache.json').read_text(encoding='utf-8'))
    ids = {x.get('property', {}).get('CID') for x in cache.values()} - {None}
    extra = DEST.parent/'catalog_corrections.json'
    if extra.exists(): ids.update(x['cid'] for x in json.loads(extra.read_text(encoding='utf-8')) if x.get('cid'))
    statuses = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        for i, result in enumerate(pool.map(refresh, sorted(ids)), 1):
            statuses.append(result)
            if i % 20 == 0 or result.startswith('error'): print(i, '/', len(ids), result, flush=True)
    print('completed', len(ids), 'errors', [x for x in statuses if x.startswith('error')], flush=True)

if __name__ == '__main__': main()
