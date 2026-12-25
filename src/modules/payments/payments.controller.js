import {
  initSslCommerzSession,
  validateSslCommerzTransaction,
} from "./sslcommerz.service.js";

const transactions = new Map();

const getClientUrl = () =>
  (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");

const getGatewayLabel = () =>
  String(process.env.SSLC_IS_LIVE).toLowerCase() === "true"
    ? "SSLCommerz Live"
    : "SSLCommerz Sandbox";

export async function initPayment(req, res) {
  try {
    const user = req.user || {};
    const {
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

    if (!vehicleId || !totalAmount) {
      return res.status(400).json({
        message: "vehicleId and totalAmount are required.",
      });
    }

    const userId = user.id || user._id || req.body.userId || null;
    const customerName = user.name || req.body.customerName || "RideNest Renter";
    const customerEmail = String(user.email || req.body.customerEmail || "")
      .trim()
      .toLowerCase();
    const customerPhone = user.phone || req.body.customerPhone || "01700000000";

    const session = await initSslCommerzSession({
      vehicleId,
      vehicleName,
      pickupDate,
      pickupTime,
      returnDate,
      returnTime,
      location,
      days,
      totalAmount,
      currency: currency || "BDT",
      userId: userId ? String(userId) : "guest",
      customerName,
      customerEmail: customerEmail || "renter@ridenest.app",
      customerPhone,
    });

    transactions.set(session.tranId, {
      tranId: session.tranId,
      bookingId: session.tranId,
      vehicleId,
      vehicleName: vehicleName || `Vehicle ${vehicleId}`,
      userId: userId ? String(userId) : null,
      customerEmail,
      amount: Number(totalAmount),
      currency: currency || "BDT",
      taxAmount: Number(req.body.taxAmount || 0),
      method: getGatewayLabel(),
      status: "PENDING",
      createdAt: new Date().toISOString(),
    });

    return res.status(200).json({
      tranId: session.tranId,
      GatewayPageURL: session.gatewayPageURL,
    });
  } catch (err) {
    return res.status(500).json({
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
    if (valId) {
      const validation = await validateSslCommerzTransaction(valId);
      isValid = validation.status === "VALID" || validation.status === "VALIDATED";
    }

    const record = transactions.get(tranId);
    if (record) {
      record.status = isValid ? "PAID" : "UNVERIFIED";
      record.valId = valId;
      record.paidAt = new Date().toISOString();
      if (payload.card_type) {
        record.method = String(payload.card_type);
      }
      transactions.set(tranId, record);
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

  const record = transactions.get(tranId);
  if (record) {
    record.status = "FAILED";
    transactions.set(tranId, record);
  }

  return res.redirect(
    302,
    `${getClientUrl()}/payment/fail?tranId=${encodeURIComponent(tranId)}`
  );
}

export async function handleCancel(req, res) {
  const payload = { ...req.query, ...req.body };
  const tranId = String(payload.tran_id || "");

  const record = transactions.get(tranId);
  if (record) {
    record.status = "CANCELLED";
    transactions.set(tranId, record);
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
    if (valId) {
      const validation = await validateSslCommerzTransaction(valId);
      const record = transactions.get(tranId);
      if (
        record &&
        (validation.status === "VALID" || validation.status === "VALIDATED")
      ) {
        record.status = "PAID";
        record.valId = valId;
        record.paidAt = new Date().toISOString();
        transactions.set(tranId, record);
      }
    }
    return res.status(200).json({ received: true });
  } catch {
    return res.status(500).json({ received: false });
  }
}

export async function listPayments(req, res) {
  const user = req.user || {};
  const userId = user.id || user._id ? String(user.id || user._id) : null;
  const userEmail = String(user.email || "").trim().toLowerCase();
  const isAdmin = String(user.role || "").toLowerCase() === "admin";

  if (!userId && !userEmail && !isAdmin) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized: Please login to view your payments.",
    });
  }

  const payments = Array.from(transactions.values())
    .filter((item) => {
      if (isAdmin) return true;
      if (userId && item.userId) return String(item.userId) === userId;
      if (userEmail && item.customerEmail) {
        return item.customerEmail.toLowerCase() === userEmail;
      }
      return false;
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map((item) => ({
      id: item.tranId,
      bookingId: item.bookingId || item.tranId,
      vehicleName: item.vehicleName || `Vehicle ${item.vehicleId || ""}`,
      date: item.createdAt,
      method: item.method || getGatewayLabel(),
      amount: Number(item.amount || 0),
      currency: item.currency || "BDT",
      status:
        item.status === "PAID"
          ? "Paid"
          : item.status === "FAILED" || item.status === "CANCELLED"
          ? "Refunded"
          : "Pending",
      billingEmail: item.customerEmail || "N/A",
      taxAmount: Number(item.taxAmount || 0),
    }));

  return res.status(200).json({
    defaultMethod: getGatewayLabel(),
    payments,
  });
}