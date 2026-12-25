import { Router } from "express";
import { verifyJWT } from "../../middlewares/auth.js";
import { getMe, login, register, updateMe, changePassword } from "./auth.controller.js";

const router = Router();

router.post("/register", register);
router.post("/login", login);
router.get("/me", verifyJWT, getMe);

router.get("/me", verifyJWT, getMe);
router.patch("/me", verifyJWT, updateMe);

router.get("/me", verifyJWT, getMe);
router.patch("/me", verifyJWT, updateMe);
router.patch("/change-password", verifyJWT, changePassword);

export default router;