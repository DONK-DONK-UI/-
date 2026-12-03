import json, urllib.request, urllib.parse
from pathlib import Path

root = Path(__file__).resolve().parents[1] / 'perfumer_core/vendor/frozen/lin_yuan/evidence'
path = root / 'catalog_corrections.json'
corrections = json.loads(path.read_text(encoding='utf-8'))
for row in corrections:
    cas = row['cas']
    url = f'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/{cas}/property/Title,IUPACName/JSON'
    try:
        with urllib.request.urlopen(url, timeout=25) as response: data = json.load(response)
        props = data['PropertyTable']['Properties']
        if len(props) == 1:
            row.update(cid=props[0]['CID'], name=props[0]['Title'], identity_status='VERIFIED', identity_url=url)
        else: row['identity_status'] = 'CONFLICT'
    except Exception as exc: row['error'] = str(exc)
    print(row['supplier_material_id'], row['identity_status'], flush=True)
path.write_text(json.dumps(corrections, ensure_ascii=False, indent=2), encoding='utf-8')
