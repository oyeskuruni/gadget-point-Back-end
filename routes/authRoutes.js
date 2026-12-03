const express = require("express");
const router = express.Router();

const { googleLogin, register, login, getMe } = require("../controllers/authController");
const { verifyToken } = require("../middleware/authMiddleware");

router.post("/google", googleLogin);
router.post("/register", register);
router.post("/login", login);
router.get("/me", verifyToken, getMe);

module.exports = router;