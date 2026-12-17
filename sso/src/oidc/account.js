import { cariUserById } from '../repositories/user.repository.js';

// Account model untuk oidc-provider. `sub` adalah id numerik pengguna SSO
// sebagai string; klien aplikasi menyimpannya sebagai identitas eksternal.
export const cariAkun = async (_ctx, sub) => {
  if (!/^\d+$/.test(String(sub || ''))) return undefined;
  const user = await cariUserById(Number(sub));
  if (!user || !user.aktif) return undefined;

  return {
    accountId: String(user.id),
    async claims(_use, scope) {
      const daftarScope = new Set(String(scope || '').split(' ').filter(Boolean));
      const hasil = { sub: String(user.id) };

      if (daftarScope.has('email')) {
        hasil.email = user.email;
        hasil.email_verified = Boolean(user.email_verified);
      }
      if (daftarScope.has('profile')) {
        hasil.name = user.name;
        hasil.preferred_username = user.email;
        const waktu = new Date(user.updated_at).getTime();
        hasil.updated_at = Number.isFinite(waktu)
          ? Math.floor(waktu / 1000)
          : Math.floor(Date.now() / 1000);
      }
      if (daftarScope.has('roles')) {
        hasil.roles = [user.role || 'user'];
      }
      return hasil;
    }
  };
};
