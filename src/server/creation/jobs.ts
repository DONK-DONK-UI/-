import crypto from 'node:crypto';
import { reserveModelCall } from './admission.js';
import path from 'node:path';
import fs from 'node:fs';
import { database, databaseFile, PersistentMap, transaction } from '../storage.js';
import type { FormulaAssessment } from '../formula-assessment.js';
export type CreationStage = 'RECEIVED' | 'UNDERSTANDING' | 'FORMULATING' | 'SAVING' | 'READY' | 'FAILED' | 'INTERRUPTED';
export interface CreationJob {
  id: string; userId: string; inputDigest: string; idempotencyKey?: string;
  status: CreationStage; createdAt: string; updatedAt: string;
  orderId?: string; errorCode?: string; attempts: number; leaseUntil?: number; leaseToken?: string;
  response?: Record<string, unknown>;
  formulaAssessment?: FormulaAssessment;
  /** 未匹配时给用户看的最近预制香（仅公开字段，供许愿弹窗使用）。 */
  nearestPreset?: { preset_id?: string; name?: string; starting_price_text?: string };
}
export const jobs = new PersistentMap<CreationJob>('jobs', process.env.SUNSHINE_CREATION_JOB_FILE
  || path.join(process.cwd(), 'data', 'creation-jobs.json'));
const inputs = new PersistentMap<Record<string, any>>('private-inputs');
const originals = new PersistentMap<{ base64: string; sha256: string; size: number; uploadedAt: string }>('private-originals');
export function getOriginal(jobId: string, sourceId: string) { return originals.get(`${jobId}:${sourceId}`); }

function configuredBytes(name: string, fallback: number): number {
  const value = Number(process.env[name] || fallback);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

function originalUsage(userId: string, excludeId: string): { task: number; user: number; global: number } {
  return database.prepare(`WITH usage AS (
    SELECT substr(o.id,1,instr(o.id,':')-1) AS job_id, json_extract(o.value,'$.size') AS bytes,
      json_extract(j.value,'$.userId') AS user_id
    FROM records o LEFT JOIN records j ON j.namespace='jobs' AND j.id=substr(o.id,1,instr(o.id,':')-1)
    WHERE o.namespace='private-originals' AND o.id<>?
  ) SELECT coalesce(sum(CASE WHEN job_id=? THEN bytes ELSE 0 END),0) AS task,
    coalesce(sum(CASE WHEN user_id=? THEN bytes ELSE 0 END),0) AS user,
    coalesce(sum(bytes),0) AS global FROM usage`)
    .get(excludeId, excludeId.split(':', 1)[0], userId) as { task: number; user: number; global: number };
}

export function storeOriginal(jobId: string, userId: string, sourceId: string, bytes: Buffer) {
  return transaction(() => {
    const job = getCreationJob(jobId,userId);
    const input = inputs.get(jobId);
    if (!job || !input || !(input.images ?? []).some((i: any) => i.sourceId === sourceId)) throw new Error('SOURCE_NOT_FOUND');
    const recordId = `${jobId}:${sourceId}`;
    const prior = getOriginal(jobId,sourceId);
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    if (prior) {
      if (prior.sha256 !== sha256) throw new Error('ORIGINAL_IMMUTABLE');
      return { sha256: prior.sha256, size: prior.size, uploadedAt: prior.uploadedAt };
    }
    const usage = originalUsage(userId, recordId);
    const perTaskLimit = configuredBytes('SUNSHINE_ORIGINAL_TASK_LIMIT_BYTES', 100 * 1024 * 1024);
    const perFileLimit = configuredBytes('SUNSHINE_ORIGINAL_FILE_LIMIT_BYTES', 50 * 1024 * 1024);
    const perUserLimit = configuredBytes('SUNSHINE_ORIGINAL_USER_LIMIT_BYTES', 500 * 1024 * 1024);
    const globalLimit = configuredBytes('SUNSHINE_ORIGINAL_GLOBAL_LIMIT_BYTES', 5 * 1024 * 1024 * 1024);
    // Logical quotas count source bytes. Reserve additional room for base64,
    // SQLite pages and WAL so uploads cannot consume the transaction reserve.
    const disk = fs.statfsSync(path.dirname(databaseFile));
    const diskReserve = configuredBytes('SUNSHINE_STORAGE_RESERVE_BYTES', 512 * 1024 * 1024);
    if (!bytes.length || bytes.length > perFileLimit
      || usage.task + bytes.length > perTaskLimit
      || usage.user + bytes.length > perUserLimit
      || usage.global + bytes.length > globalLimit
      || disk.bavail * disk.bsize - bytes.length * 3 < diskReserve)
      throw new Error('ORIGINAL_STORAGE_LIMIT');
    const record = { base64: bytes.toString('base64'), sha256,
      size: bytes.length, uploadedAt: new Date().toISOString() };
    originals.set(recordId,record);
    return { sha256: record.sha256, size: record.size, uploadedAt: record.uploadedAt };
  });
}

export function submitCreation(userId: string, inputDigest: string, input: Record<string, any>, idempotencyKey: string): CreationJob {
  return transaction(() => {
    const prior = Array.from(jobs.values()).find(j => j.userId === userId && j.idempotencyKey === idempotencyKey);
    if (prior) {
      if (prior.inputDigest !== inputDigest) throw new Error('IDEMPOTENCY_CONFLICT');
      return prior;
    }
    const pending = Array.from(jobs.values()).filter(j => !['READY','FAILED','INTERRUPTED'].includes(j.status));
    if (pending.filter(j => j.userId === userId).length >= 2 || pending.length >= 100) throw new Error('CREATION_QUEUE_FULL');
    // Only charge new jobs after idempotency and queue checks.
    reserveModelCall('creation', userId);
    const ts = new Date().toISOString();
    const job: CreationJob = { id: `cr_${crypto.randomUUID().replace(/-/g,'')}`, userId, inputDigest, idempotencyKey,
      status: 'RECEIVED', createdAt: ts, updatedAt: ts, attempts: 0 };
    const sourceManifest = (input.images ?? []).map((image: any) => {
      const bytes = Buffer.from(String(image.image_base64).replace(/^data:[^,]+,/,''),'base64');
      return { sourceId: image.sourceId, variant: 'SUBMITTED_IMAGE', size: bytes.length,
        sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
    });
    inputs.set(job.id, { ...input, sourceManifest });
    jobs.set(job.id, job);
    return job;
  });
}
export function claimCreation(): CreationJob | undefined {
  return transaction(() => {
    for (const job of Array.from(jobs.values()).sort((a,b) => a.createdAt.localeCompare(b.createdAt))) {
      if (['READY','FAILED','INTERRUPTED'].includes(job.status) || (job.leaseUntil ?? 0) > Date.now()) continue;
      if ((job.attempts || 0) >= 3 || !inputs.has(job.id)) {
        jobs.set(job.id, { ...job, status: 'FAILED', errorCode: 'RETRY_EXHAUSTED_OR_INPUT_MISSING' }); continue;
      }
      const next: CreationJob = { ...job, status: 'UNDERSTANDING', attempts: (job.attempts || 0) + 1,
        leaseToken: crypto.randomUUID(), leaseUntil: Date.now() + 60000, updatedAt: new Date().toISOString() };
      jobs.set(next.id, next); return next;
    }
    return undefined;
  });
}
export function updateClaim(job: CreationJob, patch: Partial<CreationJob>): CreationJob {
  return transaction(() => {
  const current = jobs.get(job.id);
  if (!current || current.leaseToken !== job.leaseToken || (current.leaseUntil ?? 0) < Date.now()) throw new Error('CREATION_LEASE_LOST');
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  jobs.set(job.id, next); return next;
  });
}
export function renewClaim(job: CreationJob): void { transaction(() => { updateClaim(job, { leaseUntil: Date.now() + 60000 }); }); }
export function getPrivateInput(jobId: string): Record<string, any> | undefined { return inputs.get(jobId); }
export function getCreationJob(id: string, userId: string): CreationJob | undefined {
  const job = jobs.get(id); if (job?.userId !== userId) return undefined;
  const { leaseToken, leaseUntil, ...view } = job; return view;
}
export function creationJobAccess(id: string, userId: string): 'OWNER' | 'FORBIDDEN' | 'NOT_FOUND' {
  const job = jobs.get(id);
  if (!job) return 'NOT_FOUND';
  return job.userId === userId ? 'OWNER' : 'FORBIDDEN';
}
export function deletePrivateInput(id: string, userId: string): boolean {
  return transaction(() => {
    const job = getCreationJob(id, userId);
    if (!job || !['READY','FAILED','INTERRUPTED'].includes(job.status)) return false;
    for (const key of originals.keys()) if (key.startsWith(`${id}:`)) originals.delete(key);
    return inputs.delete(id);
  });
}
export function purgeExpiredInputs(): number {
  const configured = Number(process.env.SUNSHINE_INPUT_RETENTION_DAYS || 365);
  if (!Number.isInteger(configured) || configured < 1) throw new Error('INVALID_INPUT_RETENTION_DAYS');
  const cutoff = Date.now() - configured * 86400000;
  return transaction(() => {
    let count = 0;
    for (const job of jobs.values()) {
      if (Date.parse(job.createdAt) < cutoff && ['READY','FAILED','INTERRUPTED'].includes(job.status)) {
        if (deletePrivateInput(job.id,job.userId)) count++;
      }
    }
    return count;
  });
}
