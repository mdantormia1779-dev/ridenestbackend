import { prisma } from "../../config/db.js";
import { AppError } from "../../middlewares/errorHandler.js";
import { comparePassword, hashPassword, signToken } from "../../utils/auth.js";
import { loginSchema, registerSchema } from "./auth.validation.js";

const safeUserSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  isBlocked: true,
  createdAt: true,
};

export async function register(req, res, next) {
  try {
    const data = registerSchema.parse(req.body);

    const existing = await prisma.user.findUnique({
      where: { email: data.email.toLowerCase() },
      select: { id: true },
    });

    if (existing) {
      return next(new AppError("Email is already registered", 409));
    }

    const passwordHash = await hashPassword(data.password);

    const user = await prisma.user.create({
      data: {
        name: data.name,
        email: data.email.toLowerCase(),
        phone: data.phone ?? null,
        passwordHash,
        role: data.role,
      },
      select: safeUserSelect,
    });

    const token = signToken(user);

    res.status(201).json({
      success: true,
      message: "Registration successful",
      token,
      user,
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req, res, next) {
  try {
    const data = loginSchema.parse(req.body);

    const user = await prisma.user.findUnique({
      where: { email: data.email.toLowerCase() },
    });

    if (!user || !user.passwordHash) {
      return next(new AppError("Invalid email or password", 401));
    }

    if (user.isBlocked) {
      return next(new AppError("Account is blocked", 403));
    }

    const isMatch = await comparePassword(data.password, user.passwordHash);
    if (!isMatch) {
      return next(new AppError("Invalid email or password", 401));
    }

    const token = signToken(user);
    const { passwordHash, ...safeUser } = user;

    res.json({
      success: true,
      message: "Login successful",
      token,
      user: safeUser,
    });
  } catch (err) {
    next(err);
  }
}

export async function getMe(req, res, next) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: safeUserSelect,
    });

    if (!user) {
      return next(new AppError("User not found", 404));
    }

    res.json({
      success: true,
      user,
    });
  } catch (err) {
    next(err);
  }
}

import { updateProfileSchema } from "./auth.validation.js";

export async function updateMe(req, res, next) {
  try {
    const data = updateProfileSchema.parse(req.body);

    const updatedUser = await prisma.user.update({
      where: { id: req.user.id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.phone !== undefined && { phone: data.phone }),
      },
      select: safeUserSelect,
    });

    res.json({
      success: true,
      message: "Profile updated",
      user: updatedUser,
    });
  } catch (err) {
    next(err);
  }
}

import { changePasswordSchema } from "./auth.validation.js";

export async function changePassword(req, res, next) {
  try {
    const data = changePasswordSchema.parse(req.body);

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { id: true, passwordHash: true, isBlocked: true },
    });

    if (!user) {
      return next(new AppError("User not found", 404));
    }

    if (user.isBlocked) {
      return next(new AppError("Account is blocked", 403));
    }

    if (!user.passwordHash) {
      return next(
        new AppError("Password login is not enabled for this account", 400)
      );
    }

    const isMatch = await comparePassword(data.currentPassword, user.passwordHash);
    if (!isMatch) {
      return next(new AppError("Current password is incorrect", 401));
    }

    const passwordHash = await hashPassword(data.newPassword);

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    res.json({
      success: true,
      message: "Password updated successfully",
    });
  } catch (err) {
    next(err);
  }
}