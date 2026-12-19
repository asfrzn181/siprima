import express from 'express';
import { env } from '../config/env.js';
import { cekKoneksi } from '../config/db.js';
import { AppError, pesanGalat } from '../utils/AppError.js';
import { samaAman } from '../utils/crypto.js';
import {
  ambilTokenSesi,
  ambilTokenChallenge,
  pastikanCsrf,
  rotasiCsrf,
  verifikasiCsrf,
  pasangCookieSesi,
  hapusCookieSesi,
  pasangCookieChallenge,
  hapusCookieChallenge,
  hapusCookieProvider,
  metaReq,
  tanpaCache,
  jalurAman
} from '../utils/http.js';
import {
  autentikasiPassword,
  selesaikanLogin,
  buatTantanganLogin,
  verifikasiLangkahKedua,
  sesiSaatIni,
  akhiriSesi,
  mulaiAktivasiTotp,
  konfirmasiAktivasiTotp,
  nonaktifkanTotpSendiri,
  ringkasanAkun,
  gantiSandiSendiri,
  totpAktif
} from '../services/auth.service.js';
import { perbaruiProfilSendiri } from '../services/admin.service.js';
import { cariChallenge, hapusChallengeUser } from '../repositories/totp.repository.js';
import { cariUserById } from '../repositories/user.repository.js';
import { buatQr, buatUri, dekripsiSecret } from '../services/totp.service.js';
import { urlSso } from '../views/layout.js';
import {
  halamanLogin,
  halamanOtp,
  halamanAkun,
  halamanEnroll,
  halamanRecoveryCodes,
  halamanGalat
} from '../views/pages.js';

const formParser = express.urlencoded({ extended: false, limit: '32kb' });

const PESAN_AKUN = Object.freeze({
  '2fa-nonaktif': 'Autentikasi dua faktor berhasil dinonaktifkan.',
  '2fa-sudah-aktif': 'Autentikasi dua faktor sudah aktif untuk akun ini.',
  'profil-tersimpan': 'Nama profil berhasil disimpan.',
  'sandi-diubah': 'Kata sandi berhasil diubah. Sesi di perangkat lain telah dicabut.'
});

const html = (res, isi, status = 200) => res.status(status).type('html').send(isi);

const ambilSesi = async (req) => {
  const token = ambilTokenSesi(req);
  if (!token) return { token: '', sesi: null };
  const sesi = await sesiSaatIni(token);
  return { token, sesi };
};

const halamanLoginGalat = (req, res, galat, values = {}) =>
  html(
    res,
    halamanLogin({
      email: values.email || '',
      galat,
      csrf: pastikanCsrf(req, res),
      next: jalurAman(values.next, '')
    })
  );

const tampilkanAkun = async (req, res, sesi, tambahan = {}) => {
  const ringkasan = await ringkasanAkun(sesi);
  return html(
    res,
    halamanAkun({
      user: ringkasan.user,
      peran: ringkasan.peran,
      peranGlobal: ringkasan.peranGlobal,
      bidang: ringkasan.bidang,
      aksesBidang: ringkasan.aksesBidang,
      izin: ringkasan.izin,
      admin: ringkasan.admin,
      totpEnabled: ringkasan.totpEnabled,
      recoveryTersisa: ringkasan.recoveryTersisa,
      csrf: pastikanCsrf(req, res),
      totpTersedia: totpAktif(),
      ...tambahan
    })
  );
};

const tampilkanEnroll = async (req, res, sesi, galat = '') => {
  const terkini = await cariUserById(sesi.id);
  if (!terkini?.totp_pending_enc) return null;
  const secret = dekripsiSecret(terkini.totp_pending_enc);
  const otpauthUri = buatUri({ email: terkini.email, secret });
  const qrDataUrl = await buatQr(otpauthUri);
  html(
    res,
    halamanEnroll({
      email: terkini.email,
      secret,
      otpauthUri,
      qrDataUrl,
      csrf: pastikanCsrf(req, res),
      galat
    })
  );
  return true;
};

export const buatWebRouter = () => {
  const router = express.Router();

  router.get('/', tanpaCache, async (req, res, next) => {
    try {
      const { sesi } = await ambilSesi(req);
      res.redirect(303, sesi ? urlSso('/account') : urlSso('/login'));
    } catch (galat) {
      next(galat);
    }
  });

  router.get('/login', tanpaCache, async (req, res, next) => {
    try {
      const { sesi } = await ambilSesi(req);
      const nextUrl = jalurAman(req.query.next, '');
      if (sesi) return res.redirect(303, nextUrl || urlSso('/account'));
      html(
        res,
        halamanLogin({
          csrf: pastikanCsrf(req, res),
          next: nextUrl
        })
      );
    } catch (galat) {
      next(galat);
    }
  });

  router.post('/login', formParser, tanpaCache, async (req, res) => {
    const nextUrl = jalurAman(req.body?.next, '');
    const email = String(req.body?.email || '').trim();
    try {
      verifikasiCsrf(req);
      const user = await autentikasiPassword(
        { email, password: req.body?.password },
        metaReq(req)
      );

      // 2FA hanya diminta bila akun sudah mendaftarkan autentikator.
      if (totpAktif() && user.totp_enabled && user.totp_secret_enc) {
        await hapusChallengeUser(user.id);
        const tantangan = await buatTantanganLogin(user, metaReq(req));
        pasangCookieChallenge(res, tantangan.challengeToken);
        rotasiCsrf(req, res);
        const query = nextUrl ? `?next=${encodeURIComponent(nextUrl)}` : '';
        return res.redirect(303, `${urlSso('/login/verify')}${query}`);
      }

      const { sessionToken } = await selesaikanLogin(user, metaReq(req), 'login.password');
      pasangCookieSesi(res, sessionToken);
      rotasiCsrf(req, res);
      return res.redirect(303, nextUrl || urlSso('/account'));
    } catch (galat) {
      const status = galat?.status;
      if (status && status >= 500) {
        console.error('[sso] login gagal:', galat);
      }
      return halamanLoginGalat(req, res, pesanGalat(galat), { email, next: nextUrl });
    }
  });

  router.get('/login/verify', tanpaCache, async (req, res, next) => {
    try {
      const token = ambilTokenChallenge(req);
      const nextUrl = jalurAman(req.query.next, '');
      const challenge = token ? await cariChallenge(token, 'login') : null;
      if (!challenge) {
        hapusCookieChallenge(res);
        return halamanLoginGalat(
          req,
          res,
          token
            ? 'Sesi verifikasi sudah berakhir. Silakan masuk ulang.'
            : '',
          { next: nextUrl }
        );
      }
      const user = await cariUserById(challenge.user_id);
      if (!user || !user.aktif) {
        hapusCookieChallenge(res);
        return halamanLoginGalat(req, res, 'Sesi verifikasi tidak valid. Silakan masuk ulang.', {
          next: nextUrl
        });
      }
      html(
        res,
        halamanOtp({
          csrf: pastikanCsrf(req, res),
          token,
          email: user.email,
          aksi: urlSso('/login/verify'),
          batalHref: urlSso('/login'),
          batalLabel: 'Batalkan dan masuk ulang',
          next: nextUrl
        })
      );
    } catch (galat) {
      next(galat);
    }
  });

  router.post('/login/verify', formParser, tanpaCache, async (req, res) => {
    const cookieToken = ambilTokenChallenge(req);
    const nextUrl = jalurAman(req.body?.next, '');
    const mode = req.body?.mode === 'recovery' ? 'recovery' : 'totp';
    try {
      verifikasiCsrf(req);
      const bodyToken = typeof req.body?._challenge === 'string' ? req.body._challenge : '';
      if (!cookieToken || !bodyToken || !samaAman(cookieToken, bodyToken)) {
        throw new AppError(
          403,
          'TANTANGAN_TIDAK_VALID',
          'Sesi verifikasi tidak valid. Silakan masuk ulang.'
        );
      }

      const { user, sessionToken } = await verifikasiLangkahKedua(
        { challengeToken: cookieToken, code: req.body?.code, mode },
        metaReq(req)
      );
      pasangCookieSesi(res, sessionToken);
      hapusCookieChallenge(res);
      rotasiCsrf(req, res);
      return res.redirect(303, nextUrl || urlSso('/account'));
    } catch (galat) {
      const status = galat?.status;
      if (status && status >= 500) {
        console.error('[sso] verifikasi OTP gagal:', galat);
      }
      const pesan = pesanGalat(galat);
      const challenge = cookieToken ? await cariChallenge(cookieToken, 'login') : null;
      if (challenge) {
        const user = await cariUserById(challenge.user_id);
        return html(
          res,
          halamanOtp({
            csrf: pastikanCsrf(req, res),
            token: cookieToken,
            email: user?.email || '',
            galat: pesan,
            aksi: urlSso('/login/verify'),
            batalHref: urlSso('/login'),
            batalLabel: 'Batalkan dan masuk ulang',
            mode,
            next: nextUrl
          })
        );
      }
      hapusCookieChallenge(res);
      return halamanLoginGalat(
        req,
        res,
        'Sesi verifikasi sudah berakhir. Silakan masuk ulang.',
        { next: nextUrl }
      );
    }
  });

  router.post('/logout', formParser, tanpaCache, async (req, res) => {
    try {
      verifikasiCsrf(req);
    } catch (galat) {
      return html(
        res,
        halamanGalat({
          judul: 'Permintaan tidak valid',
          pesan: pesanGalat(galat),
          hrefKembali: urlSso('/account'),
          labelKembali: 'Kembali ke akun'
        }),
        403
      );
    }
    const token = ambilTokenSesi(req);
    const sesi = token ? await sesiSaatIni(token) : null;
    try {
      await akhiriSesi(token, sesi, metaReq(req));
    } catch (galat) {
      console.error('[sso] logout gagal mencabut sesi:', galat.message);
    }
    hapusCookieSesi(res);
    hapusCookieChallenge(res);
    hapusCookieProvider(res);
    rotasiCsrf(req, res);
    res.redirect(303, urlSso('/login'));
  });

  router.get('/account', tanpaCache, async (req, res, next) => {
    try {
      const { sesi } = await ambilSesi(req);
      if (!sesi) {
        return res.redirect(303, `${urlSso('/login')}?next=${encodeURIComponent(urlSso('/account'))}`);
      }
      const kode = String(req.query?.pesan || '');
      const pesan = PESAN_AKUN[kode] || '';
      await tampilkanAkun(req, res, sesi, { pesan });
    } catch (galat) {
      next(galat);
    }
  });

  router.post('/account/profil', formParser, tanpaCache, async (req, res, next) => {
    try {
      const { sesi } = await ambilSesi(req);
      if (!sesi) return res.redirect(303, urlSso('/login'));
      verifikasiCsrf(req);
      try {
        await perbaruiProfilSendiri(sesi, { name: req.body?.name }, metaReq(req));
        return res.redirect(303, `${urlSso('/account')}?pesan=profil-tersimpan`);
      } catch (galat) {
        if (galat instanceof AppError && galat.status < 500) {
          return tampilkanAkun(req, res, sesi, { galat: pesanGalat(galat) });
        }
        throw galat;
      }
    } catch (galat) {
      next(galat);
    }
  });

  router.post('/account/password', formParser, tanpaCache, async (req, res, next) => {
    try {
      const { sesi, token } = await ambilSesi(req);
      if (!sesi) return res.redirect(303, urlSso('/login'));
      verifikasiCsrf(req);
      try {
        await gantiSandiSendiri(
          sesi,
          {
            passwordLama: req.body?.password_lama,
            passwordBaru: req.body?.password_baru,
            passwordUlang: req.body?.password_ulang
          },
          metaReq(req),
          token
        );
        return res.redirect(303, `${urlSso('/account')}?pesan=sandi-diubah`);
      } catch (galat) {
        if (galat instanceof AppError && galat.status < 500) {
          return tampilkanAkun(req, res, sesi, { galat: pesanGalat(galat) });
        }
        throw galat;
      }
    } catch (galat) {
      next(galat);
    }
  });

  router.post('/account/totp/setup', formParser, tanpaCache, async (req, res, next) => {
    try {
      const { sesi } = await ambilSesi(req);
      if (!sesi) return res.redirect(303, urlSso('/login'));
      verifikasiCsrf(req);
      const { secret, otpauthUri, qrDataUrl } = await mulaiAktivasiTotp(sesi, metaReq(req));
      html(
        res,
        halamanEnroll({
          email: sesi.email,
          secret,
          otpauthUri,
          qrDataUrl,
          csrf: pastikanCsrf(req, res)
        })
      );
    } catch (galat) {
      if (galat?.status === 409) {
        return res.redirect(303, `${urlSso('/account')}?pesan=2fa-sudah-aktif`);
      }
      const { sesi } = await ambilSesi(req);
      if (!sesi || String(galat?.code || '') === 'SESI_TIDAK_VALID') {
        return res.redirect(303, urlSso('/login'));
      }
      if (galat instanceof AppError && galat.status < 500) {
        return tampilkanAkun(req, res, sesi, { galat: pesanGalat(galat) });
      }
      next(galat);
    }
  });

  router.post('/account/totp/activate', formParser, tanpaCache, async (req, res, next) => {
    try {
      const { sesi } = await ambilSesi(req);
      if (!sesi) return res.redirect(303, urlSso('/login'));
      verifikasiCsrf(req);
      const { recoveryCodes } = await konfirmasiAktivasiTotp(
        sesi,
        String(req.body?.code || ''),
        metaReq(req)
      );
      return html(
        res,
        halamanRecoveryCodes({ recoveryCodes, email: sesi.email })
      );
    } catch (galat) {
      if (galat?.status === 409) {
        return res.redirect(303, `${urlSso('/account')}?pesan=2fa-sudah-aktif`);
      }
      const { sesi } = await ambilSesi(req);
      if (!sesi) return res.redirect(303, urlSso('/login'));
      if (galat instanceof AppError && galat.status < 500) {
        const ditampilkan = await tampilkanEnroll(req, res, sesi, pesanGalat(galat));
        if (ditampilkan) return;
        return tampilkanAkun(req, res, sesi, { galat: pesanGalat(galat) });
      }
      next(galat);
    }
  });

  router.post('/account/totp/disable', formParser, tanpaCache, async (req, res, next) => {
    try {
      const { sesi } = await ambilSesi(req);
      if (!sesi) return res.redirect(303, urlSso('/login'));
      verifikasiCsrf(req);
      try {
        await nonaktifkanTotpSendiri(
          sesi,
          { password: String(req.body?.password || ''), code: String(req.body?.code || '') },
          metaReq(req)
        );
        return res.redirect(303, `${urlSso('/account')}?pesan=2fa-nonaktif`);
      } catch (galat) {
        if (galat instanceof AppError && galat.status < 500) {
          return tampilkanAkun(req, res, sesi, { galat: pesanGalat(galat) });
        }
        throw galat;
      }
    } catch (galat) {
      next(galat);
    }
  });

  router.get('/health', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      await cekKoneksi();
      res.json({ ok: true, service: 'siprima-sso', issuer: env.issuer });
    } catch (galat) {
      console.error('[sso] health check gagal:', galat.message);
      res.status(503).json({ ok: false, service: 'siprima-sso' });
    }
  });

  return router;
};
