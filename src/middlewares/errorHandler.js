import { ZodError } from "zod";
import { env } from "../config/env.js";

export class AppError extends Error {
  constructor(message, statusCode = 400, errors = null) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
  }
}

export function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || "Internal server error";
  let errors = err.errors || null;

  if (err instanceof ZodError) {
    statusCode = 400;
    message = "Validation failed";
    errors = err.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  } else if (err.code === "P2002") {
    statusCode = 409;
    message = "Duplicate field value";
  } else if (err.code === "P2025") {
    statusCode = 404;
    message = "Record not found";
  } else if (err.name === "JsonWebTokenError") {
    statusCode = 401;
    message = "Invalid token";
  } else if (err.name === "TokenExpiredError") {
    statusCode = 401;
    message = "Token expired";
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(errors && { errors }),
    ...(env.nodeEnv !== "production" && { stack: err.stack }),
  });
}