import { Router } from "express";
import {
  listUsersController,
  changeUserRoleController,
  changeUserStatusController,
  deleteUserController,
} from "./admin.controller.js";
import {
  listAdminVehiclesController,
  changeVehicleApprovalController,
  deleteVehicleController as deleteAdminVehicleController,
} from "../vehicles/vehicle.controller.js";
import { verifyJWT } from "../../middlewares/auth.js";
import { authorizeRoles } from "../../middlewares/roleGuard.js";

const router = Router();

router.use(verifyJWT, authorizeRoles("ADMIN"));

router.get("/users", listUsersController);
router.patch("/users/:id/role", changeUserRoleController);
router.patch("/users/:id/status", changeUserStatusController);
router.delete("/users/:id", deleteUserController);

router.get("/vehicles", listAdminVehiclesController);
router.patch("/vehicles/:id/status", changeVehicleApprovalController);
router.delete("/vehicles/:id", deleteAdminVehicleController);

export default router;