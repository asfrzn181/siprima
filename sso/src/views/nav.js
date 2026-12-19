import { esc, urlSso } from './layout.js';

const tautan = (href, label, aktif) =>
  `<a href="${esc(href)}"${aktif ? ' aria-current="page"' : ''}>${esc(label)}</a>`;

export const navigasiSso = ({ aktif = '', izin = [], admin = false } = {}) => {
  const slugs = new Set((izin || []).map((item) => item.slug));
  const boleh = (nama) => admin || slugs.has(nama);
  const adminAny =
    boleh('sso.users.read') || boleh('sso.roles.read') || boleh('sso.bidang.read');
  const bagian = [tautan(urlSso('/account'), 'Akun', aktif === 'akun')];

  if (adminAny) {
    bagian.push(tautan(urlSso('/admin'), 'Dasbor', aktif === 'dasbor'));
  }
  if (boleh('sso.users.read')) {
    bagian.push(
      tautan(urlSso('/admin/users'), 'Pengguna', String(aktif).startsWith('pengguna'))
    );
  }
  if (boleh('sso.bidang.read')) {
    bagian.push(
      tautan(urlSso('/admin/bidang'), 'Bidang', String(aktif).startsWith('bidang'))
    );
  }
  if (boleh('sso.roles.read')) {
    bagian.push(tautan(urlSso('/admin/roles'), 'Peran', String(aktif).startsWith('peran')));
    bagian.push(tautan(urlSso('/admin/permissions'), 'Izin', String(aktif).startsWith('izin')));
  }
  return bagian.join('\n    ');
};
