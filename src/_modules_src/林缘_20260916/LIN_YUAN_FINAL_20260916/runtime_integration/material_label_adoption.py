"""Independent adoption decisions; the source sensory library is never rewritten."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

POLICY_VERSION = 'MATERIAL_LABEL_ADOPTION_V1'
CORE_LIBRARY = 'SUNSHINE_25_CORE_LIBRARY.json'
REVIEW_FILE = 'SUNSHINE_25_CORE_LABEL_REVIEW.json'
PENDING = 'EVIDENCE_PENDING_REVIEW'


class MaterialLabelAdoption:
    def __init__(self, library_path: Path, payload: dict):
        self.snapshot = None
        self.records = {}
        # This review is bound to the 25-material source, not the historical 473 library.
        if library_path.name != CORE_LIBRARY:
            return
        path = library_path.with_name(REVIEW_FILE)
        if not path.is_file():
            raise ValueError('MATERIAL_LABEL_REVIEW_MISSING')
        raw = path.read_bytes()
        review = json.loads(raw)
        if (review.get('schema_version') != POLICY_VERSION
                or review.get('library_file') != library_path.name
                or review.get('library_sha256') != hashlib.sha256(library_path.read_bytes()).hexdigest()):
            raise ValueError('MATERIAL_LABEL_REVIEW_LIBRARY_MISMATCH')
        for entry in review.get('records', []):
            mid, dimension = entry['supplier_material_id'], entry['dimension']
            profile = payload['profiles'].get(mid, {})
            label = profile.get('feeling_24d', {}).get(dimension, {})
            key = (mid, dimension)
            if (key in self.records
                    or profile.get('canonical_identity', {}).get('cas') != entry['cas']
                    or label.get('value') != entry['raw_value']
                    or label.get('score') != entry['raw_score']
                    or entry.get('status') != PENDING
                    or not entry.get('reason_code')):
                raise ValueError('MATERIAL_LABEL_REVIEW_BINDING_INVALID')
            self.records[key] = entry
        if not self.records or len(self.records) != review.get('record_count'):
            raise ValueError('MATERIAL_LABEL_REVIEW_INCOMPLETE')
        self.snapshot = {'file': path.name, 'sha256': hashlib.sha256(raw).hexdigest(),
                         'policyVersion': POLICY_VERSION, 'reviewId': review['review_id']}

    def decision(self, mid: str, dimension: str) -> dict:
        entry = self.records.get((mid, dimension))
        if entry:
            return {'adoption_status': PENDING, 'used_for_feeling': False,
                    'adoption_reason': entry['reason_code'], 'review_id': entry['review_id'],
                    'review_basis': entry['review_basis']}
        # This preserves existing research use, without claiming independent verification.
        return {'adoption_status': 'EXISTING_RESEARCH_LABEL', 'used_for_feeling': True}
