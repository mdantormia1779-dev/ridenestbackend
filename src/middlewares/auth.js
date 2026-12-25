import { prisma } from "../config/db.js";
import { verifyToken } from "../utils/auth.js";
import { AppError } from "./errorHandler.js";

export async function verifyJWT(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith("Bearer ")
      ? authHeader.slice(7)
      : null;
    const token = bearerToken || req.cookies?.token;

    if (!token) {
      return next(new AppError("Authentication required", 401));
    }

    const payload = verifyToken(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, name: true, email: true, role: true, isBlocked: true },
    });

    if (!user) {
      return next(new AppError("User no longer exists", 401));
    }
    if (user.isBlocked) {
      return next(new AppError("Account is blocked", 403));
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}