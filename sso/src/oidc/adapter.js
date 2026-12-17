import { one, query } from '../config/db.js';
import { cariClientMetadata } from '../repositories/client.repository.js';

const sekarangDetik = () => Math.floor(Date.now() / 1000);

const payloadDariBaris = (baris) => {
  const payload = JSON.parse(baris.payload);
  if (baris.consumed_at !== null && baris.consumed_at !== undefined) {
    payload.consumed = Number(baris.consumed_at);
  }
  return payload;
};

// Adapter MySQL untuk seluruh model oidc-provider. Model Client dibaca dari
// registry sso_clients; model lain disimpan di tabel generik oidc_payloads.
export class MysqlAdapter {
  constructor(model) {
    this.model = model;
  }

  async upsert(id, payload, expiresIn) {
    if (this.model === 'Client') return;
    const expiresAt =
      typeof expiresIn === 'number' && Number.isFinite(expiresIn)
        ? sekarangDetik() + expiresIn + 15
        : null;

    await query(
      `INSERT INTO oidc_payloads
         (model, id, payload, grant_id, uid, user_code, expires_at, consumed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
       ON DUPLICATE KEY UPDATE
         payload = VALUES(payload),
         grant_id = VALUES(grant_id),
         uid = VALUES(uid),
         user_code = VALUES(user_code),
         expires_at = VALUES(expires_at),
         consumed_at = NULL`,
      [
        this.model,
        String(id),
        JSON.stringify(payload),
        payload?.grantId || null,
        payload?.uid || null,
        payload?.userCode || null,
        expiresAt
      ]
    );
  }

  async find(id) {
    if (this.model === 'Client') {
      return (await cariClientMetadata(id)) || undefined;
    }
    const baris = await one(
      'SELECT payload, consumed_at FROM oidc_payloads WHERE model = ? AND id = ? LIMIT 1',
      [this.model, String(id)]
    );
    if (!baris) return undefined;
    return payloadDariBaris(baris);
  }

  async findByUid(uid) {
    const baris = await one(
      `SELECT payload, consumed_at FROM oidc_payloads
        WHERE model = ? AND uid = ? LIMIT 1`,
      [this.model, String(uid)]
    );
    if (!baris) return undefined;
    return payloadDariBaris(baris);
  }

  async findByUserCode(userCode) {
    const baris = await one(
      `SELECT payload, consumed_at FROM oidc_payloads
        WHERE model = ? AND user_code = ? LIMIT 1`,
      [this.model, String(userCode)]
    );
    if (!baris) return undefined;
    return payloadDariBaris(baris);
  }

  async consume(id) {
    if (this.model === 'Client') return;
    await query(
      `UPDATE oidc_payloads SET consumed_at = ?
        WHERE model = ? AND id = ? AND consumed_at IS NULL`,
      [sekarangDetik(), this.model, String(id)]
    );
  }

  async destroy(id) {
    if (this.model === 'Client') return;
    await query('DELETE FROM oidc_payloads WHERE model = ? AND id = ?', [
      this.model,
      String(id)
    ]);
  }

  async revokeByGrantId(grantId) {
    if (this.model === 'Client') return;
    await query('DELETE FROM oidc_payloads WHERE model = ? AND grant_id = ?', [
      this.model,
      String(grantId)
    ]);
  }
}

export const bersihkanPayloadKedaluwarsa = () =>
  query('DELETE FROM oidc_payloads WHERE expires_at IS NOT NULL AND expires_at < ?', [
    sekarangDetik() - 86400
  ]);
