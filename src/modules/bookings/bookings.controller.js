import { prisma } from "../../config/db.js";

const BLOCKING_STATUSES = ["PENDING", "PAID", "APPROVED", "ACTIVE"];
const ALLOWED_STATUSES = [
  "PENDING",
  "PAID",
  "APPROVED",
  "ACTIVE",
  "COMPLETED",
  "CANCELLED",
  "REJECTED",
];

function calculateRentalDays(pickupDate, returnDate) {
  const start = new Date(pickupDate);
  const end = new Date(returnDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return null;
  }
  if (end <= start) return null;
  const diffMs = end.getTime() - start.getTime();
  return Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

function getUserId(req) {
  const u = req.user || req.auth || {};
  return u.id || u._id || u.userId || null;
}

function getUserRole(req) {
  const u = req.user || req.auth || {};
  return String(u.role || "CUSTOMER").toUpperCase();
}

// POST /api/bookings
export async function createBooking(req, res) {
  try {
    const customerId = getUserId(req);
    if (!customerId) {
      return res.status(401).json({ success: false, message: "Authentication required." });
    }

    const {
      vehicleId,
      pickupDate,
      returnDate,
      pickupLocation,
      fees = 0,
      deposit = 0,
    } = req.body;

    if (!vehicleId || !pickupDate || !returnDate || !pickupLocation) {
      return res.status(400).json({
        success: false,
        message: "vehicleId, pickupDate, returnDate, and pickupLocation are required.",
      });
    }

    const days = calculateRentalDays(pickupDate, returnDate);
    if (!days) {
      return res.status(400).json({
        success: false,
        message: "returnDate must be after pickupDate.",
      });
    }

    const start = new Date(pickupDate);
    const end = new Date(returnDate);

    const vehicle = await prisma.vehicle.findUnique({
      where: { id: String(vehicleId) },
    });

    if (!vehicle) {
      return res.status(404).json({ success: false, message: "Vehicle not found." });
    }

    const ownerId = vehicle.ownerId;
    if (!ownerId) {
      return res.status(400).json({ success: false, message: "Vehicle owner is missing." });
    }

    const overlapping = await prisma.booking.findFirst({
      where: {
        vehicleId: vehicle.id,
        status: { in: BLOCKING_STATUSES },
        AND: [{ pickupDate: { lt: end } }, { returnDate: { gt: start } }],
      },
      select: { id: true },
    });

    if (overlapping) {
      return res.status(409).json({
        success: false,
        message: "Vehicle is already booked for the selected dates.",
      });
    }

    const dailyPrice = Number(vehicle.dailyPrice ?? 0);
    const subtotal = Number((days * dailyPrice).toFixed(2));
    const safeFees = Math.max(0, Number(fees) || 0);
    const safeDeposit = Math.max(0, Number(deposit) || 0);
    const totalAmount = Number((subtotal + safeFees + safeDeposit).toFixed(2));

    const booking = await prisma.booking.create({
      data: {
        customerId: String(customerId),
        ownerId: String(ownerId),
        vehicleId: vehicle.id,
        pickupDate: start,
        returnDate: end,
        pickupLocation: String(pickupLocation).trim(),
        days,
        dailyPrice,
        subtotal,
        fees: safeFees,
        deposit: safeDeposit,
        totalAmount,
        status: "PENDING",
        paymentStatus: "UNPAID",
      },
      include: {
        vehicle: true,
      },
    });

    return res.status(201).json({ success: true, booking });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err instanceof Error ? err.message : "Failed to create booking.",
    });
  }
}

// GET /api/bookings
export async function listBookings(req, res) {
  try {
    const userId = getUserId(req);
    const role = getUserRole(req);

    if (!userId) {
      return res.status(401).json({ success: false, message: "Authentication required." });
    }

    const { status, scope } = req.query;
    const where = {};

    if (role === "ADMIN") {
      // সব বুকিং
    } else if (role === "OWNER" && scope === "owned") {
      where.ownerId = String(userId);
    } else if (role === "OWNER" && !scope) {
      where.OR = [{ ownerId: String(userId) }, { customerId: String(userId) }];
    } else {
      where.customerId = String(userId);
    }

    if (status && String(status).toUpperCase() !== "ALL") {
      const normalizedStatus = String(status).toUpperCase();
      if (!ALLOWED_STATUSES.includes(normalizedStatus)) {
        return res.status(400).json({ success: false, message: "Invalid booking status filter." });
      }
      where.status = normalizedStatus;
    }

    const bookings = await prisma.booking.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        vehicle: true,
        customer: { select: { id: true, name: true, email: true } },
        owner: { select: { id: true, name: true, email: true } },
      },
    });

    return res.status(200).json({ success: true, bookings });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err instanceof Error ? err.message : "Failed to load bookings.",
    });
  }
}

// GET /api/bookings/:id
export async function getBookingById(req, res) {
  try {
    const userId = getUserId(req);
    const role = getUserRole(req);

    const booking = await prisma.booking.findUnique({
      where: { id: req.params.id },
      include: {
        vehicle: true,
        customer: { select: { id: true, name: true, email: true } },
        owner: { select: { id: true, name: true, email: true } },
        payments: true,
      },
    });

    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found." });
    }

    const canAccess =
      role === "ADMIN" ||
      booking.customerId === String(userId) ||
      booking.ownerId === String(userId);

    if (!canAccess) {
      return res.status(403).json({ success: false, message: "Forbidden." });
    }

    return res.status(200).json({ success: true, booking });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err instanceof Error ? err.message : "Failed to fetch booking.",
    });
  }
}

// PATCH /api/bookings/:id/status
export async function updateBookingStatus(req, res) {
  try {
    const userId = getUserId(req);
    const role = getUserRole(req);
    const nextStatus = String(req.body?.status || "").toUpperCase();

    if (!ALLOWED_STATUSES.includes(nextStatus)) {
      return res.status(400).json({ success: false, message: "Invalid booking status." });
    }

    const booking = await prisma.booking.findUnique({ where: { id: req.params.id } });
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found." });
    }

    const isCustomer = booking.customerId === String(userId);
    const isOwner = booking.ownerId === String(userId);
    const isAdmin = role === "ADMIN";

    if (nextStatus === "CANCELLED") {
      if (!isCustomer && !isOwner && !isAdmin) {
        return res.status(403).json({ success: false, message: "Forbidden." });
      }
    } else if (!isOwner && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "Only vehicle owner or admin can update this booking status.",
      });
    }

    const updated = await prisma.booking.update({
      where: { id: booking.id },
      data: { status: nextStatus },
      include: { vehicle: true },
    });

    return res.status(200).json({ success: true, booking: updated });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err instanceof Error ? err.message : "Failed to update booking status.",
    });
  }
}

// DELETE /api/bookings/:id
export async function cancelBooking(req, res) {
  try {
    const userId = getUserId(req);
    const role = getUserRole(req);

    const booking = await prisma.booking.findUnique({ where: { id: req.params.id } });
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found." });
    }

    const canCancel =
      role === "ADMIN" ||
      booking.customerId === String(userId) ||
      booking.ownerId === String(userId);

    if (!canCancel) {
      return res.status(403).json({ success: false, message: "Forbidden." });
    }

    const updated = await prisma.booking.update({
      where: { id: booking.id },
      data: { status: "CANCELLED" },
    });

    return res.status(200).json({ success: true, booking: updated });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err instanceof Error ? err.message : "Failed to cancel booking.",
    });
  }
}