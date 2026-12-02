import { galatAkses } from '../utils/AppError.js';

export const izinkan =
  (...peran) =>
  (req, _res, next) => {
    if (!req.profile || !peran.includes(req.profile.role)) {
      return next(galatAkses());
    }
    next();
  };

// Otorisasi berbasis izin (hasil terjemahan firestore.rules/storage.rules).
export const wajibIzin =
  (...izin) =>
  (req, _res, next) => {
    const dimiliki = req.profile?.izin || [];
    if (!req.profile || !izin.every((butir) => dimiliki.includes(butir))) {
      return next(galatAkses());
    }
    next();
  };

// Kunci API cron (`cron_api_keys`) hanya boleh dibuat oleh superadmin:
// peran `superadmin`, `admin`, atau `role id = 1`.
export const hanyaSuperadmin = (req, _res, next) => {
  const profil = req.profile;
  if (!profil) return next(galatAkses());
  if (profil.role === 'superadmin') return next();
  if (profil.role === 'admin') return next();
  if (Number(profil.roleId) === 1) return next();
  return next(galatAkses());
};
