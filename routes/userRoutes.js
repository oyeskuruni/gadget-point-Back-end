// routes/userRoutes.js
const express = require("express");
const router = express.Router();

const {
  getProfile,
  updateProfile,
  changePassword,
  addAddress,
  updateAddress,
  deleteAddress,
} = require("../controllers/userController");
const { verifyToken } = require("../middleware/authMiddleware");
router.use(verifyToken); 

router.get("/me", getProfile);
router.put("/me", updateProfile);
router.put("/me/password", changePassword);

router.post("/me/addresses", addAddress);
router.put("/me/addresses/:addressId", updateAddress);
router.delete("/me/addresses/:addressId", deleteAddress);

module.exports = router;