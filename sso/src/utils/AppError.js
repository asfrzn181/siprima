export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

export const pesanGalat = (galat, bawaan = 'Terjadi kesalahan. Silakan coba lagi.') => {
  if (galat instanceof AppError || (galat?.status && galat?.message && galat.expose !== false)) {
    return galat.message || bawaan;
  }
  return bawaan;
};
