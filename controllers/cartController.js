const mongoose = require("mongoose");
const Cart = require("../models/Cart");
const Product = require("../models/Product");

const unitPriceOf = (p) =>
  p.discountPrice && p.discountPrice < p.price ? p.discountPrice : p.price;

// positive integer chhara onno kichu hole null
const toQty = (value, fallback = 1) => {
  const n = Number(value ?? fallback);
  return Number.isInteger(n) && n > 0 ? n : null;
};

// Cart ta frontend er jonno ready kore (price server theke hishab)
const buildCart = async (userId) => {
  const cart = await Cart.findOne({ user: userId }).populate(
    "items.product",
    "name brand category image images price discountPrice stock"
  );

  const items = (cart?.items ?? [])
    .filter((i) => i.product) // product delete hoye gele bad
    .map((i) => {
      const p = i.product;
      const unitPrice = unitPriceOf(p);
      const inStock = p.stock > 0;
      return {
        product: p,
        quantity: i.quantity,
        unitPrice,
        lineTotal: inStock ? unitPrice * i.quantity : 0,
        inStock,
        maxQty: p.stock,
      };
    });

  return {
    items,
    totalItems: items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal: items.reduce((sum, i) => sum + i.lineTotal, 0),
  };
};

// GET /api/cart
exports.getCart = async (req, res) => {
  try {
    res.json({ success: true, data: await buildCart(req.user._id) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/cart  { productId, quantity }
exports.addToCart = async (req, res) => {
  try {
    const productId = String(req.body.productId);
    const quantity = toQty(req.body.quantity);

    if (!mongoose.isValidObjectId(productId)) {
      return res.status(400).json({ success: false, message: "Invalid product id" });
    }
    if (!quantity) {
      return res.status(400).json({ success: false, message: "Invalid quantity" });
    }

    const product = await Product.findById(productId).select("stock");
    if (!product) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
    if (product.stock < 1) {
      return res.status(400).json({ success: false, message: "Product ta stock e nei" });
    }

    let cart = await Cart.findOne({ user: req.user._id });
    if (!cart) cart = new Cart({ user: req.user._id, items: [] });

    const existing = cart.items.find((i) => i.product.toString() === productId);
    if (existing) {
      existing.quantity = Math.min(existing.quantity + quantity, product.stock);
    } else {
      cart.items.push({ product: productId, quantity: Math.min(quantity, product.stock) });
    }

    await cart.save();
    res.json({ success: true, data: await buildCart(req.user._id) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// PUT /api/cart/:productId  { quantity }
exports.updateCartItem = async (req, res) => {
  try {
    const productId = String(req.params.productId);
    const quantity = toQty(req.body.quantity, 0);

    if (!mongoose.isValidObjectId(productId)) {
      return res.status(400).json({ success: false, message: "Invalid product id" });
    }
    if (!quantity) {
      return res.status(400).json({ success: false, message: "Quantity kompokkhe 1 hote hobe" });
    }

    const product = await Product.findById(productId).select("stock");
    if (!product) {
      return res.status(404).json({ success: false, message: "Product not found" });
    }
    if (product.stock < 1) {
      return res.status(400).json({ success: false, message: "Product ta stock e nei" });
    }

    const cart = await Cart.findOne({ user: req.user._id });
    const item = cart?.items.find((i) => i.product.toString() === productId);
    if (!item) {
      return res.status(404).json({ success: false, message: "Item cart e nei" });
    }

    item.quantity = Math.min(quantity, product.stock);
    await cart.save();

    res.json({ success: true, data: await buildCart(req.user._id) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// DELETE /api/cart/:productId
exports.removeCartItem = async (req, res) => {
  try {
    const productId = String(req.params.productId);
    if (!mongoose.isValidObjectId(productId)) {
      return res.status(400).json({ success: false, message: "Invalid product id" });
    }

    await Cart.updateOne({ user: req.user._id }, { $pull: { items: { product: productId } } });
    res.json({ success: true, data: await buildCart(req.user._id) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// DELETE /api/cart
exports.clearCart = async (req, res) => {
  try {
    await Cart.updateOne({ user: req.user._id }, { $set: { items: [] } });
    res.json({ success: true, data: await buildCart(req.user._id) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};