/** Append-only review supplements. Never rewrite the certificate or sealed formula. */
import { createHash, randomUUID } from 'node:crypto';
import { PersistentMap, database, transaction } from './storage.js';
import { sanitizeFormulaAssessment, sanitizeExecutionAudit, type FormulaAssessment } from './formula-assessment.js';

interface Review {
  id: string; certificateId: string; assetId: string; taskId: string; createdAt: string;
  certificateRecordSha256: string; idempotencyKey: string;
  method: 'SAVED_RECORD_REVIEW'; assessment: FormulaAssessment;
  limitations: string[]; executionAudit?: Record<string, unknown>;
}
const reviews = new PersistentMap<Review>('certificate-reviews');
const digest = (text: string) => createHash('sha256').update(text).digest('hex');
function certificateDigest(id: string): string {
  const row = database.prepare("SELECT value FROM records WHERE namespace='certificates' AND id=?").get(id);
  if (!row) throw new Error('REVIEW_CERTIFICATE_NOT_FOUND');
  return digest(row.value);
}

export function appendCertificateReview(input: Omit<Review, 'id' | 'createdAt' | 'method' | 'assessment'> & { assessment: unknown }): Review {
  return transaction(() => {
    if (certificateDigest(input.certificateId) !== input.certificateRecordSha256) throw new Error('REVIEW_CERTIFICATE_CHANGED');
    const assetRow = database.prepare("SELECT value FROM records WHERE namespace='assets' AND id=?").get(input.assetId);
    const orderRows = database.prepare("SELECT value FROM records WHERE namespace='orders' AND json_extract(value,'$.assetId')=?").all(input.assetId);
    if (!assetRow || JSON.parse(assetRow.value).certificateId !== input.certificateId
      || !orderRows.some((r: { value: string }) => JSON.parse(r.value).creationJobId === input.taskId)) throw new Error('REVIEW_BINDING_INVALID');
    const assessment = sanitizeFormulaAssessment(input.assessment);
    if (!assessment) throw new Error('REVIEW_ASSESSMENT_INVALID');
    const old = [...reviews.values()].find(r => r.certificateId === input.certificateId && r.idempotencyKey === input.idempotencyKey);
    if (old) {
      if (JSON.stringify(old.assessment) !== JSON.stringify(assessment) || old.certificateRecordSha256 !== input.certificateRecordSha256) throw new Error('REVIEW_IDEMPOTENCY_CONFLICT');
      return old;
    }
    const stored: Review = { ...input, assessment, id: `review_${randomUUID().replaceAll('-', '')}`,
      createdAt: new Date().toISOString(), method: 'SAVED_RECORD_REVIEW', executionAudit: sanitizeExecutionAudit(input.executionAudit) };
    reviews.set(stored.id, stored);
    return stored;
  });
}

/** Caller enforces creator account access, same as input/evidence fields. */
export function publicCertificateReviews(certificateId: string, assetId: string) {
  if (!database.prepare("SELECT 1 FROM records WHERE namespace='certificates' AND id=?").get(certificateId)) return [];
  const currentDigest = certificateDigest(certificateId);
  return [...reviews.values()].filter(r => r.certificateId === certificateId && r.assetId === assetId)
    .sort((a,b) => a.createdAt.localeCompare(b.createdAt)).map(r => ({
      id: r.id, certificateId: r.certificateId, assetId: r.assetId, taskId: r.taskId,
      createdAt: r.createdAt, method: r.method,
      bindingStatus: r.certificateRecordSha256 === currentDigest ? 'MATCH' : 'CHANGED',
      assessment: r.certificateRecordSha256 === currentDigest ? sanitizeFormulaAssessment(r.assessment) : null,
      limitations: r.limitations.filter(x => ['HISTORICAL_VALIDATION_NOT_RECORDED','LIBRARY_SNAPSHOT_NOT_RECORDED',
        'CURRENT_CATALOG_DIAGNOSTIC','NO_PHYSICAL_VALIDATION'].includes(x)),
    }));
}
