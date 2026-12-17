import mysql from 'mysql2/promise';
import { env } from './env.js';

export const connectionConfig = {
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.name,
  charset: 'utf8mb4',
  // Samakan dengan zona waktu server MySQL. Kita memakai NOW(3)/DATE_ADD untuk
  // waktu agar konsisten; nilai timezone terutama memengaruhi DATETIME yang
  // dikembalikan sebagai objek Date.
  timezone: env.db.timezone,
  supportBigNumbers: true,
  bigNumberStrings: false,
  decimalNumbers: true,
  ...(env.db.ssl ? { ssl: { rejectUnauthorized: true } } : {})
};

export const pool = mysql.createPool({
  ...connectionConfig,
  waitForConnections: true,
  connectionLimit: env.db.poolMax,
  maxIdle: env.db.poolMax,
  idleTimeout: 60000,
  queueLimit: 0,
  enableKeepAlive: true
});

// mysql2 menolak undefined/NaN sebagai parameter; ubah menjadi NULL.
const bersihkanParams = (params) =>
  params.map((nilai) =>
    nilai === undefined || (typeof nilai === 'number' && Number.isNaN(nilai)) ? null : nilai
  );

export const query = async (sql, params = []) => {
  const [rows] = await pool.query(sql, bersihkanParams(params));
  return rows;
};

export const one = async (sql, params = []) => {
  const rows = await query(sql, params);
  return rows[0] || null;
};

export const withTransaction = async (handler) => {
  const koneksi = await pool.getConnection();
  try {
    await koneksi.beginTransaction();
    const hasil = await handler(koneksi);
    await koneksi.commit();
    return hasil;
  } catch (error) {
    await koneksi.rollback();
    throw error;
  } finally {
    koneksi.release();
  }
};

export const cekKoneksi = async () => {
  const koneksi = await pool.getConnection();
  try {
    await koneksi.ping();
    return true;
  } finally {
    koneksi.release();
  }
};

export const tutupPool = () => pool.end();
