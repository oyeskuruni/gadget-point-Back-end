// routes/orderRoutes.js
const express = require("express");
const router = express.Router();

const { createOrder, getMyOrders, getOrderByNumber } = require("../controllers/orderController");
const { verifyToken } = require("../middleware/authMiddleware");

router.use(verifyToken); // order er shob route e login lagbe

router.post("/", createOrder);
router.get("/", getMyOrders);
router.get("/:orderNumber", getOrderByNumber);

module.exports = router;
