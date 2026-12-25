import { prisma } from "../../config/db.js";
import { AppError } from "../../middlewares/errorHandler.js";

const VALID_APPROVAL_STATUSES = ["PENDING", "APPROVED", "REJECTED"];

export async function listPublicVehicles({
  location,
  category,
  brand,
  minPrice,
  maxPrice,
  search,
} = {}) {
  const where = {
    approvalStatus: "APPROVED",
    isPublished: true,
  };

  if (location?.trim()) {
    where.location = { contains: location.trim(), mode: "insensitive" };
  }
  if (category?.trim()) {
    where.category = category.trim().toUpperCase();
  }
  if (brand?.trim()) {
    where.brand = { contains: brand.trim(), mode: "insensitive" };
  }
  if (minPrice !== undefined || maxPrice !== undefined) {
    where.dailyPrice = {};
    if (minPrice !== undefined && !Number.isNaN(Number(minPrice))) {
      where.dailyPrice.gte = Number(minPrice);
    }
    if (maxPrice !== undefined && !Number.isNaN(Number(maxPrice))) {
      where.dailyPrice.lte = Number(maxPrice);
    }
  }
  if (search?.trim()) {
    const q = search.trim();
    where.OR = [
      { title: { contains: q, mode: "insensitive" } },
      { brand: { contains: q, mode: "insensitive" } },
      { model: { contains: q, mode: "insensitive" } },
      { location: { contains: q, mode: "insensitive" } },
    ];
  }

  return prisma.vehicle.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      owner: {
        select: { id: true, name: true, email: true, phone: true },
      },
    },
  });
}

export async function getVehicleById(id) {
  const vehicle = await prisma.vehicle.findUnique({
    where: { id },
    include: {
      owner: {
        select: { id: true, name: true, email: true, phone: true },
      },
    },
  });

  if (!vehicle) {
    throw new AppError("Vehicle not found", 404);
  }
  return vehicle;
}

export async function listOwnerVehicles(ownerId) {
  return prisma.vehicle.findMany({
    where: { ownerId },
    orderBy: { createdAt: "desc" },
  });
}

export async function createVehicle(ownerId, payload) {
  const {
    title,
    brand,
    model,
    year,
    category,
    registrationNo,
    description,
    dailyPrice,
    securityDeposit = 0,
    location,
    transmission,
    fuelType,
    seats,
    features = [],
    images = [],
  } = payload;

  return prisma.vehicle.create({
    data: {
      ownerId,
      title: title.trim(),
      brand: brand.trim(),
      model: model.trim(),
      year: Number(year),
      category: String(category).toUpperCase(),
      registrationNo: registrationNo.trim().toUpperCase(),
      description: description.trim(),
      dailyPrice: Number(dailyPrice),
      securityDeposit: Number(securityDeposit) || 0,
      location: location.trim(),
      transmission: transmission.trim(),
      fuelType: fuelType.trim(),
      seats: Number(seats),
      features: Array.isArray(features) ? features : [],
      images: Array.isArray(images) ? images : [],
      approvalStatus: "PENDING",
      isPublished: false,
    },
  });
}

export async function updateOwnerVehicle(vehicleId, user, payload) {
  const existing = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
  if (!existing) {
    throw new AppError("Vehicle not found", 404);
  }

  const isAdmin = String(user?.role).toUpperCase() === "ADMIN";
  if (!isAdmin && existing.ownerId !== user?.id) {
    throw new AppError("You are not allowed to update this vehicle", 403);
  }

  const data = {};
  const allowedFields = [
    "title",
    "brand",
    "model",
    "description",
    "location",
    "transmission",
    "fuelType",
    "registrationNo",
  ];
  for (const key of allowedFields) {
    if (payload[key] !== undefined) {
      data[key] =
        key === "registrationNo"
          ? String(payload[key]).trim().toUpperCase()
          : String(payload[key]).trim();
    }
  }
  if (payload.year !== undefined) data.year = Number(payload.year);
  if (payload.category !== undefined) {
    data.category = String(payload.category).toUpperCase();
  }
  if (payload.dailyPrice !== undefined) {
    data.dailyPrice = Number(payload.dailyPrice);
  }
  if (payload.securityDeposit !== undefined) {
    data.securityDeposit = Number(payload.securityDeposit);
  }
  if (payload.seats !== undefined) data.seats = Number(payload.seats);
  if (Array.isArray(payload.features)) data.features = payload.features;
  if (Array.isArray(payload.images)) data.images = payload.images;

  if (payload.isPublished !== undefined) {
    const wantsPublish = Boolean(payload.isPublished);
    if (wantsPublish && existing.approvalStatus !== "APPROVED" && !isAdmin) {
      throw new AppError("Vehicle must be approved before publishing", 400);
    }
    data.isPublished = wantsPublish;
  }

  if (!isAdmin) {
    data.approvalStatus = "PENDING";
    data.isPublished = false;
  }

  return prisma.vehicle.update({
    where: { id: vehicleId },
    data,
  });
}

export async function deleteVehicle(vehicleId, user) {
  const existing = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
  if (!existing) {
    throw new AppError("Vehicle not found", 404);
  }

  const isAdmin = String(user?.role).toUpperCase() === "ADMIN";
  if (!isAdmin && existing.ownerId !== user?.id) {
    throw new AppError("You are not allowed to delete this vehicle", 403);
  }

  return prisma.vehicle.delete({ where: { id: vehicleId } });
}

export async function listAdminVehicles({ approvalStatus, search } = {}) {
  const where = {};

  if (approvalStatus && approvalStatus !== "ALL") {
    const normalized = String(approvalStatus).toUpperCase();
    if (VALID_APPROVAL_STATUSES.includes(normalized)) {
      where.approvalStatus = normalized;
    }
  }

  if (search?.trim()) {
    const q = search.trim();
    where.OR = [
      { title: { contains: q, mode: "insensitive" } },
      { brand: { contains: q, mode: "insensitive" } },
      { model: { contains: q, mode: "insensitive" } },
      { registrationNo: { contains: q, mode: "insensitive" } },
      { location: { contains: q, mode: "insensitive" } },
      { owner: { name: { contains: q, mode: "insensitive" } } },
    ];
  }

  return prisma.vehicle.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      owner: {
        select: { id: true, name: true, email: true, phone: true },
      },
    },
  });
}

export async function updateVehicleApprovalStatus(vehicleId, approvalStatus) {
  const normalized = String(approvalStatus || "").toUpperCase();
  if (!VALID_APPROVAL_STATUSES.includes(normalized)) {
    throw new AppError("Invalid approval status", 400);
  }

  return prisma.vehicle.update({
    where: { id: vehicleId },
    data: {
      approvalStatus: normalized,
      isPublished: normalized === "APPROVED",
    },
  });
}