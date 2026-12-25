import { Router } from "express";
import { verifyJWT } from "../../middlewares/auth.js";
import {
  initPayment,
  handleSuccess,
  handleFail,
  handleCancel,
  handleIpn,
  listPayments,
} from "./payments.controller.js";

const router = Router();

// Customer নিজের পেমেন্ট লিস্ট দেখবে (Admin সব দেখবে)
router.get("/", verifyJWT, listPayments);

// পেমেন্ট ইনিশিয়ালাইজ করার সময় লগইন থাকা লাগবে যাতে userId সেভ হয়
router.post("/sslcommerz/init", verifyJWT, initPayment);

// SSLCommerz callbacks (public থাকবে)
router.post("/sslcommerz/success", handleSuccess);
router.get("/sslcommerz/success", handleSuccess);

router.post("/sslcommerz/fail", handleFail);
router.get("/sslcommerz/fail", handleFail);

router.post("/sslcommerz/cancel", handleCancel);
router.get("/sslcommerz/cancel", handleCancel);

router.post("/sslcommerz/ipn", handleIpn);

export default router;