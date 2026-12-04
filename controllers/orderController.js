// controllers/orderController.js
const crypto = require("crypto");
const Order = require("../models/Order");
const Product = require("../models/Product");
const Cart = require("../models/Cart");
const User = require("../models/User");

const DELIVERY = { dhaka: 60, outside: 120 };
const MAX_LINE_QTY = 10;
const MAX_LINES = 30;
const phoneRe = /^01[3-9]\d{8}$/;

const isStr = (v) => typeof v === "string";
const normalizePhone = (p) => (isStr(p) ? p.trim().replace(/[\s-]/g, "").replace(/^(\+?88)/, "") : "");
const fail = (res, status, message) => res.status(status).json({ success: false, message });

// Business error (user ke dekhano jabe) ar asol server error alada rakhar jonno
class OrderError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const genOrderNumber = () =>
  `ORD-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

const unitPrice = (p) => (p.discountPrice && p.discountPrice < p.price ? p.discountPrice : p.price);

// ---------------------------------------------------------------
// POST /api/orders
// Client shudhu customer / shipping / payment pathay. Items server e user er cart theke ashe.
// ---------------------------------------------------------------
exports.createOrder = async (req, res) => {
  const reserved = []; // stock komano hoyeche emon item, fail korle ferot dite hobe
  let claimedCartId = null; // cart ta amra "dhorechi" (khali kore niyechi)
  let originalCartItems = null; // fail korle cart ferot dewar jonno
  let orderCreated = false;

  try {
    const { customer, shipping, payment } = req.body;
    const userId = req.user._id || req.user.id;

    /* ---------- 1. Validation (cart er age, tai vul form e cart chhuye dekha hoy na) ---------- */
    if (!isStr(customer?.name) || customer.name.trim().length < 3) {
      throw new OrderError("Customer name thik na");
    }

    const phone = normalizePhone(customer?.phone);
    if (!phoneRe.test(phone)) throw new OrderError("Customer phone thik na");

    if (customer.email && (!isStr(customer.email) || !/^\S+@\S+\.\S+$/.test(customer.email))) {
      throw new OrderError("Email thik na");
    }

    if (!DELIVERY[shipping?.area]) throw new OrderError("Delivery area thik na");

    if (!isStr(shipping?.address) || shipping.address.trim().length < 10) {
      throw new OrderError("Address thik na");
    }

    const method = payment?.method;
    if (!["cod", "bkash", "nagad"].includes(method)) throw new OrderError("Payment method thik na");

    let senderNumber;
    let trxId;
    if (method !== "cod") {
      senderNumber = normalizePhone(payment.senderNumber);
      trxId = isStr(payment.trxId) ? payment.trxId.trim().toUpperCase() : "";
      if (!phoneRe.test(senderNumber) || trxId.length < 6) throw new OrderError("Payment details thik na");
    }

    /* ---------- 2. Cart "claim": ek-i operation e cart nao ar khali koro ---------- */
    const cart = await Cart.findOneAndUpdate(
      { user: userId, "items.0": { $exists: true } }, 
      { $set: { items: [] } },
      { new: false } 
    );

    if (!cart) throw new OrderError("Your cart is empty");

    claimedCartId = cart._id;
    originalCartItems = cart.toObject().items; // fail korle eta-i ferot debo
    await cart.populate("items.product");

    if (cart.items.length > MAX_LINES) throw new OrderError("Cart e onek beshi products ache");

    /* ---------- 3. Duplicate product merge ---------- */
    const wanted = new Map();

    for (const item of cart.items) {
      const product = item.product;
      if (!product) throw new OrderError("Cart er ekta product ar available nei");

      const productId = String(product._id);
      const qty = Number(item.quantity);
      if (!Number.isInteger(qty) || qty < 1) throw new OrderError("Cart quantity thik na");

      wanted.set(productId, (wanted.get(productId) || 0) + qty);
    }

    /* ---------- 4. Product fresh data (price DB theke) ---------- */
    const products = await Product.find({ _id: { $in: [...wanted.keys()] } });
    const byId = new Map(products.map((p) => [String(p._id), p]));

    const orderItems = [];
    for (const [productId, qty] of wanted) {
      const p = byId.get(productId);
      if (!p) throw new OrderError("Product ar available nei");
      if (qty > MAX_LINE_QTY) throw new OrderError(`${p.name}: ekbare max ${MAX_LINE_QTY} ta nite paro`);
      if (!p.inStock || p.stock < qty) throw new OrderError(`${p.name} er stock kom ache`);

      orderItems.push({ product: p._id, name: p.name, image: p.image, price: unitPrice(p), qty });
    }

    /* ---------- 5. Price calculation ---------- */
    const subtotal = orderItems.reduce((sum, i) => sum + i.price * i.qty, 0);
    const deliveryCharge = DELIVERY[shipping.area];
    const total = subtotal + deliveryCharge;

    /* ---------- 6. Stock reserve (atomic) ---------- */
    for (const item of orderItems) {
      const result = await Product.updateOne(
        { _id: item.product, inStock: true, stock: { $gte: item.qty } },
        { $inc: { stock: -item.qty } }
      );
      if (result.modifiedCount !== 1) throw new OrderError(`${item.name} er stock sesh hoye geche`);
      reserved.push(item);
    }

    // Stock 0 hole inStock false
    await Product.updateMany(
      { _id: { $in: reserved.map((i) => i.product) }, stock: { $lte: 0 } },
      { $set: { inStock: false } }
    );

    /* ---------- 7. Order create ---------- */
    const order = await Order.create({
      orderNumber: genOrderNumber(),
      user: userId,
      items: orderItems,
      customer: { name: customer.name.trim(), phone, email: customer.email?.trim() || undefined },
      shipping: {
        area: shipping.area,
        address: shipping.address.trim(),
        note: isStr(shipping.note) ? shipping.note.trim() : undefined,
      },
      payment: { method, senderNumber, trxId, status: "pending" }, // admin TrxID verify kore "paid" korbe
      subtotal,
      deliveryCharge,
      total,
    });
    orderCreated = true; 
    try {
  await User.updateOne(
    { _id: userId },
    { $pull: { wishlist: { $in: orderItems.map((i) => i.product) } } }
  );
} catch (wishlistError) {
  console.error("Wishlist cleanup failed:", wishlistError);
}
  try {
      await User.updateOne(
        { _id: userId },
        { $pull: { wishlist: { $in: orderItems.map((i) => i.product) } } }
      );
    } catch (wishErr) {
      console.error("Wishlist cleanup failed:", wishErr); // order fail dekhano jabe na
    }
    /* ---------- 8. Response (cart age-i khali kora hoyeche) ---------- */
    return res.status(201).json({
      success: true,
      message: "Order placed successfully",
      data: {
        orderNumber: order.orderNumber,
        total: order.total,
        paymentMethod: order.payment.method,
      },
    });
  } catch (err) {
    // Order hoy ni: kata stock ar khali kora cart dutoi ferot dao
    if (!orderCreated) {
      await Promise.all([
        ...reserved.map((i) =>
          Product.updateOne({ _id: i.product }, { $inc: { stock: i.qty }, $set: { inStock: true } })
        ),
        claimedCartId && originalCartItems
          ? Cart.updateOne({ _id: claimedCartId }, { $set: { items: originalCartItems } })
          : null,
      ]).catch(console.error);
    }

    if (err instanceof OrderError) return fail(res, err.status, err.message);

    if (err.code === 11000 && err.keyPattern?.["payment.trxId"]) {
      return fail(res, 409, "Ei Transaction ID age use kora hoyeche");
    }

    console.error("Create order error:", err);
    return fail(res, 500, "Server error, abar chesta koro");
  }
};

// ---------------------------------------------------------------
// GET /api/orders   -> shudhu login kora user er nijer order (OrderHistory page)
// ---------------------------------------------------------------
exports.getMyOrders = async (req, res) => {
  try {
    const orders = await Order.find({ user: req.user._id || req.user.id })
      .sort({ createdAt: -1 })
      .limit(50);
    res.status(200).json({ success: true, data: orders });
  } catch (err) {
    fail(res, 500, err.message);
  }
};

// ---------------------------------------------------------------
// GET /api/orders/:orderNumber   (OrderSuccess / OrderTracking page)
// ---------------------------------------------------------------
exports.getOrderByNumber = async (req, res) => {
  try {
    const filter = { orderNumber: String(req.params.orderNumber) };
    if (req.user.role !== "admin") filter.user = req.user._id || req.user.id; // onno er order dekha jabe na

    const order = await Order.findOne(filter);

    // 403 na, 404: onno er order ache kina seta o jana jabe na
    if (!order) return fail(res, 404, "Order not found");

    res.status(200).json({ success: true, data: order });
  } catch (err) {
    fail(res, 500, err.message);
  }
};