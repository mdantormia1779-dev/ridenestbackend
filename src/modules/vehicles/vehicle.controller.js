import { AppError } from "../../middlewares/errorHandler.js";
import {
  listPublicVehicles,
  getVehicleById,
  listOwnerVehicles,
  createVehicle,
  updateOwnerVehicle,
  deleteVehicle,
  listAdminVehicles,
  updateVehicleApprovalStatus,
} from "./vehicle.service.js";

function handlePrismaError(err, next) {
  if (err?.code === "P2025") {
    return next(new AppError("Vehicle not found", 404));
  }
  if (err?.code === "P2002") {
    return next(new AppError("Registration number already exists", 409));
  }
  if (err?.code === "P2003") {
    return next(
      new AppError("Cannot delete vehicle because related bookings exist", 409)
    );
  }
  return next(err);
}

export async function listPublicVehiclesController(req, res, next) {
  try {
    const vehicles = await listPublicVehicles(req.query);
    return res.status(200).json({ success: true, vehicles });
  } catch (err) {
    next(err);
  }
}

export async function getVehicleByIdController(req, res, next) {
  try {
    const vehicle = await getVehicleById(req.params.id);
    return res.status(200).json({ success: true, vehicle });
  } catch (err) {
    handlePrismaError(err, next);
  }
}

export async function listMyVehiclesController(req, res, next) {
  try {
    const ownerId = req.user?.id ?? req.user?.userId;
    const vehicles = await listOwnerVehicles(ownerId);
    return res.status(200).json({ success: true, vehicles });
  } catch (err) {
    next(err);
  }
}

export async function createVehicleController(req, res, next) {
  try {
    const ownerId = req.user?.id ?? req.user?.userId;
    const required = [
      "title",
      "brand",
      "model",
      "year",
      "category",
      "registrationNo",
      "description",
      "dailyPrice",
      "location",
      "transmission",
      "fuelType",
      "seats",
    ];
    const missing = required.filter(
      (k) => req.body?.[k] === undefined || req.body?.[k] === ""
    );
    if (missing.length > 0) {
      return next(
        new AppError(`Missing required fields: ${missing.join(", ")}`, 400)
      );
    }

    const vehicle = await createVehicle(ownerId, req.body);
    return res.status(201).json({
      success: true,
      message: "Vehicle submitted for review",
      vehicle,
    });
  } catch (err) {
    handlePrismaError(err, next);
  }
}

export async function updateVehicleController(req, res, next) {
  try {
    const vehicle = await updateOwnerVehicle(req.params.id, req.user, req.body || {});
    return res.status(200).json({
      success: true,
      message: "Vehicle updated",
      vehicle,
    });
  } catch (err) {
    handlePrismaError(err, next);
  }
}

export async function deleteVehicleController(req, res, next) {
  try {
    await deleteVehicle(req.params.id, req.user);
    return res.status(200).json({
      success: true,
      message: "Vehicle deleted",
    });
  } catch (err) {
    handlePrismaError(err, next);
  }
}

export async function listAdminVehiclesController(req, res, next) {
  try {
    const vehicles = await listAdminVehicles({
      approvalStatus: req.query.approvalStatus ?? req.query.status,
      search: req.query.search,
    });
    return res.status(200).json({ success: true, vehicles });
  } catch (err) {
    next(err);
  }
}

export async function changeVehicleApprovalController(req, res, next) {
  try {
    const status = req.body?.approvalStatus ?? req.body?.status;
    const vehicle = await updateVehicleApprovalStatus(req.params.id, status);
    return res.status(200).json({
      success: true,
      message: `Vehicle ${vehicle.approvalStatus.toLowerCase()}`,
      vehicle,
    });
  } catch (err) {
    handlePrismaError(err, next);
  }
}