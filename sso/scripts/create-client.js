import { tutupPool } from '../src/config/db.js';
import {
  cariClient,
  perbaruiClient,
  tambahClient
} from '../src/repositories/client.repository.js';
import { enkripsi, randomToken } from '../src/utils/crypto.js';
import {
  ada,
  ambil,
  arrayJson,
  parseArgs,
  semua,
  validasiClientId,
  validasiNama,
  validasiRedirectUri
} from './lib/utils.js';

const BANTUAN = `
Penggunaan (klien baru):
  npm run client:create -- --id <client_id> --name "<nama>" --redirect-uri <url> [--redirect-uri <url> ...]
                           [--post-logout-uri <url> ...] [--third-party] [--public]

Memperbarui klien yang sudah ada (cukup sebut opsi yang berubah):
  npm run client:create -- --id siprima --redirect-uri https://www.asfrzn.web.id/siprima/auth/callback

Opsi:
  --id               ID klien (huruf kecil, angka, titik, garis bawah, tanda hubung).
  --name             Nama tampilan klien.
  --redirect-uri     Redirect URI callback (boleh diulang). Wajib https, kecuali localhost.
  --post-logout-uri  Redirect URI setelah logout (boleh diulang).
  --third-party      Klien pihak ketiga: pengguna melihat layar consent.
  --public           Klien publik tanpa secret (token_endpoint_auth_method=none).
  --confidential     Paksa klien rahasia (secret) saat memperbarui klien publik.
  --rotate-secret    Buat ulang client secret untuk klien rahasia.
  --secret <nilai>   Tentukan client secret sendiri (minimal 16 karakter).
  --help             Tampilkan bantuan ini.

Grant type yang didaftarkan: authorization_code dan refresh_token.
Response type: code. PKCE (S256) selalu diwajibkan oleh server SSO.
`;

const rapikanUnik = (daftar) => [...new Set(daftar)];

const jalankan = async () => {
  const opsi = parseArgs();
  if (ada(opsi, 'help') || ada(opsi, 'bantuan')) {
    console.log(BANTUAN.trim());
    return;
  }

  const clientId = validasiClientId(ambil(opsi, 'id'));
  const existing = await cariClient(clientId);

  const namaInput = ambil(opsi, 'name');
  const nama = validasiNama(namaInput !== undefined ? namaInput : existing?.name, '--name');

  const redirectInput = semua(opsi, 'redirect-uri');
  const redirectUris = rapikanUnik(
    redirectInput.length
      ? redirectInput.map(validasiRedirectUri)
      : arrayJson(existing?.redirect_uris)
  );
  if (!redirectUris.length) {
    throw new Error('Minimal satu --redirect-uri wajib diisi untuk klien baru.');
  }

  const logoutInput = semua(opsi, 'post-logout-uri');
  const postLogoutUris = rapikanUnik(
    logoutInput.length
      ? logoutInput.map(validasiRedirectUri)
      : arrayJson(existing?.post_logout_redirect_uris)
  );

  const flagPublik = ada(opsi, 'public');
  const flagRahasia = ada(opsi, 'confidential');
  if (flagPublik && flagRahasia) {
    throw new Error('Pilih salah satu: --public atau --confidential.');
  }
  const existingPublik = existing ? existing.token_endpoint_auth_method === 'none' : false;
  const publik = flagPublik ? true : flagRahasia ? false : existingPublik;
  const authMethod = publik ? 'none' : 'client_secret_basic';
  const firstParty = ada(opsi, 'third-party') ? false : existing ? Number(existing.first_party) === 1 : true;

  const secretInput = ambil(opsi, 'secret');
  const rotate = ada(opsi, 'rotate-secret');
  let secretBaru = null;
  if (!publik) {
    if (secretInput !== undefined) {
      if (String(secretInput).length < 16) {
        throw new Error('--secret minimal 16 karakter.');
      }
      secretBaru = String(secretInput);
    } else if (rotate || !existing || !existing.client_secret_enc) {
      secretBaru = randomToken(32);
    }
  }

  const dataUmum = {
    clientId,
    name: nama,
    redirectUris,
    postLogoutRedirectUris: postLogoutUris,
    grantTypes: ['authorization_code', 'refresh_token'],
    responseTypes: ['code'],
    firstParty
  };

  if (!existing) {
    await tambahClient({
      ...dataUmum,
      clientSecret: publik ? null : secretBaru,
      tokenEndpointAuthMethod: authMethod,
      aktif: true
    });
  } else {
    let clientSecretEnc = null;
    if (!publik) {
      clientSecretEnc = secretBaru
        ? enkripsi(secretBaru)
        : existing.client_secret_enc || enkripsi((secretBaru = randomToken(32)));
    }
    await perbaruiClient({
      ...dataUmum,
      clientSecretEnc,
      tokenEndpointAuthMethod: authMethod,
      aktif: true
    });
  }

  console.log(`[client:create] klien ${existing ? 'diperbarui' : 'dibuat'}: ${clientId}`);
  console.log(`  nama            : ${nama}`);
  console.log(`  tipe            : ${publik ? 'publik (tanpa secret)' : 'rahasia (client_secret_basic)'}`);
  console.log(`  pihak           : ${firstParty ? 'first-party (consent otomatis)' : 'third-party (layar consent)'}`);
  console.log(`  redirect URI    : ${redirectUris.join(', ')}`);
  console.log(`  post logout URI : ${postLogoutUris.length ? postLogoutUris.join(', ') : '-'}`);
  if (!publik) {
    if (secretBaru) {
      console.log(`  client secret   : ${secretBaru}`);
      console.log('  PENTING: simpan secret ini sekarang; CLI tidak menampilkannya lagi.');
    } else {
      console.log('  client secret   : (tidak berubah)');
    }
  }
};

try {
  await jalankan();
} catch (galat) {
  console.error('[client:create] gagal:', galat.message);
  process.exitCode = 1;
} finally {
  await tutupPool().catch(() => {});
}
