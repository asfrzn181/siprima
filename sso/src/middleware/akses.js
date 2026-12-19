import { ambilTokenSesi, pastikanCsrf } from '../utils/http.js';
import { sesiSaatIni } from '../services/auth.service.js';
import { izinUser, peranGlobalUser } from '../repositories/rbac.repository.js';
import { urlSso } from '../views/layout.js';
import { halamanGalat } from '../views/pages.js';

export const wajibLogin = async (req, res, next) => {
  try {
    const token = ambilTokenSesi(req);
    const sesi = token ? await sesiSaatIni(token) : null;
    if (!sesi) {
      const nextUrl = urlSso(req.path || '/account');
      return res.redirect(303, `${urlSso('/login')}?next=${encodeURIComponent(nextUrl)}`);
    }
    req.tokenSesi = token;
    req.sesi = sesi;
    return next();
  } catch (galat) {
    return next(galat);
  }
};

export const wajibIzin = (izin) => async (req, res, next) => {
  try {
    if (!req.sesi) return res.redirect(303, urlSso('/login'));
    if (!req.izin) {
      const [daftarIzin, peran] = await Promise.all([
        izinUser(req.sesi.id),
        peranGlobalUser(req.sesi.id)
      ]);
      req.izin = daftarIzin;
      req.admin = peran.some((role) => role.slug === 'admin');
    }
    req.csrfToken = pastikanCsrf(req, res);
    const slugs = req.izin.map((item) => item.slug);
    const diperlukan = Array.isArray(izin) ? izin : [izin];
    if (!req.admin && !diperlukan.some((slug) => slugs.includes(slug))) {
      return res
        .status(403)
        .type('html')
        .send(
          halamanGalat({
            judul: 'Akses ditolak',
            pesan: 'Akun Anda tidak memiliki izin untuk membuka halaman pengelolaan ini.',
            hrefKembali: urlSso('/account'),
            labelKembali: 'Kembali ke akun'
          })
        );
    }
    return next();
  } catch (galat) {
    return next(galat);
  }
};
