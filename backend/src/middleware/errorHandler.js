import { AppError, sendError } from "../utils/errors.js";

export const notFound = (req, res) => sendError(res, 404, "NOT_FOUND", "Route not found");

export const errorHandler = (error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof AppError) {
    return sendError(res, error.status, error.code, error.message);
  }

  if (error?.type === "entity.parse.failed") {
    return sendError(res, 400, "VALIDATION", "Request body is not valid JSON.");
  }

  console.error(error);

  return sendError(res, 500, "SERVER_ERROR", "Something went wrong on our side.");
};
