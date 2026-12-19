import { api } from './client.js';
import { bangunQuery } from './query.js';

export const daftarPengguna = (page = 1) => api.get(`/users${bangunQuery({ page })}`);
export const buatPengguna = (data) => api.post('/users', data);
export const ubahPengguna = (id, data) => api.put(`/users/${encodeURIComponent(id)}`, data);
export const resetTotpPengguna = (id) => api.post(`/users/${encodeURIComponent(id)}/totp-reset`);

export const daftarPeran = () => api.get('/roles');
export const ubahIzinPeran = (nama, izin) =>
  api.put(`/roles/${encodeURIComponent(nama)}`, { izin });

export const ambilPengaturan = () => api.get('/pengaturan');
export const simpanPengaturan = (data) => api.put('/pengaturan', data);

export const daftarAudit = (page = 1) => api.get(`/audit${bangunQuery({ page })}`);
export const ringkasanDashboard = () => api.get('/dashboard');
export const verifikasiNomor = (tahun, scope) => api.get(`/nomor/verifikasi${bangunQuery({ tahun, scope })}`);
export const laporan = (jenis, filter) => api.get(`/laporan/${jenis}${bangunQuery(filter)}`);

export const daftarJobCron = () => api.get('/cron/jobs');
export const daftarKunciCron = () => api.get('/cron/keys');
export const buatKunciCron = (data) => api.post('/cron/keys', data);
export const cabutKunciCron = (id) => api.hapus(`/cron/keys/${encodeURIComponent(id)}`);
