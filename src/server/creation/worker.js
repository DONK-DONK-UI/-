import 'dotenv/config';
import { setTimeout as delay } from 'node:timers/promises';
import { claimCreation, renewClaim, updateClaim, purgeExpiredInputs } from './jobs.js';
import { processCreation } from './service.js';
import crypto from 'node:crypto';
import { markWorkerAlive, removeWorkerHeartbeat } from './worker-status.js';
let stopping = false;
let lastPurge = 0;
const workerId = crypto.randomUUID();
markWorkerAlive(workerId);
const workerHeartbeat = setInterval(() => {
    try {
        markWorkerAlive(workerId);
    }
    catch {
        console.error('[worker] heartbeat storage unavailable');
    }
}, 10000);
process.on('SIGTERM', () => { stopping = true; });
process.on('SIGINT', () => { stopping = true; });
while (!stopping) {
    try {
        if (Date.now() - lastPurge > 3600000) {
            purgeExpiredInputs();
            lastPurge = Date.now();
        }
        const job = claimCreation();
        if (!job) {
            await delay(500);
            continue;
        }
        const heartbeat = setInterval(() => {
            try {
                renewClaim(job);
            }
            catch {
                console.error('[worker] lease renewal failed');
            }
        }, 10000);
        try {
            await processCreation(job);
        }
        catch (error) {
            console.error('[worker] creation failed', job.id, error instanceof Error ? error.message : 'unknown');
            const knownCode = error instanceof Error && /^PIPELINE_FAILED:(INSUFFICIENT_MATERIAL_COVERAGE|FORMULA_VALIDATION_FAILED|FEELING_STRUCTURE_BLOCKED)$/.exec(error.message);
            try {
                updateClaim(job, { status: 'FAILED', errorCode: knownCode ? knownCode[1] : 'GENERATION_FAILED' });
            }
            catch { /* Another lease owns the job. */ }
        }
        finally {
            clearInterval(heartbeat);
        }
    }
    catch {
        console.error('[worker] storage unavailable');
        await delay(1000);
    }
}
clearInterval(workerHeartbeat);
removeWorkerHeartbeat(workerId);
