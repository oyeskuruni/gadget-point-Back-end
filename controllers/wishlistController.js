// controllers/wishlistController.js
const mongoose = require("mongoose");
const User = require("../models/User");
const Product = require("../models/Product");

const MAX_WISHLIST = 100;

// protect middleware req.user e document ba { id } dite pare, duitai handle kora hocche
const getUserId = (req) => req.user?._id || req.user?.id;

const fail = (res, status, message) => res.status(status).json({ success: false, message });

// ---------------------------------------------------------------
// GET /api/wishlist  -> login kora user er wishlist product gulo
// ---------------------------------------------------------------
exports.getWishlist = async (req, res) => {
  try {
    const user = await User.findById(getUserId(req)).populate({
      path: "wishlist",
      select: "-description -images", // card e dorkar nai
    });
    if (!user) return fail(res, 404, "User not found");

    // populate e delete hoye jawa product null hoye ashte pare, filter kore newest first
    const items = user.wishlist.filter(Boolean).reverse();

    res.status(200).json({ success: true, data: items, total: items.length });
  } catch (error) {
    fail(res, 500, error.message);
  }
};

// ---------------------------------------------------------------
// POST /api/wishlist/:productId
// ---------------------------------------------------------------
exports.addToWishlist = async (req, res) => {
  try {
    const { productId } = req.params;
    if (!mongoose.isValidObjectId(productId)) return fail(res, 400, "Invalid product ID");

    const productExists = await Product.exists({ _id: productId });
    if (!productExists) return fail(res, 404, "Product not found");

    const user = await User.findById(getUserId(req)).select("wishlist");
    if (!user) return fail(res, 404, "User not found");

    const already = user.wishlist.some((id) => String(id) === productId);
    if (!already && user.wishlist.length >= MAX_WISHLIST) {
      return fail(res, 400, `Wishlist e maximum ${MAX_WISHLIST} ta product rakha jay`);
    }

    // $addToSet: duibar add korleo ekbar-i thake
    await User.updateOne({ _id: user._id }, { $addToSet: { wishlist: productId } });

    res.status(200).json({ success: true, message: "Added to wishlist" });
  } catch (error) {
    fail(res, 500, error.message);
  }
};

// ---------------------------------------------------------------
// DELETE /api/wishlist/:productId
// ---------------------------------------------------------------
exports.removeFromWishlist = async (req, res) => {
  try {
    const { productId } = req.params;
    if (!mongoose.isValidObjectId(productId)) return fail(res, 400, "Invalid product ID");

    await User.updateOne({ _id: getUserId(req) }, { $pull: { wishlist: productId } });

    res.status(200).json({ success: true, message: "Removed from wishlist" });
  } catch (error) {
    fail(res, 500, error.message);
  }
};