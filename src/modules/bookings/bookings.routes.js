import { Router } from "express";
import { verifyJWT } from "../../middlewares/auth.js";
import {
  createBooking,
  listBookings,
  getBookingById,
  updateBookingStatus,
  cancelBooking,
} from "./bookings.controller.js";

const router = Router();

router.use(verifyJWT);

router.post("/", createBooking);
router.get("/", listBookings);
router.get("/:id", getBookingById);
router.patch("/:id/status", updateBookingStatus);
router.delete("/:id", cancelBooking);

export default router;