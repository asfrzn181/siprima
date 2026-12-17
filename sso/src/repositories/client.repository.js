import { one, query } from '../config/db.js';
import { dekripsi, enkripsi } from '../utils/crypto.js';

const parseJsonArray = (nilai) => {
  if (Array.isArray(nilai)) return nilai;
  try {
    const hasil = JSON.parse(nilai);
    return Array.isArray(hasil) ? hasil : [];
  } catch {
    return [];
  }
};

const metadataKlien = (baris) => ({
  client_id: baris.client_id,
  client_name: baris.name,
  application_type: 'web',
  redirect_uris: parseJsonArray(baris.redirect_uris),
  post_logout_redirect_uris: parseJsonArray(baris.post_logout_redirect_uris),
  grant_types: parseJsonArray(baris.grant_types),
  response_types: parseJsonArray(baris.response_types),
  token_endpoint_auth_method: baris.token_endpoint_auth_method,
  ...(baris.client_secret_enc ? { client_secret: dekripsi(baris.client_secret_enc) } : {})
});

export const cariClient = (clientId) =>
  one('SELECT * FROM sso_clients WHERE client_id = ? LIMIT 1', [String(clientId || '')]);

export const cariClientAktif = (clientId) =>
  one('SELECT * FROM sso_clients WHERE client_id = ? AND aktif = 1 LIMIT 1', [String(clientId || '')]);

export const cariClientMetadata = async (clientId) => {
  const baris = await cariClientAktif(clientId);
  return baris ? metadataKlien(baris) : null;
};

export const klienFirstParty = async (clientId) => {
  const baris = await cariClientAktif(clientId);
  return Boolean(baris && Number(baris.first_party) === 1);
};

export const tambahClient = async ({
  clientId,
  name,
  clientSecret = null,
  redirectUris,
  postLogoutRedirectUris = [],
  grantTypes,
  responseTypes,
  tokenEndpointAuthMethod,
  firstParty = true,
  aktif = true
}) =>
  query(
    `INSERT INTO sso_clients
       (client_id, name, client_secret_enc, redirect_uris, post_logout_redirect_uris,
        grant_types, response_types, token_endpoint_auth_method, first_party, aktif)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      clientId,
      name,
      clientSecret ? enkripsi(clientSecret) : null,
      JSON.stringify(redirectUris),
      JSON.stringify(postLogoutRedirectUris),
      JSON.stringify(grantTypes),
      JSON.stringify(responseTypes),
      tokenEndpointAuthMethod,
      firstParty ? 1 : 0,
      aktif ? 1 : 0
    ]
  );

export const perbaruiClient = async ({
  clientId,
  name,
  clientSecretEnc,
  redirectUris,
  postLogoutRedirectUris,
  grantTypes,
  responseTypes,
  tokenEndpointAuthMethod,
  firstParty,
  aktif = true
}) =>
  query(
    `UPDATE sso_clients
        SET name = ?,
            client_secret_enc = ?,
            redirect_uris = ?,
            post_logout_redirect_uris = ?,
            grant_types = ?,
            response_types = ?,
            token_endpoint_auth_method = ?,
            first_party = ?,
            aktif = ?
      WHERE client_id = ?`,
    [
      name,
      clientSecretEnc,
      JSON.stringify(redirectUris),
      JSON.stringify(postLogoutRedirectUris),
      JSON.stringify(grantTypes),
      JSON.stringify(responseTypes),
      tokenEndpointAuthMethod,
      firstParty ? 1 : 0,
      aktif ? 1 : 0,
      clientId
    ]
  );
