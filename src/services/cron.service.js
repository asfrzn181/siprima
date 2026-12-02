import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { catatError } from '../config/logger.js';
import { ambilJob, daftarNamaJob } from '../jobs/index.js';
import {
  buatKunci,
  cabutKunci,
  cariJob,
  cariKunciByHash,
  cariRun,
  daftarJob,
  daftarKunci,
  daftarRun,
  mulaiRun,
  perbaruiLastRun,
  sentuhKunci,
  selesaikanRun,
  tandaiBerjalan
} from '../repositories/cron.repository.js';
import { AppError, galatAkses, galatTidakDitemukan } from '../utils/AppError.js';
import { acakHex, hashSha256 } from '../utils/hash.js';

const batasRiwayat = (limit) =>
  Math.min(env.CRON_RUN_HISTORY_LIMIT, Math.max(1, Number(limit) || env.CRON_RUN_HISTORY_LIMIT));

export const verifikasiKunci = async (kunciMentah, ip) => {
  if (!kunciMentah) {
    throw new AppError(401, 'KUNCI_CRON_TIDAK_ADA', 'Kunci API cron wajib dikirim.');
  }
  const data = await cariKunciByHash(hashSha256(kunciMentah));
  if (!data) {
    throw new AppError(401, 'KUNCI_CRON_TIDAK_VALID', 'Kunci API cron tidak valid atau sudah dicabut.');
  }
  await sentuhKunci(data.id, ip);
  return data;
};

export const daftarJobCron = async () =>
  (await daftarJob()).map((job) => ({
    job_name: job.jobName,
    enabled: job.enabled,
    schedule_note: job.scheduleNote,
    config: job.config,
    last_run_at: job.lastRunAt,
    updated_at: job.updatedAt,
    available: Boolean(ambilJob(job.jobName))
  }));

const prosesJob = async (runId, jobName) => {
  const mulai = Date.now();
  try {
    await tandaiBerjalan(runId);
    const job = await cariJob(jobName);
    const hasil = await ambilJob(jobName)(job?.config || {});
    await selesaikanRun(runId, {
      status: 'success',
      result: hasil,
      durationMs: Date.now() - mulai
    });
    await perbaruiLastRun(jobName);
  } catch (error) {
    await selesaikanRun(runId, {
      status: 'failed',
      errorMessage: String(error?.message || error).slice(0, 2000),
      durationMs: Date.now() - mulai
    });
    catatError(error, { sumber: 'cron', jobName, runId });
  }
};

export const jalankanJob = async ({ jobName, kunciData, ip, trigger = 'appscript' }) => {
  if (!ambilJob(jobName)) throw galatTidakDitemukan('Job tidak dikenal.');
  if (!kunciData.allowedJobs.includes(jobName)) {
    throw galatAkses('Kunci API ini tidak diizinkan menjalankan job tersebut.');
  }

  const runId = randomUUID();
  const hasil = await mulaiRun({ runId, jobName, trigger, callerIp: ip });

  if (hasil.status === 'tidak_ada') throw galatTidakDitemukan('Job tidak terdaftar di database.');
  if (hasil.status === 'nonaktif') {
    throw new AppError(409, 'JOB_NONAKTIF', 'Job sedang dinonaktifkan.');
  }
  if (hasil.status === 'berjalan') {
    throw new AppError(409, 'JOB_SEDANG_BERJALAN', 'Job yang sama masih berjalan.', [
      { code: 'RUN_ID', runId: hasil.runId }
    ]);
  }

  prosesJob(runId, jobName).catch(() => {});
  return { run_id: runId, job_name: jobName, status: 'queued' };
};

// Endpoint cron memakai snake_case agar konsisten dengan parameter
// job_name/run_id dan mudah dipakai Google Apps Script.
const runPublik = (run) => ({
  run_id: run.runId,
  job_name: run.jobName,
  status: run.status,
  trigger: run.trigger,
  started_at: run.startedAt,
  finished_at: run.finishedAt,
  duration_ms: run.durationMs,
  result: run.result,
  error_message: run.errorMessage,
  caller_ip: run.callerIp,
  created_at: run.createdAt
});

export const ambilRun = async (runId) => {
  const run = await cariRun(runId);
  if (!run) throw galatTidakDitemukan('Run tidak ditemukan.');
  return runPublik(run);
};

export const daftarRunCron = async ({ jobName = null, limit = null } = {}) =>
  (await daftarRun({ jobName, limit: batasRiwayat(limit) })).map(runPublik);

// ===== Kunci API cron (cron_api_keys), hanya superadmin =====
// Membuat kunci baru; plaintext `key` hanya dikembalikan sekali, disimpan SHA-256.
export const buatKunciCron = async ({ name, allowedJobs = [] }) => {
  const terdaftar = daftarNamaJob();
  const izin = (allowedJobs || [])
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .filter((job) => terdaftar.includes(job));
  const key = `siprima_cron_${acakHex(32)}`;
  const kunci = await buatKunci({ name, keyHash: hashSha256(key), allowedJobs: izin });
  return { key, kunci };
};

export const daftarKunciCron = async () => daftarKunci();

export const cabutKunciCron = async (id) => cabutKunci(id);
