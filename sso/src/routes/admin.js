import express from 'express';
import { AppError, pesanGalat } from '../utils/AppError.js';
import {
  hapusCookieSesi,
  metaReq,
  tanpaCache,
  verifikasiCsrf
} from '../utils/http.js';
import { wajibIzin, wajibLogin } from '../middleware/akses.js';
import { urlSso } from '../views/layout.js';
import {
  ambilDaftarBidang,
  ambilDaftarPermission,
  ambilDaftarRole,
  ambilDaftarUser,
  ambilDetailBidang,
  ambilDetailPermission,
  ambilDetailRole,
  ambilDetailUser,
  buatBidangBaru,
  buatPermissionBaru,
  buatRoleBaru,
  buatUserBaru,
  cabutSemuaSesiPengguna,
  hapusBidangData,
  hapusPermissionData,
  hapusRoleData,
  perbaruiBidangData,
  perbaruiPermissionData,
  perbaruiRoleData,
  perbaruiUser,
  resetSandiPengguna,
  resetTotpPengguna,
  ringkasanAdmin
} from '../services/admin.service.js';
import {
  halamanAdminBidang,
  halamanAdminBidangBaru,
  halamanAdminBidangDetail,
  halamanAdminDasbor,
  halamanAdminPermissionDetail,
  halamanAdminPermissions,
  halamanAdminRoleBaru,
  halamanAdminRoleDetail,
  halamanAdminRoles,
  halamanAdminUserBaru,
  halamanAdminUserDetail,
  halamanAdminUsers
} from '../views/admin.js';

const formParser = express.urlencoded({ extended: false, limit: '64kb' });
const html = (res, isi, status = 200) => res.status(status).type('html').send(isi);

const PESAN = Object.freeze({
  'user-dibuat': 'Pengguna berhasil dibuat.',
  'user-disimpan': 'Perubahan pengguna berhasil disimpan.',
  'sandi-direset': 'Kata sandi pengguna berhasil direset. Seluruh sesinya telah dicabut.',
  '2fa-direset': '2FA pengguna berhasil direset. Seluruh sesinya telah dicabut.',
  'sesi-dicabut': 'Seluruh sesi pengguna telah dicabut.',
  'role-dibuat': 'Peran berhasil dibuat.',
  'role-disimpan': 'Peran berhasil disimpan.',
  'role-dihapus': 'Peran berhasil dihapus.',
  'izin-dibuat': 'Izin berhasil ditambahkan.',
  'izin-disimpan': 'Izin berhasil disimpan.',
  'izin-dihapus': 'Izin berhasil dihapus.',
  'bidang-dibuat': 'Bidang berhasil dibuat.',
  'bidang-disimpan': 'Bidang berhasil disimpan.',
  'bidang-dihapus': 'Bidang berhasil dihapus.'
});

const pesanQuery = (req) => PESAN[String(req.query?.pesan || '')] || '';

const arrayBody = (nilai) => {
  if (Array.isArray(nilai)) return nilai;
  if (nilai === undefined || nilai === null || nilai === '') return [];
  return [nilai];
};

const roleBidangDariBody = (body = {}) => {
  const hasil = {};
  for (const [kunci, nilai] of Object.entries(body || {})) {
    const cocok = /^role_bidang_(\d+)$/.exec(kunci);
    if (!cocok) continue;
    const daftar = arrayBody(nilai);
    if (daftar.length) hasil[cocok[1]] = daftar;
  }
  return hasil;
};

const adminKonteks = (req) => ({ izin: req.izin, admin: req.admin });

const tanganiGalatForm = (res, galat, render) => {
  if (galat instanceof AppError && galat.status < 500) {
    return render(galat.status, pesanGalat(galat));
  }
  throw galat;
};

export const buatAdminRouter = () => {
  const router = express.Router();

  router.use('/admin', tanpaCache, wajibLogin);

  // -------------------------------------------------------------------------
  // Dasbor
  // -------------------------------------------------------------------------
  router.get(
    '/admin',
    wajibIzin(['sso.users.read', 'sso.roles.read', 'sso.bidang.read']),
    async (req, res, next) => {
    try {
      const ringkasan = await ringkasanAdmin();
      return html(
        res,
        halamanAdminDasbor({ ringkasan, ...adminKonteks(req) })
      );
    } catch (galat) {
      return next(galat);
    }
  });

  // -------------------------------------------------------------------------
  // Pengguna
  // -------------------------------------------------------------------------
  router.get('/admin/users', wajibIzin('sso.users.read'), async (req, res, next) => {
    try {
      const data = await ambilDaftarUser({ q: req.query?.q, page: req.query?.page });
      return html(
        res,
        halamanAdminUsers({
          ...data,
          ...adminKonteks(req),
          pesan: pesanQuery(req)
        })
      );
    } catch (galat) {
      return next(galat);
    }
  });

  router.get('/admin/users/new', wajibIzin('sso.users.manage'), async (req, res, next) => {
    try {
      const [semuaRole, semuaBidang] = await Promise.all([ambilDaftarRole(), ambilDaftarBidang()]);
      const roleDefault = semuaRole.filter((role) => role.slug === 'user').map((role) => role.id);
      return html(
        res,
        halamanAdminUserBaru({
          semuaRole,
          semuaBidang,
          ...adminKonteks(req),
          csrf: req.csrfToken,
          nilai: { role_ids: roleDefault, bidang_ids: [], role_bidang: {} }
        })
      );
    } catch (galat) {
      return next(galat);
    }
  });

  router.post('/admin/users/new', formParser, wajibIzin('sso.users.manage'), async (req, res, next) => {
    const roleBidang = roleBidangDariBody(req.body);
    const nilai = {
      name: req.body?.name,
      email: req.body?.email,
      role_ids: arrayBody(req.body?.role_ids),
      bidang_ids: arrayBody(req.body?.bidang_ids),
      role_bidang: roleBidang,
      aktif: req.body?.aktif === '1'
    };
    try {
      verifikasiCsrf(req);
      await buatUserBaru(
        {
          name: req.body?.name,
          email: req.body?.email,
          password: req.body?.password,
          role_ids: arrayBody(req.body?.role_ids),
          bidang_ids: arrayBody(req.body?.bidang_ids),
          role_bidang: roleBidang,
          aktif: req.body?.aktif === '1'
        },
        metaReq(req),
        req.sesi
      );
      return res.redirect(303, `${urlSso('/admin/users')}?pesan=user-dibuat`);
    } catch (galat) {
      try {
        return await tanganiGalatForm(res, galat, async (status, pesan) => {
          const [semuaRole, semuaBidang] = await Promise.all([
            ambilDaftarRole(),
            ambilDaftarBidang()
          ]);
          return html(
            res,
            halamanAdminUserBaru({
              semuaRole,
              semuaBidang,
              ...adminKonteks(req),
              csrf: req.csrfToken,
              nilai,
              galat: pesan
            }),
            status
          );
        });
      } catch (eror) {
        return next(eror);
      }
    }
  });

  const tampilkanUserDetail = async (req, res, id, { pesan = '', galat = '', status = 200 } = {}) => {
    const detail = await ambilDetailUser(id);
    return html(
      res,
      halamanAdminUserDetail({
        detail,
        ...adminKonteks(req),
        csrf: req.csrfToken,
        pesan,
        galat
      }),
      status
    );
  };

  router.get('/admin/users/:id', wajibIzin('sso.users.read'), async (req, res, next) => {
    try {
      return await tampilkanUserDetail(req, res, req.params.id, { pesan: pesanQuery(req) });
    } catch (galat) {
      return next(galat);
    }
  });

  router.post('/admin/users/:id', formParser, wajibIzin('sso.users.manage'), async (req, res, next) => {
    try {
      verifikasiCsrf(req);
      await perbaruiUser(
        req.params.id,
        {
          name: req.body?.name,
          email: req.body?.email,
          aktif: req.body?.aktif === '1',
          role_ids: arrayBody(req.body?.role_ids),
          bidang_ids: arrayBody(req.body?.bidang_ids),
          role_bidang: roleBidangDariBody(req.body)
        },
        metaReq(req),
        req.sesi
      );
      return res.redirect(303, `${urlSso(`/admin/users/${req.params.id}`)}?pesan=user-disimpan`);
    } catch (galat) {
      try {
        return await tanganiGalatForm(res, galat, async (status, pesan) =>
          tampilkanUserDetail(req, res, req.params.id, { galat: pesan, status })
        );
      } catch (eror) {
        return next(eror);
      }
    }
  });

  const aksiPengguna = (handler) => async (req, res, next) => {
    const id = Number(req.params.id);
    try {
      verifikasiCsrf(req);
      const hasil = await handler(id, req, metaReq(req), req.sesi);
      const diriSendiri = id === Number(req.sesi.id);
      if (diriSendiri && hasil?.putusSesi) {
        hapusCookieSesi(res);
        return res.redirect(303, `${urlSso('/login')}?next=${encodeURIComponent(urlSso('/account'))}`);
      }
      return res.redirect(303, `${urlSso(`/admin/users/${id}`)}?pesan=${hasil?.pesan || ''}`);
    } catch (galat) {
      try {
        return await tanganiGalatForm(res, galat, async (status, pesan) =>
          tampilkanUserDetail(req, res, id, { galat: pesan, status })
        );
      } catch (eror) {
        return next(eror);
      }
    }
  };

  router.post(
    '/admin/users/:id/password',
    formParser,
    wajibIzin('sso.users.manage'),
    aksiPengguna(async (id, req, meta, aktor) => {
      await resetSandiPengguna(id, req.body?.password, meta, aktor);
      return { pesan: 'sandi-direset', putusSesi: true };
    })
  );

  router.post(
    '/admin/users/:id/2fa-reset',
    formParser,
    wajibIzin('sso.users.manage'),
    aksiPengguna(async (id, _req, meta, aktor) => {
      await resetTotpPengguna(id, meta, aktor);
      return { pesan: '2fa-direset', putusSesi: true };
    })
  );

  router.post(
    '/admin/users/:id/sessions-revoke',
    formParser,
    wajibIzin('sso.users.manage'),
    aksiPengguna(async (id, _req, meta, aktor) => {
      await cabutSemuaSesiPengguna(id, meta, aktor);
      return { pesan: 'sesi-dicabut', putusSesi: true };
    })
  );

  // -------------------------------------------------------------------------
  // Peran
  // -------------------------------------------------------------------------
  router.get('/admin/roles', wajibIzin('sso.roles.read'), async (req, res, next) => {
    try {
      const roles = await ambilDaftarRole();
      return html(
        res,
        halamanAdminRoles({
          roles,
          ...adminKonteks(req),
          pesan: pesanQuery(req)
        })
      );
    } catch (galat) {
      return next(galat);
    }
  });

  router.get('/admin/roles/new', wajibIzin('sso.roles.manage'), async (req, res, next) => {
    try {
      const permissions = await ambilDaftarPermission();
      return html(
        res,
        halamanAdminRoleBaru({
          permissions,
          ...adminKonteks(req),
          csrf: req.csrfToken,
          nilai: {}
        })
      );
    } catch (galat) {
      return next(galat);
    }
  });

  router.post('/admin/roles/new', formParser, wajibIzin('sso.roles.manage'), async (req, res, next) => {
    const nilai = {
      name: req.body?.name,
      slug: req.body?.slug,
      description: req.body?.description,
      permission_ids: arrayBody(req.body?.permission_ids)
    };
    try {
      verifikasiCsrf(req);
      await buatRoleBaru(
        {
          ...nilai,
          permission_ids: arrayBody(req.body?.permission_ids)
        },
        metaReq(req),
        req.sesi
      );
      return res.redirect(303, `${urlSso('/admin/roles')}?pesan=role-dibuat`);
    } catch (galat) {
      try {
        return await tanganiGalatForm(res, galat, async (status, pesan) => {
          const permissions = await ambilDaftarPermission();
          return html(
            res,
            halamanAdminRoleBaru({
              permissions,
              ...adminKonteks(req),
              csrf: req.csrfToken,
              nilai,
              galat: pesan
            }),
            status
          );
        });
      } catch (eror) {
        return next(eror);
      }
    }
  });

  const tampilkanRoleDetail = async (req, res, id, { pesan = '', galat = '', status = 200 } = {}) => {
    const data = await ambilDetailRole(id);
    return html(
      res,
      halamanAdminRoleDetail({
        data,
        ...adminKonteks(req),
        csrf: req.csrfToken,
        pesan,
        galat
      }),
      status
    );
  };

  router.get('/admin/roles/:id', wajibIzin('sso.roles.read'), async (req, res, next) => {
    try {
      return await tampilkanRoleDetail(req, res, req.params.id, { pesan: pesanQuery(req) });
    } catch (galat) {
      return next(galat);
    }
  });

  router.post('/admin/roles/:id', formParser, wajibIzin('sso.roles.manage'), async (req, res, next) => {
    try {
      verifikasiCsrf(req);
      await perbaruiRoleData(
        req.params.id,
        {
          name: req.body?.name,
          description: req.body?.description,
          permission_ids: arrayBody(req.body?.permission_ids)
        },
        metaReq(req),
        req.sesi
      );
      return res.redirect(303, `${urlSso(`/admin/roles/${req.params.id}`)}?pesan=role-disimpan`);
    } catch (galat) {
      try {
        return await tanganiGalatForm(res, galat, async (status, pesan) =>
          tampilkanRoleDetail(req, res, req.params.id, { galat: pesan, status })
        );
      } catch (eror) {
        return next(eror);
      }
    }
  });

  router.post(
    '/admin/roles/:id/hapus',
    formParser,
    wajibIzin('sso.roles.manage'),
    async (req, res, next) => {
      try {
        verifikasiCsrf(req);
        await hapusRoleData(req.params.id, metaReq(req), req.sesi);
        return res.redirect(303, `${urlSso('/admin/roles')}?pesan=role-dihapus`);
      } catch (galat) {
        try {
          return await tanganiGalatForm(res, galat, async (status, pesan) =>
            tampilkanRoleDetail(req, res, req.params.id, { galat: pesan, status })
          );
        } catch (eror) {
          return next(eror);
        }
      }
    }
  );

  // -------------------------------------------------------------------------
  // Izin
  // -------------------------------------------------------------------------
  router.get('/admin/permissions', wajibIzin('sso.roles.read'), async (req, res, next) => {
    try {
      const permissions = await ambilDaftarPermission();
      return html(
        res,
        halamanAdminPermissions({
          permissions,
          ...adminKonteks(req),
          csrf: req.csrfToken,
          nilai: {},
          pesan: pesanQuery(req)
        })
      );
    } catch (galat) {
      return next(galat);
    }
  });

  router.post('/admin/permissions/new', formParser, wajibIzin('sso.roles.manage'), async (req, res, next) => {
    const nilai = {
      slug: req.body?.slug,
      name: req.body?.name,
      app: req.body?.app,
      description: req.body?.description
    };
    try {
      verifikasiCsrf(req);
      await buatPermissionBaru(nilai, metaReq(req), req.sesi);
      return res.redirect(303, `${urlSso('/admin/permissions')}?pesan=izin-dibuat`);
    } catch (galat) {
      try {
        return await tanganiGalatForm(res, galat, async (status, pesan) => {
          const permissions = await ambilDaftarPermission();
          return html(
            res,
            halamanAdminPermissions({
              permissions,
              ...adminKonteks(req),
              csrf: req.csrfToken,
              nilai,
              galat: pesan
            }),
            status
          );
        });
      } catch (eror) {
        return next(eror);
      }
    }
  });

  const tampilkanPermissionDetail = async (req, res, id, { pesan = '', galat = '', status = 200 } = {}) => {
    const permission = await ambilDetailPermission(id);
    return html(
      res,
      halamanAdminPermissionDetail({
        permission,
        ...adminKonteks(req),
        csrf: req.csrfToken,
        pesan,
        galat
      }),
      status
    );
  };

  router.get('/admin/permissions/:id', wajibIzin('sso.roles.read'), async (req, res, next) => {
    try {
      return await tampilkanPermissionDetail(req, res, req.params.id, { pesan: pesanQuery(req) });
    } catch (galat) {
      return next(galat);
    }
  });

  router.post(
    '/admin/permissions/:id',
    formParser,
    wajibIzin('sso.roles.manage'),
    async (req, res, next) => {
      try {
        verifikasiCsrf(req);
        await perbaruiPermissionData(
          req.params.id,
          {
            name: req.body?.name,
            app: req.body?.app,
            description: req.body?.description
          },
          metaReq(req),
          req.sesi
        );
        return res.redirect(
          303,
          `${urlSso(`/admin/permissions/${req.params.id}`)}?pesan=izin-disimpan`
        );
      } catch (galat) {
        try {
          return await tanganiGalatForm(res, galat, async (status, pesan) =>
            tampilkanPermissionDetail(req, res, req.params.id, { galat: pesan, status })
          );
        } catch (eror) {
          return next(eror);
        }
      }
    }
  );

  router.post(
    '/admin/permissions/:id/hapus',
    formParser,
    wajibIzin('sso.roles.manage'),
    async (req, res, next) => {
      try {
        verifikasiCsrf(req);
        await hapusPermissionData(req.params.id, metaReq(req), req.sesi);
        return res.redirect(303, `${urlSso('/admin/permissions')}?pesan=izin-dihapus`);
      } catch (galat) {
        try {
          return await tanganiGalatForm(res, galat, async (status, pesan) =>
            tampilkanPermissionDetail(req, res, req.params.id, { galat: pesan, status })
          );
        } catch (eror) {
          return next(eror);
        }
      }
    }
  );

  // -------------------------------------------------------------------------
  // Bidang
  // -------------------------------------------------------------------------
  router.get('/admin/bidang', wajibIzin('sso.bidang.read'), async (req, res, next) => {
    try {
      const bidang = await ambilDaftarBidang();
      return html(
        res,
        halamanAdminBidang({
          bidang,
          ...adminKonteks(req),
          pesan: pesanQuery(req)
        })
      );
    } catch (galat) {
      return next(galat);
    }
  });

  router.get('/admin/bidang/new', wajibIzin('sso.bidang.manage'), async (req, res, next) => {
    try {
      return html(
        res,
        halamanAdminBidangBaru({
          ...adminKonteks(req),
          csrf: req.csrfToken,
          nilai: {}
        })
      );
    } catch (galat) {
      return next(galat);
    }
  });

  router.post('/admin/bidang/new', formParser, wajibIzin('sso.bidang.manage'), async (req, res, next) => {
    const nilai = {
      kode: req.body?.kode,
      nama: req.body?.nama,
      description: req.body?.description,
      aktif: req.body?.aktif === '1' ? '1' : '0'
    };
    try {
      verifikasiCsrf(req);
      await buatBidangBaru(
        {
          ...nilai,
          aktif: req.body?.aktif === '1'
        },
        metaReq(req),
        req.sesi
      );
      return res.redirect(303, `${urlSso('/admin/bidang')}?pesan=bidang-dibuat`);
    } catch (galat) {
      try {
        return await tanganiGalatForm(res, galat, async (status, pesan) =>
          html(
            res,
            halamanAdminBidangBaru({
              ...adminKonteks(req),
              csrf: req.csrfToken,
              nilai,
              galat: pesan
            }),
            status
          )
        );
      } catch (eror) {
        return next(eror);
      }
    }
  });

  const tampilkanBidangDetail = async (req, res, id, { pesan = '', galat = '', status = 200 } = {}) => {
    const data = await ambilDetailBidang(id);
    return html(
      res,
      halamanAdminBidangDetail({
        data,
        ...adminKonteks(req),
        csrf: req.csrfToken,
        pesan,
        galat
      }),
      status
    );
  };

  router.get('/admin/bidang/:id', wajibIzin('sso.bidang.read'), async (req, res, next) => {
    try {
      return await tampilkanBidangDetail(req, res, req.params.id, { pesan: pesanQuery(req) });
    } catch (galat) {
      return next(galat);
    }
  });

  router.post('/admin/bidang/:id', formParser, wajibIzin('sso.bidang.manage'), async (req, res, next) => {
    try {
      verifikasiCsrf(req);
      await perbaruiBidangData(
        req.params.id,
        {
          kode: req.body?.kode,
          nama: req.body?.nama,
          description: req.body?.description,
          aktif: req.body?.aktif === '1'
        },
        metaReq(req),
        req.sesi
      );
      return res.redirect(303, `${urlSso(`/admin/bidang/${req.params.id}`)}?pesan=bidang-disimpan`);
    } catch (galat) {
      try {
        return await tanganiGalatForm(res, galat, async (status, pesan) =>
          tampilkanBidangDetail(req, res, req.params.id, { galat: pesan, status })
        );
      } catch (eror) {
        return next(eror);
      }
    }
  });

  router.post(
    '/admin/bidang/:id/hapus',
    formParser,
    wajibIzin('sso.bidang.manage'),
    async (req, res, next) => {
      try {
        verifikasiCsrf(req);
        await hapusBidangData(req.params.id, metaReq(req), req.sesi);
        return res.redirect(303, `${urlSso('/admin/bidang')}?pesan=bidang-dihapus`);
      } catch (galat) {
        try {
          return await tanganiGalatForm(res, galat, async (status, pesan) =>
            tampilkanBidangDetail(req, res, req.params.id, { galat: pesan, status })
          );
        } catch (eror) {
          return next(eror);
        }
      }
    }
  );

  return router;
};
