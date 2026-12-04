// routes/adminRoutes.js
const express = require("express");
const router = express.Router();

const {
  getStats,
  getOrders,
  updateOrderStatus,
  updatePaymentStatus,
} = require("../controllers/adminController");
const User = require("../models/User");
const auth = require("../middleware/authMiddleware"); // tomar asol middleware file

/* ---------- 1) Token verify middleware: tomar file theke ---------- */
// Tomar file e function er naam ja-i hok, ekhane khuje nibe. Na pele server start e-i bole dibe ki ki export ache.
const verifyToken =
  typeof auth === "function"
    ? auth
    : auth.verifyToken || auth.protect || auth.authenticate || auth.authMiddleware || auth.default;

if (typeof verifyToken !== "function") {
  throw new Error(
    `authMiddleware e token verify function pawa jayni. Ei file e ja export kora ache: [${Object.keys(auth).join(", ")}]. ` +
      "adminRoutes.js e oi function er naam diye verifyToken bodlao."
  );
}

/* ---------- 2) Admin check: DB theke role dekhe (token er role er upor vorsha na kore) ---------- */
const requireAdmin = async (req, res, next) => {
  try {
    const userId = req.user?._id || req.user?.id || req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, message: "Not authenticated" });

    const user = await User.findById(userId).select("role");
    if (user?.role !== "admin") {
      return res.status(403).json({ success: false, message: "Admin access required" });
    }
    next();
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Ei file er shob route e: login + admin role dutoi lagbe
router.use(verifyToken, requireAdmin);

router.get("/stats", getStats);
router.get("/orders", getOrders);
router.patch("/orders/:id/status", updateOrderStatus);
router.patch("/orders/:id/payment", updatePaymentStatus);

module.exports = router;