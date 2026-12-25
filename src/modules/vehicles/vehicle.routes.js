import { Router } from "express";
import { verifyJWT } from "../../middlewares/auth.js";
import { authorizeRoles } from "../../middlewares/roleGuard.js";
import {
  listPublicVehiclesController,
  getVehicleByIdController,
  listMyVehiclesController,
  createVehicleController,
  updateVehicleController,
  deleteVehicleController,
} from "./vehicle.controller.js";

const router = Router();

// Public routes
router.get("/", listPublicVehiclesController);

// Owner / Admin routes (keep /mine before /:id)
router.get(
  "/mine",
  verifyJWT,
  authorizeRoles("OWNER", "ADMIN"),
  listMyVehiclesController
);
router.post(
  "/",
  verifyJWT,
  authorizeRoles("OWNER", "ADMIN"),
  createVehicleController
);
router.patch(
  "/:id",
  verifyJWT,
  authorizeRoles("OWNER", "ADMIN"),
  updateVehicleController
);
router.delete(
  "/:id",
  verifyJWT,
  authorizeRoles("OWNER", "ADMIN"),
  deleteVehicleController
);

// Public single vehicle
router.get("/:id", getVehicleByIdController);

export default router;