const express = require("express");
const router = express.Router();

const {
  getCart,
  addToCart,
  updateCartItem,
  removeCartItem,
  clearCart,
} = require("../controllers/cartController");
const { verifyToken } = require("../middleware/authMiddleware");

router.use(verifyToken); // shob cart route e login lagbe

router.route("/").get(getCart).post(addToCart).delete(clearCart);
router.route("/:productId").put(updateCartItem).delete(removeCartItem);

module.exports = router;