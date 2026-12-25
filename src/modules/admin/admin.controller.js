import { AppError } from "../../middlewares/errorHandler.js";
import {
  getAdminUsers,
  updateUserRole,
  updateUserStatus,
  deleteUserById, // add this in admin.service.js (or match its export name)
} from "./admin.service.js";

export async function listUsersController(req, res, next) {
  try {
    const { role, search } = req.query;
    const users = await getAdminUsers({ role, search });
    return res.status(200).json({ success: true, users });
  } catch (err) {
    next(err);
  }
}

export async function changeUserRoleController(req, res, next) {
  try {
    const { id } = req.params;
    const { role } = req.body || {};

    const user = await updateUserRole(id, role);
    return res.status(200).json({
      success: true,
      message: "User role updated successfully",
      user,
    });
  } catch (err) {
    if (err?.code === "P2025") {
      return next(new AppError("User not found", 404));
    }
    next(err);
  }
}

export async function changeUserStatusController(req, res, next) {
  try {
    const { id } = req.params;
    const { status } = req.body || {};

    if (req.user?.id === id && status === "Blocked") {
      return next(new AppError("You cannot block your own account", 400));
    }

    const user = await updateUserStatus(id, status);
    return res.status(200).json({
      success: true,
      message: `User ${status === "Blocked" ? "blocked" : "unblocked"} successfully`,
      user,
    });
  } catch (err) {
    if (err?.code === "P2025") {
      return next(new AppError("User not found", 404));
    }
    next(err);
  }
}

export async function deleteUserController(req, res, next) {
  try {
    const { id } = req.params;

    const currentUserId = req.user?.id ?? req.user?.userId;
    if (currentUserId && currentUserId === id) {
      return next(new AppError("You cannot delete your own account", 400));
    }

    await deleteUserById(id);
    return res.status(200).json({
      success: true,
      message: "User deleted successfully",
    });
  } catch (err) {
    if (err?.code === "P2025") {
      return next(new AppError("User not found", 404));
    }
    if (err?.code === "P2003") {
      return next(
        new AppError(
          "Cannot delete user because related records exist",
          409
        )
      );
    }
    next(err);
  }
}

export async function listVehiclesController(req, res, next) {
  try {
    const vehicles = await prisma.vehicle.findMany({
      orderBy: { createdAt: "desc" },
    });
    return res.status(200).json({ success: true, vehicles });
  } catch (err) {
    next(err);
  }
}

export async function changeVehicleStatusController(req, res, next) {
  try {
    const { id } = req.params;
    const { status } = req.body || {};
    const vehicle = await prisma.vehicle.update({
      where: { id },
      data: { status },
    });
    return res.status(200).json({ success: true, vehicle });
  } catch (err) {
    next(err);
  }
}

export async function deleteVehicleController(req, res, next) {
  try {
    const { id } = req.params;
    await prisma.vehicle.delete({ where: { id } });
    return res.status(200).json({ success: true, message: "Vehicle deleted" });
  } catch (err) {
    next(err);
  }
}