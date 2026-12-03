
const router = require("express").Router();

const {
    verifyToken,
    verifyAdmin,
} = require("../middleware/authMiddleware");

const admin = require("../controllers/adminController");

// Admin protection
router.use(verifyToken, verifyAdmin);

// Dashboard Stats
router.get("/stats", admin.getStats);

// Orders
router.get("/orders", admin.getAllOrders);
router.patch("/orders/:id/status", admin.updateOrderStatus);
router.patch("/orders/:id/payment", admin.updatePaymentStatus);

// Users
router.get("/users", admin.getUsers);
router.patch("/users/:id", admin.updateUser);

module.exports = router;
