import express from 'express';
import { pesanGalat } from '../utils/AppError.js';
import { samaAman } from '../utils/crypto.js';
import {
  ambilTokenSesi,
  ambilTokenChallenge,
  pastikanCsrf,
  rotasiCsrf,
  verifikasiCsrf,
  pasangCookieSesi,
  pasangCookieChallenge,
  hapusCookieChallenge,
  metaReq,
  tanpaCache
} from '../utils/http.js';
import {
  autentikasiPassword,
  buatTantanganLogin,
  verifikasiLangkahKedua,
  selesaikanLogin,
  sesiSaatIni,
  totpAktif
} from '../services/auth.service.js';
import { cariChallenge, hapusChallengeUser } from '../repositories/totp.repository.js';
import { cariUserById } from '../repositories/user.repository.js';
import { urlSso } from '../views/layout.js';
import { halamanLogin, halamanOtp, halamanConsent, halamanGalat } from '../views/pages.js';

const formParser = express.urlencoded({ extended: false, limit: '32kb' });

const html = (res, isi, status = 200) => res.status(status).type('html').send(isi);

const urlInteraksi = (uid, akhiran = '') =>
  `${urlSso('/interaction')}/${encodeURIComponent(String(uid))}${akhiran}`;

const namaKlien = (client, cadangan) =>
  client?.clientName || client?.client_name || client?.clientId || cadangan || 'Aplikasi';

const halamanInteraksiGalat = (res, pesan, status = 400) =>
  html(
    res,
    halamanGalat({
      judul: 'Permintaan tidak dapat diproses',
      pesan,
      hrefKembali: urlSso('/account'),
      labelKembali: 'Buka akun SSO'
    }),
    status
  );

export const buatInteractionRouter = (provider) => {
  const router = express.Router();

  const selesaikanLoginOidc = async (req, res, user, amr) => {
    await provider.interactionFinished(
      req,
      res,
      {
        login: {
          accountId: String(user.id),
          ts: Math.floor(Date.now() / 1000),
          amr
        }
      },
      { mergeWithLastSubmission: false }
    );
  };

  const halamanLoginInteraksi = async (req, res, uid, client, values = {}) => {
    const csrf = values.csrf || pastikanCsrf(req, res);
    return html(
      res,
      halamanLogin({
        email: values.email || '',
        galat: values.galat || '',
        csrf,
        aksi: urlInteraksi(uid, '/login'),
        judul: 'Masuk untuk melanjutkan',
        subjudul: `Masuk dengan akun SSO untuk melanjutkan ke ${namaKlien(client, values.clientId)}.`,
        catatan: 'Kembali ke aplikasi lalu ulangi bila Anda membatalkan proses ini.'
      })
    );
  };

  // -------------------------------------------------------------------------
  // GET /interaction/:uid - tampilkan formulir login atau consent.
  // -------------------------------------------------------------------------
  router.get('/interaction/:uid', tanpaCache, async (req, res) => {
    const { uid } = req.params;
    let details;
    try {
      details = await provider.interactionDetails(req, res);
    } catch (galat) {
      console.warn('[sso][oidc] interaction tidak ditemukan:', galat?.message || galat);
      return halamanInteraksiGalat(
        res,
        'Sesi interaksi tidak valid atau sudah kedaluwarsa. Silakan ulangi dari aplikasi.'
      );
    }

    try {
      const { prompt, params } = details;
      const client = await provider.Client.find(params?.client_id);

      if (prompt.name === 'login') {
        // Jika pengguna sudah punya sesi SSO, selesaikan login tanpa formulir,
        // kecuali aplikasi meminta prompt=login (autentikasi ulang eksplisit).
        const tokenSesi = ambilTokenSesi(req);
        const sesi = tokenSesi ? await sesiSaatIni(tokenSesi) : null;
        const daftarPrompt = String(params?.prompt || '')
          .split(' ')
          .filter(Boolean);
        if (sesi && !daftarPrompt.includes('login')) {
          return await selesaikanLoginOidc(req, res, sesi, sesi.totp_enabled ? ['pwd', 'otp'] : ['pwd']);
        }

        const emailAwal = String(
          prompt.details?.login_hint || params?.login_hint || ''
        ).trim();
        return await halamanLoginInteraksi(req, res, uid, client, {
          email: emailAwal,
          clientId: params?.client_id
        });
      }

      if (prompt.name === 'consent') {
        const accountId = details.session?.accountId;
        if (!accountId) {
          return await halamanLoginInteraksi(req, res, uid, client, {
            galat: 'Silakan masuk terlebih dahulu untuk memberikan izin.',
            clientId: params?.client_id
          });
        }
        const user = await cariUserById(Number(accountId));

        const detailPrompt = prompt.details || {};
        const scopes = [
          ...new Set([
            ...String(params?.scope || '')
              .split(' ')
              .filter(Boolean),
            ...(Array.isArray(detailPrompt.missingOIDCScope)
              ? detailPrompt.missingOIDCScope
              : [])
          ])
        ];
        const claims = new Set(
          Array.isArray(detailPrompt.missingOIDCClaims) ? detailPrompt.missingOIDCClaims : []
        );
        if (params?.claims) {
          try {
            const claimsParam = JSON.parse(params.claims);
            for (const bagian of Object.values(claimsParam || {})) {
              if (bagian && typeof bagian === 'object') {
                for (const nama of Object.keys(bagian)) claims.add(nama);
              }
            }
          } catch {
            // Parameter claims bukan JSON valid; cukup tampilkan missingOIDCClaims.
          }
        }

        return html(
          res,
          halamanConsent({
            clientName: namaKlien(client, params?.client_id),
            clientId: client?.clientId || params?.client_id || '',
            scopes,
            claims: [...claims],
            uid: details.uid || uid,
            csrf: pastikanCsrf(req, res),
            email: user?.email || ''
          })
        );
      }

      return halamanInteraksiGalat(
        res,
        `Permintaan interaksi "${prompt.name}" belum didukung oleh halaman SSO.`
      );
    } catch (galat) {
      console.error('[sso][oidc] gagal menampilkan interaction:', galat);
      return halamanInteraksiGalat(res, 'Terjadi kesalahan saat menyiapkan halaman login.', 500);
    }
  });

  // -------------------------------------------------------------------------
  // POST /interaction/:uid/login - verifikasi email + kata sandi.
  // Bila 2FA aktif, lanjut ke POST /interaction/:uid/verify.
  // -------------------------------------------------------------------------
  router.post('/interaction/:uid/login', formParser, tanpaCache, async (req, res) => {
    const { uid } = req.params;
    const email = String(req.body?.email || '').trim();
    let details;
    try {
      details = await provider.interactionDetails(req, res);
    } catch (galat) {
      console.warn('[sso][oidc] interaction login tidak ditemukan:', galat?.message || galat);
      return halamanInteraksiGalat(
        res,
        'Sesi interaksi sudah kedaluwarsa. Silakan ulangi dari aplikasi.'
      );
    }

    let client;
    try {
      client = await provider.Client.find(details.params?.client_id);
    } catch {
      client = null;
    }
    const clientId = details.params?.client_id;

    const gagalLogin = async (galat) => {
      if (galat?.status >= 500) console.error('[sso][oidc] login interaction gagal:', galat);
      return await halamanLoginInteraksi(req, res, details.uid || uid, client, {
        email,
        galat: pesanGalat(galat),
        clientId
      });
    };

    if (details.prompt?.name !== 'login') {
      return res.redirect(303, urlInteraksi(details.uid || uid));
    }

    try {
      verifikasiCsrf(req);
      const user = await autentikasiPassword(
        { email, password: req.body?.password },
        metaReq(req)
      );

      if (totpAktif() && user.totp_enabled && user.totp_secret_enc) {
        await hapusChallengeUser(user.id);
        const tantangan = await buatTantanganLogin(user, metaReq(req));
        pasangCookieChallenge(res, tantangan.challengeToken);
        const csrf = rotasiCsrf(req, res);
        return html(
          res,
          halamanOtp({
            csrf,
            token: tantangan.challengeToken,
            email: user.email,
            aksi: urlInteraksi(details.uid || uid, '/verify'),
            batalHref: urlInteraksi(details.uid || uid),
            batalLabel: 'Batalkan dan kembali',
            judul: 'Verifikasi dua langkah'
          })
        );
      }

      const { sessionToken } = await selesaikanLogin(user, metaReq(req), 'login.oidc.password');
      pasangCookieSesi(res, sessionToken);
      rotasiCsrf(req, res);
      return await selesaikanLoginOidc(req, res, user, ['pwd']);
    } catch (galat) {
      if (res.headersSent) throw galat;
      return await gagalLogin(galat);
    }
  });

  // -------------------------------------------------------------------------
  // POST /interaction/:uid/verify - verifikasi TOTP / kode pemulihan.
  // -------------------------------------------------------------------------
  router.post('/interaction/:uid/verify', formParser, tanpaCache, async (req, res) => {
    const { uid } = req.params;
    const cookieToken = ambilTokenChallenge(req);
    const mode = req.body?.mode === 'recovery' ? 'recovery' : 'totp';

    let details = null;
    try {
      details = await provider.interactionDetails(req, res);
    } catch (galat) {
      console.warn('[sso][oidc] interaction verify tidak ditemukan:', galat?.message || galat);
    }
    if (!details) {
      return halamanInteraksiGalat(
        res,
        'Sesi interaksi sudah kedaluwarsa. Silakan ulangi dari aplikasi.'
      );
    }

    const uidAman = details.uid || uid;
    let client = null;
    try {
      client = await provider.Client.find(details.params?.client_id);
    } catch {
      client = null;
    }

    try {
      verifikasiCsrf(req);
      const bodyToken = typeof req.body?._challenge === 'string' ? req.body._challenge : '';
      if (!cookieToken || !bodyToken || !samaAman(cookieToken, bodyToken)) {
        return await halamanLoginInteraksi(req, res, uidAman, client, {
          galat: 'Sesi verifikasi tidak valid. Silakan masuk ulang.',
          clientId: details.params?.client_id
        });
      }

      const { user, sessionToken } = await verifikasiLangkahKedua(
        { challengeToken: cookieToken, code: req.body?.code, mode },
        metaReq(req)
      );
      pasangCookieSesi(res, sessionToken);
      hapusCookieChallenge(res);
      rotasiCsrf(req, res);
      return await selesaikanLoginOidc(
        req,
        res,
        user,
        mode === 'recovery' ? ['pwd', 'recovery'] : ['pwd', 'otp']
      );
    } catch (galat) {
      if (res.headersSent) throw galat;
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
            aksi: urlInteraksi(uidAman, '/verify'),
            batalHref: urlInteraksi(uidAman),
            batalLabel: 'Batalkan dan kembali',
            mode,
            judul: 'Verifikasi dua langkah'
          })
        );
      }
      hapusCookieChallenge(res);
      return await halamanLoginInteraksi(req, res, uidAman, client, {
        galat: 'Sesi verifikasi sudah berakhir. Silakan masuk ulang.',
        clientId: details.params?.client_id
      });
    }
  });

  // -------------------------------------------------------------------------
  // POST /interaction/:uid/confirm - setujui permintaan klien (consent).
  // -------------------------------------------------------------------------
  router.post('/interaction/:uid/confirm', formParser, tanpaCache, async (req, res) => {
    const { uid } = req.params;
    try {
      verifikasiCsrf(req);
      const details = await provider.interactionDetails(req, res);
      if (details.prompt?.name !== 'consent') {
        return res.redirect(303, urlInteraksi(details.uid || uid));
      }

      const {
        prompt: { details: detailPrompt = {} } = {},
        grantId,
        session,
        params
      } = details;
      const accountId = session?.accountId || details.session?.accountId;
      if (!accountId) {
        return res.redirect(303, urlInteraksi(details.uid || uid));
      }

      let grant = null;
      if (grantId) {
        grant = await provider.Grant.find(grantId);
        if (grant && (grant.accountId !== accountId || grant.clientId !== params.client_id)) {
          grant = null;
        }
      }
      if (!grant) {
        grant = new provider.Grant({
          accountId: String(accountId),
          clientId: params.client_id
        });
      }

      if (Array.isArray(detailPrompt.missingOIDCScope) && detailPrompt.missingOIDCScope.length) {
        grant.addOIDCScope(detailPrompt.missingOIDCScope.join(' '));
      }
      if (Array.isArray(detailPrompt.missingOIDCClaims) && detailPrompt.missingOIDCClaims.length) {
        grant.addOIDCClaims(detailPrompt.missingOIDCClaims);
      }
      if (detailPrompt.missingResourceScopes && typeof detailPrompt.missingResourceScopes === 'object') {
        for (const [indikator, scope] of Object.entries(detailPrompt.missingResourceScopes)) {
          if (Array.isArray(scope) && scope.length) {
            grant.addResourceScope(indikator, scope.join(' '));
          }
        }
      }
      if (Array.isArray(detailPrompt.rar)) {
        for (const detail of detailPrompt.rar) grant.addRar(detail);
      }

      const idGrant = await grant.save();
      await provider.interactionFinished(
        req,
        res,
        { consent: { grantId: idGrant } },
        { mergeWithLastSubmission: true }
      );
    } catch (galat) {
      if (res.headersSent) throw galat;
      console.error('[sso][oidc] confirm consent gagal:', galat);
      return halamanInteraksiGalat(
        res,
        'Izin tidak dapat disimpan. Silakan ulangi permintaan dari aplikasi.',
        400
      );
    }
  });

  // -------------------------------------------------------------------------
  // POST /interaction/:uid/abort - tolak permintaan klien.
  // -------------------------------------------------------------------------
  router.post('/interaction/:uid/abort', formParser, tanpaCache, async (req, res) => {
    try {
      verifikasiCsrf(req);
    } catch (galat) {
      return halamanInteraksiGalat(res, pesanGalat(galat), 403);
    }
    try {
      await provider.interactionFinished(
        req,
        res,
        {
          error: 'access_denied',
          error_description: 'Pengguna menolak permintaan aplikasi.'
        },
        { mergeWithLastSubmission: false }
      );
    } catch (galat) {
      if (res.headersSent) throw galat;
      console.error('[sso][oidc] abort interaction gagal:', galat);
      return halamanInteraksiGalat(
        res,
        'Permintaan tidak dapat dibatalkan karena sesi interaksi sudah berakhir.',
        400
      );
    }
  });

  return router;
};
