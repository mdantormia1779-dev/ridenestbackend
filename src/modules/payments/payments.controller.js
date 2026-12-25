import { prisma } from "../../config/db.js";
import {
  initSslCommerzSession,
  validateSslCommerzTransaction,
} from "./sslcommerz.service.js";

const getClientUrl = () =>
  (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");

const getGatewayLabel = () =>
  String(process.env.SSLC_IS_LIVE).toLowerCase() === "true"
    ? "SSLCommerz Live"
    : "SSLCommerz Sandbox";

function getUserId(req) {
  const user = req.user || req.auth || {};
  return user.id || user._id || user.userId
    ? String(user.id || user._id || user.userId)
    : null;
}

function getUserRole(req) {
  const user = req.user || req.auth || {};
  return String(user.role || "CUSTOMER").toUpperCase();
}

export async function initPayment(req, res) {
  try {
    const user = req.user || req.auth || {};
    const userId = getUserId(req);
    const {
      bookingId,
      vehicleId,
      vehicleName,
      pickupDate,
      pickupTime,
      returnDate,
      returnTime,
      location,
      days,
      totalAmount,
      currency,
    } = req.body;

    if (!bookingId) {
      return res.status(400).json({
        success: false,
        message: "bookingId is required to initialize payment.",
      });
    }

    const booking = await prisma.booking.findUnique({
      where: { id: String(bookingId) },
      include: {
        vehicle: true,
        customer: { select: { id: true, name: true, email: true, phone: true } },
      },
    });

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: "Booking not found.",
      });
    }

    if (userId && getUserRole(req) !== "ADMIN" && booking.customerId !== userId) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You cannot pay for another user's booking.",
      });
    }

    if (booking.paymentStatus === "PAID") {
      return res.status(409).json({
        success: false,
        message: "This booking has already been paid.",
      });
    }

    // Always trust server-side booking amount
    const payableAmount = Number(booking.totalAmount || totalAmount || 0);
    if (!payableAmount || payableAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid booking amount.",
      });
    }

    const customerName =
      booking.customer?.name || user.name || req.body.customerName || "RideNest Renter";
    const customerEmail = String(
      booking.customer?.email ||
        user.email ||
        req.body.customerEmail ||
        "renter@ridenest.app"
    )
      .trim()
      .toLowerCase();
    const customerPhone =
      booking.customer?.phone || user.phone || req.body.customerPhone || "01700000000";

    const session = await initSslCommerzSession({
      bookingId: booking.id,
      vehicleId: booking.vehicleId || vehicleId,
      vehicleName:
        booking.vehicle?.title ||
        vehicleName ||
        `Vehicle ${booking.vehicleId}`,
      pickupDate: pickupDate || booking.pickupDate.toISOString(),
      pickupTime,
      returnDate: returnDate || booking.returnDate.toISOString(),
      returnTime,
      location: location || booking.pickupLocation,
      days: days || booking.days,
      totalAmount: payableAmount,
      currency: currency || "BDT",
      userId: booking.customerId,
      customerName,
      customerEmail,
      customerPhone,
    });

    await prisma.$transaction([
      prisma.booking.update({
        where: { id: booking.id },
        data: { transactionId: session.tranId },
      }),
      prisma.payment.create({
        data: {
          bookingId: booking.id,
          userId: booking.customerId,
          gateway: "sslcommerz",
          tranId: session.tranId,
          amount: payableAmount,
          currency: currency || "BDT",
          status: "INITIATED",
        },
      }),
    ]);

    return res.status(200).json({
      success: true,
      bookingId: booking.id,
      tranId: session.tranId,
      GatewayPageURL: session.gatewayPageURL,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err instanceof Error ? err.message : "Payment init failed.",
    });
  }
}

export async function handleSuccess(req, res) {
  const payload = { ...req.query, ...req.body };
  const tranId = String(payload.tran_id || "");
  const valId = String(payload.val_id || "");

  try {
    let isValid = false;
    let validation = null;

    if (valId) {
      validation = await validateSslCommerzTransaction(valId);
      isValid =
        validation?.status === "VALID" || validation?.status === "VALIDATED";
    }

    const payment = await prisma.payment.findUnique({
      where: { tranId },
    });

    if (payment) {
      const gatewayLabel = payload.card_type
        ? `sslcommerz (${String(payload.card_type)})`
        : payment.gateway || "sslcommerz";

      await prisma.$transaction([
        prisma.payment.update({
          where: { tranId },
          data: {
            status: isValid ? "VALID" : "INITIATED",
            gateway: gatewayLabel,
            valId: valId || undefined,
            rawPayload: validation ?? payload,
          },
        }),
        ...(isValid
          ? [
              prisma.booking.update({
                where: { id: payment.bookingId },
                data: {
                  paymentStatus: "PAID",
                  status: "PAID",
                  transactionId: tranId,
                },
              }),
            ]
          : []),
      ]);
    }

    const redirectUrl = new URL(`${getClientUrl()}/payment/success`);
    if (tranId) redirectUrl.searchParams.set("tranId", tranId);
    if (!isValid) redirectUrl.searchParams.set("status", "pending_verification");

    return res.redirect(302, redirectUrl.toString());
  } catch {
    return res.redirect(
      302,
      `${getClientUrl()}/payment/fail?tranId=${encodeURIComponent(tranId)}`
    );
  }
}

export async function handleFail(req, res) {
  const payload = { ...req.query, ...req.body };
  const tranId = String(payload.tran_id || "");

  try {
    if (tranId) {
      await prisma.payment.updateMany({
        where: { tranId },
        data: {
          status: "FAILED",
          rawPayload: payload,
        },
      });
    }
  } catch {
    // Ignore DB update failure on redirect
  }

  return res.redirect(
    302,
    `${getClientUrl()}/payment/fail?tranId=${encodeURIComponent(tranId)}`
  );
}

export async function handleCancel(req, res) {
  const payload = { ...req.query, ...req.body };
  const tranId = String(payload.tran_id || "");

  try {
    if (tranId) {
      await prisma.payment.updateMany({
        where: { tranId },
        data: {
          status: "CANCELLED",
          rawPayload: payload,
        },
      });
    }
  } catch {
    // Ignore DB update failure on redirect
  }

  return res.redirect(
    302,
    `${getClientUrl()}/payment/cancel?tranId=${encodeURIComponent(tranId)}`
  );
}

export async function handleIpn(req, res) {
  const payload = { ...req.query, ...req.body };
  const tranId = String(payload.tran_id || "");
  const valId = String(payload.val_id || "");

  try {
    if (valId && tranId) {
      const validation = await validateSslCommerzTransaction(valId);
      const isValid =
        validation?.status === "VALID" || validation?.status === "VALIDATED";

      if (isValid) {
        const payment = await prisma.payment.findUnique({
          where: { tranId },
        });

        if (payment) {
          const gatewayLabel = payload.card_type
            ? `sslcommerz (${String(payload.card_type)})`
            : payment.gateway || "sslcommerz";

          await prisma.$transaction([
            prisma.payment.update({
              where: { tranId },
              data: {
                status: "VALID",
                valId,
                gateway: gatewayLabel,
                rawPayload: validation ?? payload,
              },
            }),
            prisma.booking.update({
              where: { id: payment.bookingId },
              data: {
                paymentStatus: "PAID",
                status: "PAID",
                transactionId: tranId,
              },
            }),
          ]);
        }
      }
    }
    return res.status(200).json({ received: true });
  } catch {
    return res.status(500).json({ received: false });
  }
}

export async function listPayments(req, res) {
  try {
    const userId = getUserId(req);
    const role = getUserRole(req);
    const isAdmin = role === "ADMIN";

    if (!userId && !isAdmin) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: Please login to view your payments.",
      });
    }

    const where = isAdmin ? {} : { userId };

    const records = await prisma.payment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        booking: {
          include: {
            vehicle: true,
            customer: { select: { email: true } },
          },
        },
      },
    });

    const payments = records.map((item) => ({
      id: item.tranId,
      bookingId: item.bookingId,
      vehicleName: item.booking?.vehicle?.title || "Vehicle Rental",
      date: item.createdAt,
      method: item.gateway || getGatewayLabel(),
      amount: Number(item.amount || 0),
      currency: item.currency || "BDT",
      status:
        item.status === "VALID"
          ? "Paid"
          : item.status === "FAILED" || item.status === "CANCELLED"
          ? "Refunded"
          : "Pending",
      billingEmail: item.booking?.customer?.email || "N/A",
      taxAmount: Number(item.booking?.fees || 0),
    }));

    return res.status(200).json({
      success: true,
      defaultMethod: getGatewayLabel(),
      payments,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err instanceof Error ? err.message : "Failed to load payments.",
    });
  }
}