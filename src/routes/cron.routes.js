import { Router } from 'express';
import * as controller from '../controllers/cron.controller.js';
import { wajibLogin } from '../middlewares/auth.js';
import { verifikasiCsrf } from '../middlewares/csrf.js';
import { wajibKunciCron } from '../middlewares/cronAuth.js';
import { batasiCron } from '../middlewares/rateLimit.js';
import { validasi } from '../middlewares/validate.js';
import { skemaBuatKunciCron, skemaDaftarRun, skemaNamaJob, skemaRunId } from '../validators/cron.validator.js';
import { izinkan } from '../middlewares/role.js';
import { PERAN } from '../constants/index.js';

export const cronRouter = Router();

cronRouter.use(batasiCron);

cronRouter.get('/health', controller.health);

// Kunci API cron: hanya superadmin, bukan kunci cron. PUT/POST/DELETE butuh CSRF.
cronRouter.use('/keys', wajibLogin, izinkan(PERAN.SUPERADMIN));
cronRouter.get('/keys', controller.daftarKunci);
cronRouter.post(
  '/keys',
  verifikasiCsrf,
  validasi(skemaBuatKunciCron),
  controller.buatKunci
);
cronRouter.delete('/keys/:id', verifikasiCsrf, controller.cabutKunci);

cronRouter.use(wajibKunciCron);

cronRouter.get('/jobs', controller.jobs);
cronRouter.get('/runs', validasi(skemaDaftarRun, 'query'), controller.runs);
cronRouter.get('/runs/:run_id', validasi(skemaRunId, 'params'), controller.runDetail);
cronRouter.post('/run/:job_name', validasi(skemaNamaJob, 'params'), controller.run);
