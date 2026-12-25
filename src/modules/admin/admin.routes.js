import { Router } from "express";
import {
  listUsersController,
  changeUserRoleController,
  changeUserStatusController,
  deleteUserController,
  listVehiclesController,
  changeVehicleStatusController,
  deleteVehicleController,
} from "./admin.controller.js";
import { verifyJWT } from "../../middlewares/auth.js";
import { authorizeRoles } from "../../middlewares/roleGuard.js";

const router = Router();

router.use(verifyJWT, authorizeRoles("ADMIN"));

router.get("/users", listUsersController);
router.patch("/users/:id/role", changeUserRoleController);
router.patch("/users/:id/status", changeUserStatusController);
router.delete("/users/:id", deleteUserController);

router.get("/vehicles", listVehiclesController);
router.patch("/vehicles/:id/status", changeVehicleStatusController);
router.delete("/vehicles/:id", deleteVehicleController);

export default router;