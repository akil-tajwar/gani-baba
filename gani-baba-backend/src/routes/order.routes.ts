import { Router } from "express";
import {
  completeOrderController,
  confirmOrderController,
  createOrderController,
  deleteOrderController,
  getAllOrdersController,
  getOrdersByUserIdController,
  requestOrderOtpController,
} from "../controllers/order.controller";
import {
  authenticateUser,
  optionalAuthenticateUser,
  orderLimiter,
  otpRequestLimiter,
} from "../middlewares/auth.middleware";

const router = Router();

router.post("/create", orderLimiter, optionalAuthenticateUser, createOrderController);
router.post(
  "/request-otp",
  otpRequestLimiter,
  optionalAuthenticateUser,
  requestOrderOtpController,
);
router.get("/getAll", authenticateUser, getAllOrdersController);
router.get(
  "/getByUserId",
  authenticateUser,
  getOrdersByUserIdController,
);
router.delete(
  "/delete-order/:orderMasterId",
  authenticateUser,
  deleteOrderController,
);
router.patch("/confirm-order/:id", authenticateUser, confirmOrderController);
router.patch("/complete-order/:id", authenticateUser, completeOrderController);

export default router;
