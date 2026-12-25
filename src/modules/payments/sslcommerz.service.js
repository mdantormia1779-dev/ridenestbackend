import crypto from "crypto";

const SANDBOX_BASE_URL = "https://sandbox.sslcommerz.com";
const LIVE_BASE_URL = "https://securepay.sslcommerz.com";

const getBaseUrl = () =>
  String(process.env.SSLC_IS_LIVE).toLowerCase() === "true"
    ? LIVE_BASE_URL
    : SANDBOX_BASE_URL;

function getCredentials() {
  const storeId = (process.env.SSLC_STORE_ID || "").trim();
  const storePasswd = (process.env.SSLC_STORE_PASSWD || "").trim();

  if (!storeId || !storePasswd) {
    throw new Error(
      "SSLC_STORE_ID or SSLC_STORE_PASSWD missing in .env (sandbox credentials required)"
    );
  }

  return { storeId, storePasswd };
}

async function parseJsonSafe(response) {
  const raw = await response.text();
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(
      `Invalid JSON from SSLCommerz (${response.status}): ${raw.slice(0, 200)}`
    );
  }
}

export async function initSslCommerzSession(bookingPayload) {
  const isMock = String(process.env.SSLC_MOCK_MODE).toLowerCase() === "true";
  const serverUrl = (process.env.SERVER_URL || "http://localhost:5000").replace(/\/$/, "");
  const clientUrl = (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");
  const tranId = `RN-SBX-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  const totalAmount = Number(bookingPayload.totalAmount);
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    throw new Error("Invalid totalAmount for payment");
  }

  if (isMock) {
    return {
      tranId,
      gatewayPageURL: `${clientUrl}/payment/success?tranId=${encodeURIComponent(tranId)}&mock=1`,
      sessionKey: "mock_session",
    };
  }

  const { storeId, storePasswd } = getCredentials();
  const baseUrl = getBaseUrl();

  const params = new URLSearchParams({
    store_id: storeId,
    store_passwd: storePasswd,
    total_amount: totalAmount.toFixed(2),
    currency: (bookingPayload.currency || "BDT").trim() || "BDT",
    tran_id: tranId,

    success_url: `${serverUrl}/api/payments/sslcommerz/success`,
    fail_url: `${serverUrl}/api/payments/sslcommerz/fail`,
    cancel_url: `${serverUrl}/api/payments/sslcommerz/cancel`,
    ipn_url: `${serverUrl}/api/payments/sslcommerz/ipn`,

    shipping_method: "NO",
    product_name: String(bookingPayload.vehicleName || `Vehicle ${bookingPayload.vehicleId || ""}`),
    product_category: "Vehicle Rental",
    product_profile: "non-physical-goods",

    cus_name: String(bookingPayload.customerName || "RideNest Renter"),
    cus_email: String(bookingPayload.customerEmail || "renter@ridenest.app"),
    cus_add1: String(bookingPayload.location || "Dhaka"),
    cus_city: "Dhaka",
    cus_postcode: "1000",
    cus_country: "Bangladesh",
    cus_phone: String(bookingPayload.customerPhone || "01700000000"),

    value_a: String(bookingPayload.vehicleId || ""),
    value_b: String(bookingPayload.userId || ""),
    value_c: String(bookingPayload.days || 1),
    value_d: `${bookingPayload.pickupDate || ""} | ${bookingPayload.returnDate || ""}`,
  });

  const response = await fetch(`${baseUrl}/gwprocess/v4/api.php`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
    signal: AbortSignal.timeout(15000),
  });

  const data = await parseJsonSafe(response);

  if (!response.ok || data.status !== "SUCCESS" || !data.GatewayPageURL) {
    throw new Error(
      `${data.failedreason || "SSLCommerz sandbox init failed"} (store_id=${storeId}, url=${baseUrl})`
    );
  }

  return {
    tranId,
    gatewayPageURL: data.GatewayPageURL,
    sessionKey: data.sessionkey,
  };
}

export async function validateSslCommerzTransaction(valId) {
  if (!valId || !String(valId).trim()) {
    throw new Error("valId is required for SSLCommerz validation");
  }

  const { storeId, storePasswd } = getCredentials();
  const url = new URL(`${getBaseUrl()}/validator/api/validationserverAPI.php`);
  url.searchParams.set("val_id", String(valId).trim());
  url.searchParams.set("store_id", storeId);
  url.searchParams.set("store_passwd", storePasswd);
  url.searchParams.set("format", "json");

  const res = await fetch(url.toString(), {
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error("Failed to validate SSLCommerz sandbox transaction");
  }

  return parseJsonSafe(res);
}