export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
  }
}

export const sendError = (res, status, code, message) =>
  res.status(status).json({ success: false, message, code });
