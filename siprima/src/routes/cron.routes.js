import { Router } from 'express';
import * as controller from '../controllers/cron.controller.js';
import { wajibLogin } from '../middlewares/auth.js';
import { verifikasiCsrf } from '../middlewares/csrf.js';
import { wajibKunciCron } from '../middlewares/cronAuth.js';
import { batasiCron } from '../middlewares/rateLimit.js';
import { validasi } from '../middlewares/validate.js';
import { skemaBuatKunciCron, skemaDaftarRun, skemaNamaJob, skemaRunId } from '../validators/cron.validator.js';
import { hanyaSuperadmin } from '../middlewares/role.js';

export const cronRouter = Router();

cronRouter.use(batasiCron);

cronRouter.get('/health', controller.health);

// Kunci API cron: hanya admin (`admin`, `admin`, atau `role id = 1`),
// bukan kunci cron. POST/DELETE butuh CSRF.
cronRouter.use('/keys', wajibLogin, hanyaSuperadmin);
cronRouter.get('/keys', controller.daftarKunci);
cronRouter.post(
  '/keys',
  verifikasiCsrf,
  validasi(skemaBuatKunciCron),
  controller.buatKunci
);
cronRouter.delete('/keys/:id', verifikasiCsrf, controller.cabutKunci);

// Daftar job yang tersedia untuk konfigurasi kunci API cron (admin).
cronRouter.get('/admin/jobs', wajibLogin, hanyaSuperadmin, controller.jobs);

cronRouter.use(wajibKunciCron);

cronRouter.get('/jobs', controller.jobs);
cronRouter.get('/runs', validasi(skemaDaftarRun, 'query'), controller.runs);
cronRouter.get('/runs/:run_id', validasi(skemaRunId, 'params'), controller.runDetail);
cronRouter.post('/run/:job_name', validasi(skemaNamaJob, 'params'), controller.run);
