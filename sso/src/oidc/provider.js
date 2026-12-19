import Provider from 'oidc-provider';
import { env } from '../config/env.js';
import { klienFirstParty } from '../repositories/client.repository.js';
import { halamanGalat } from '../views/pages.js';
import { cariAkun } from './account.js';
import { MysqlAdapter } from './adapter.js';
import { muatAtauBuatJwks } from './keys.js';

export const buatProvider = async () => {
  const jwks = muatAtauBuatJwks();

  const provider = new Provider(env.issuer, {
    adapter: MysqlAdapter,
    jwks,
    // Klien dimuat dari tabel sso_clients melalui adapter (model 'Client').
    clients: [],

    claims: {
      openid: ['sub'],
      profile: ['name', 'preferred_username', 'updated_at'],
      email: ['email', 'email_verified'],
      roles: [
        'roles',
        'permissions',
        'bidang',
        'roles_bidang',
        'permissions_bidang'
      ]
    },
    // Sertakan klaim scope (email, name, roles, ...) juga di ID token agar
    // klien tidak wajib memanggil /me; userinfo tetap tersedia.
    conformIdTokenClaims: false,
    scopes: ['openid', 'profile', 'email', 'roles', 'offline_access'],
    responseTypes: ['code'],
    grantTypes: ['authorization_code', 'refresh_token'],

    // Selalu wajib PKCE (S256) untuk semua klien.
    pkce: {
      required: () => true
    },

    features: {
      devInteractions: { enabled: false },
      registration: { enabled: false },
      introspection: { enabled: false },
      revocation: { enabled: true },
      dPoP: { enabled: false }
    },

    cookies: {
      names: {
        session: env.cookieNames.oidcSession,
        interaction: env.cookieNames.oidcInteraction,
        resume: env.cookieNames.oidcResume
      },
      long: {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.https,
        path: env.cookiePath
      },
      short: {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.https,
        path: env.cookiePath
      },
      keys: [env.cookieSecret]
    },

    interactions: {
      // URL absolut-path perlu menyertakan basePath karena provider dipasang
      // di bawah basePath (mis. /sso).
      url: (_ctx, interaction) => `${env.basePath}/interaction/${interaction.uid}`
    },

    findAccount: cariAkun,

    // Klien first-party (mis. SiPrima) tidak perlu layar consent. Klien pihak
    // ketiga tetap melihat halaman consent yang dirender aplikasi ini.
    loadExistingGrant: async (ctx) => {
      const clientId = ctx.oidc.client.clientId;
      const grantId =
        ctx.oidc.result?.consent?.grantId || ctx.oidc.session.grantIdFor(clientId);
      const firstParty = await klienFirstParty(clientId);
      const prompt = String(ctx.oidc.params?.prompt || '')
        .split(' ')
        .filter(Boolean);
      const mintaConsent = prompt.includes('consent');
      const scopeDiminta = [...(ctx.oidc.requestParamOIDCScopes || [])];
      const claimsDiminta = [...(ctx.oidc.requestParamClaims || [])];

      if (grantId) {
        const grant = await ctx.oidc.provider.Grant.find(grantId);
        if (grant && firstParty && !mintaConsent) {
          if (scopeDiminta.length) grant.addOIDCScope(scopeDiminta);
          if (claimsDiminta.length) grant.addOIDCClaims(claimsDiminta);
          await grant.save();
        }
        return grant;
      }

      if (firstParty && !mintaConsent) {
        const grant = new ctx.oidc.provider.Grant({
          accountId: ctx.oidc.session.accountId,
          clientId
        });
        if (scopeDiminta.length) grant.addOIDCScope(scopeDiminta);
        if (claimsDiminta.length) grant.addOIDCClaims(claimsDiminta);
        await grant.save();
        return grant;
      }

      return undefined;
    },

    ttl: {
      AccessToken: 60 * 60,
      AuthorizationCode: 2 * 60,
      IdToken: 60 * 60,
      RefreshToken: 30 * 24 * 60 * 60,
      Session: env.sessionJam * 60 * 60,
      Interaction: Math.max(15 * 60, env.challengeTtlMenit * 60 + 10 * 60),
      Grant: 30 * 24 * 60 * 60
    },

    renderError: async (ctx) => {
      ctx.type = 'html';
      ctx.body = halamanGalat({
        judul: 'Permintaan tidak dapat diproses',
        pesan: 'Permintaan OIDC tidak valid atau sudah kedaluwarsa. Silakan ulangi dari aplikasi.',
        hrefKembali: `${env.basePath}/`,
        labelKembali: 'Kembali ke SSO'
      });
    }
  });

  provider.proxy = env.trustProxy > 0;

  provider.on('server_error', (ctx, galat) => {
    console.error('[sso][oidc] server_error:', galat?.message || galat);
  });
  provider.on('grant.error', (ctx, galat) => {
    console.error('[sso][oidc] grant.error:', galat?.message || galat);
  });
  provider.on('authorization.error', (ctx, galat) => {
    console.error('[sso][oidc] authorization.error:', galat?.message || galat);
  });

  return provider;
};
