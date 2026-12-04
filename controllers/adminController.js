// controllers/adminController.js
const mongoose = require("mongoose");
const Order = require("../models/Order");
const Product = require("../models/Product");
const User = require("../models/User");

const TZ = "Asia/Dhaka";
const STATUSES = ["pending", "confirmed", "shipped", "delivered", "cancelled"];
const PAYMENT_STATUSES = ["pending", "paid", "failed"];
const METHODS = ["cod", "bkash", "nagad"];

// Kon status theke kon status e jawa jay (delivered / cancelled shesh obostha)
const NEXT = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["shipped", "cancelled"],
  shipped: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Dhaka timezone e last n diner date (YYYY-MM-DD), purono theke notun
function lastDays(n) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
  const days = [];
  for (let i = n - 1; i >= 0; i--) days.push(fmt.format(new Date(Date.now() - i * 86400000)));
  return days;
}

// ---------------------------------------------------------------
// GET /api/admin/stats   (dashboard)
// ---------------------------------------------------------------
exports.getStats = async (req, res) => {
  try {
    const days = lastDays(7);
    const since = new Date(`${days[0]}T00:00:00+06:00`);
    const todayStart = new Date(`${days[days.length - 1]}T00:00:00+06:00`);
    const active = { status: { $ne: "cancelled" } }; // cancelled order revenue te dhora hobe na

    const [
      statusAgg,
      paymentAgg,
      dailyAgg,
      topProducts,
      lowStock,
      recentOrders,
      totalProducts,
      totalCustomers,
      todayOrders,
      awaitingVerification,
    ] = await Promise.all([
      Order.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      Order.aggregate([
        { $match: active },
        { $group: { _id: "$payment.status", total: { $sum: "$total" } } },
      ]),
      Order.aggregate([
        { $match: { ...active, createdAt: { $gte: since } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: TZ } },
            orders: { $sum: 1 },
            revenue: { $sum: "$total" },
          },
        },
      ]),
      Order.aggregate([
        { $match: active },
        { $unwind: "$items" },
        {
          $group: {
            _id: "$items.product",
            name: { $first: "$items.name" },
            image: { $first: "$items.image" },
            sold: { $sum: "$items.qty" },
            revenue: { $sum: { $multiply: ["$items.price", "$items.qty"] } },
          },
        },
        { $sort: { sold: -1 } },
        { $limit: 5 },
      ]),
      Product.find({ stock: { $lte: 5 } }).sort({ stock: 1 }).limit(6).select("name image stock inStock category"),
      Order.find().sort({ createdAt: -1 }).limit(6),
      Product.countDocuments(),
      User.countDocuments({ role: "user" }),
      Order.countDocuments({ createdAt: { $gte: todayStart } }),
      Order.countDocuments({
        status: "pending",
        "payment.method": { $in: ["bkash", "nagad"] },
        "payment.status": "pending",
      }),
    ]);

    const statusCounts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    statusAgg.forEach((r) => (statusCounts[r._id] = r.count));
    const totalOrders = Object.values(statusCounts).reduce((a, b) => a + b, 0);

    const paid = paymentAgg.find((r) => r._id === "paid")?.total || 0;
    const unpaid = paymentAgg.find((r) => r._id === "pending")?.total || 0;

    const dailyMap = new Map(dailyAgg.map((r) => [r._id, r]));
    const daily = days.map((date) => ({
      date,
      orders: dailyMap.get(date)?.orders || 0,
      revenue: dailyMap.get(date)?.revenue || 0,
    }));

    res.status(200).json({
      success: true,
      data: {
        totals: {
          revenue: paid, // payment "paid" hoyeche emon (cancelled bade) order er total
          unpaid, // order hoyeche kintu taka ekhono aseni (COD / verify baki)
          orders: totalOrders,
          todayOrders,
          products: totalProducts,
          customers: totalCustomers,
          awaitingVerification,
        },
        statusCounts,
        daily,
        topProducts,
        lowStock,
        recentOrders,
      },
    });
  } catch (error) {
    fail(res, 500, error.message);
  }
};

// ---------------------------------------------------------------
// GET /api/admin/orders?status=&paymentStatus=&method=&search=&page=&limit=
// ---------------------------------------------------------------
exports.getOrders = async (req, res) => {
  try {
    const { status, paymentStatus, method, search, page = 1, limit = 15 } = req.query;

    const base = {};
    if (PAYMENT_STATUSES.includes(paymentStatus)) base["payment.status"] = paymentStatus;
    if (method === "mobile") base["payment.method"] = { $in: ["bkash", "nagad"] };
    else if (METHODS.includes(method)) base["payment.method"] = method;

    if (typeof search === "string" && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), "i");
      base.$or = [
        { orderNumber: rx },
        { "customer.name": rx },
        { "customer.phone": rx },
        { "payment.trxId": rx },
      ];
    }

    const filter = { ...base };
    if (STATUSES.includes(status)) filter.status = status;

    const currentPage = Math.max(1, Number(page) || 1);
    const perPage = Math.min(50, Math.max(1, Number(limit) || 15));

    const [total, orders, countAgg] = await Promise.all([
      Order.countDocuments(filter),
      Order.find(filter)
        .sort({ createdAt: -1 })
        .skip((currentPage - 1) * perPage)
        .limit(perPage),
      // Tab er count: status chara baki filter gulo diye
      Order.aggregate([{ $match: base }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    ]);

    const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    countAgg.forEach((r) => (counts[r._id] = r.count));
    counts.all = Object.values(counts).reduce((a, b) => a + b, 0);

    res.status(200).json({
      success: true,
      data: orders,
      counts,
      page: currentPage,
      pages: Math.ceil(total / perPage),
      total,
    });
  } catch (error) {
    fail(res, 500, error.message);
  }
};

// ---------------------------------------------------------------
// PATCH /api/admin/orders/:id/status   { status }
// ---------------------------------------------------------------
exports.updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!mongoose.isValidObjectId(id)) return fail(res, 400, "Invalid order ID");
    if (!STATUSES.includes(status)) return fail(res, 400, "Invalid status");

    const order = await Order.findById(id);
    if (!order) return fail(res, 404, "Order not found");

    if (!(NEXT[order.status] || []).includes(status)) {
      return fail(res, 400, `"${order.status}" theke "${status}" e jawa jay na`);
    }

    // bKash / Nagad: taka verify (paid) na kore confirm / ship / deliver kora jabe na
    const isMobilePay = order.payment.method !== "cod";
    if (status !== "cancelled" && isMobilePay && order.payment.status !== "paid") {
      return fail(res, 400, "Age payment verify kore 'paid' koro, tarpor order confirm korte parbe");
    }

    const update = { status };
    if (status === "delivered" && order.payment.method === "cod") {
      update["payment.status"] = "paid"; // COD: product dewar por taka pawa gelo
    }

    // Atomic: shudhu order ta ekhono ager status e thakle bodlabe (duijon ekshathe cancel korle stock duibar ferot jabe na)
    const updated = await Order.findOneAndUpdate(
      { _id: id, status: order.status },
      { $set: update },
      { new: true }
    );
    if (!updated) return fail(res, 409, "Order ta onno kew bodle diyeche, page refresh koro");

    // Cancel hole stock ferot
    if (status === "cancelled") {
      try {
        await Promise.all(
          updated.items.map((i) =>
            Product.updateOne({ _id: i.product }, { $inc: { stock: i.qty }, $set: { inStock: true } })
          )
        );
      } catch (stockError) {
        console.error("Stock restore failed for", updated.orderNumber, stockError);
      }
    }

    res.status(200).json({ success: true, message: "Status updated", data: updated });
  } catch (error) {
    fail(res, 500, error.message);
  }
};

// ---------------------------------------------------------------
// PATCH /api/admin/orders/:id/payment   { paymentStatus }
// ---------------------------------------------------------------
exports.updatePaymentStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { paymentStatus } = req.body;

    if (!mongoose.isValidObjectId(id)) return fail(res, 400, "Invalid order ID");
    if (!PAYMENT_STATUSES.includes(paymentStatus)) return fail(res, 400, "Invalid payment status");

    const order = await Order.findById(id);
    if (!order) return fail(res, 404, "Order not found");

    if (order.status === "cancelled") return fail(res, 400, "Cancelled order er payment bodlano jay na");

    // Paid hoye confirmed/shipped/delivered hoye gele ar "pending/failed" e ferano jabe na
    if (paymentStatus !== "paid" && ["shipped", "delivered"].includes(order.status) && order.payment.status === "paid") {
      return fail(res, 400, "Shipped/Delivered order er payment ar bodlano jabe na");
    }

    order.payment.status = paymentStatus;
    await order.save();

    res.status(200).json({ success: true, message: "Payment status updated", data: order });
  } catch (error) {
    fail(res, 500, error.message);
  }
};