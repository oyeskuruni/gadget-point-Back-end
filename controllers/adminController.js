const Order = require("../models/Order");
const Product = require("../models/Product");
const User = require("../models/User");

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const STATUSES = ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled"];
// kon status theke kon status e jawa jabe
const NEXT = {
    pending: ["confirmed", "cancelled"],
    confirmed: ["processing", "cancelled"],
    processing: ["shipped", "cancelled"],
    shipped: ["delivered", "cancelled"],
    delivered: [],
    cancelled: [],
};

/* ---------------- Dashboard stats ---------------- */
exports.getStats = async (req, res) => {
    try {
        const since = new Date(Date.now() - 7 * 86400000);

        const [byStatus, daily, totalUsers, totalProducts, lowStock, recentOrders] = await Promise.all([
            Order.aggregate([{ $group: { _id: "$status", count: { $sum: 1 }, amount: { $sum: "$total" } } }]),
            Order.aggregate([
                { $match: { createdAt: { $gte: since }, status: { $ne: "cancelled" } } },
                {
                    $group: {
                        _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "Asia/Dhaka" } },
                        orders: { $sum: 1 },
                        revenue: { $sum: "$total" },
                    },
                },
            ]),
            User.countDocuments({ role: "user" }),
            Product.countDocuments(),
            Product.countDocuments({ stock: { $lte: 5 } }),
            Order.find().sort({ createdAt: -1 }).limit(5).select("orderNumber customer.name total status createdAt"),
        ]);

        const statusCount = {};
        let revenue = 0; // delivered order er total
        let pendingAmount = 0; // ekhono delivery hoyni, cancel o hoyni
        let totalOrders = 0;
        for (const s of byStatus) {
            statusCount[s._id] = s.count;
            totalOrders += s.count;
            if (s._id === "delivered") revenue += s.amount;
            else if (s._id !== "cancelled") pendingAmount += s.amount;
        }

        // last 7 din, data na thakle 0
        const dayMap = new Map(daily.map((d) => [d._id, d]));
        const days = [];
        for (let i = 6; i >= 0; i--) {
            const key = new Date(Date.now() - i * 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
            const d = dayMap.get(key);
            days.push({ date: key, orders: d?.orders || 0, revenue: d?.revenue || 0 });
        }

        res.json({
            success: true,
            data: { revenue, pendingAmount, totalOrders, statusCount, totalUsers, totalProducts, lowStock, daily: days, recentOrders },
        });
    } catch (err) {
        console.error(err);
        fail(res, 500, "Stats load kora jayni");
    }
};

/* ---------------- Orders ---------------- */
exports.getAllOrders = async (req, res) => {
    try {
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.min(50, Number(req.query.limit) || 20);
        const { status, search } = req.query;

        const filter = {};
        if (STATUSES.includes(status)) filter.status = status;
        if (search?.trim()) {
            const re = new RegExp(escapeRegex(search.trim()), "i");
            filter.$or = [{ orderNumber: re }, { "customer.name": re }, { "customer.phone": re }];
        }

        const [orders, total] = await Promise.all([
            Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate("user", "name email"),
            Order.countDocuments(filter),
        ]);

        res.json({ success: true, data: orders, pagination: { page, pages: Math.ceil(total / limit) || 1, total } });
    } catch (err) {
        console.error(err);
        fail(res, 500, "Orders load kora jayni");
    }
};

exports.updateOrderStatus = async (req, res) => {
    try {
        const { status } = req.body;
        if (!STATUSES.includes(status)) return fail(res, 400, "Status thik na");

        // ei status e jawa jay emon current status gulo
        const allowedFrom = STATUSES.filter((s) => NEXT[s].includes(status));

        // atomic: ekoi order duibar cancel hole stock duibar ferot jabe na
        const order = await Order.findOneAndUpdate(
            { _id: req.params.id, status: { $in: allowedFrom } },
            { $set: { status }, $push: { statusHistory: { status } } },
            { new: true }
        );

        if (!order) {
            const exists = await Order.exists({ _id: req.params.id });
            return fail(res, exists ? 400 : 404, exists ? "Ei status e change kora jabe na" : "Order not found");
        }

        if (status === "cancelled") {
            await Promise.all(
                order.items.map((i) =>
                    Product.updateOne({ _id: i.product }, { $inc: { stock: i.qty }, $set: { inStock: true } })
                )
            );
        }

        // COD: delivery hole taka pawa gelo
        if (status === "delivered") {
            await Order.updateOne({ _id: order._id, "payment.method": "cod" }, { $set: { "payment.status": "paid" } });
        }

        res.json({ success: true, data: await Order.findById(order._id) });
    } catch (err) {
        console.error(err);
        fail(res, 500, "Status update hoyni");
    }
};

// bKash/Nagad TrxID verify kore admin "paid" korbe
exports.updatePaymentStatus = async (req, res) => {
    try {
        const { status } = req.body;
        if (!["pending", "paid", "failed"].includes(status)) return fail(res, 400, "Payment status thik na");

        const order = await Order.findByIdAndUpdate(req.params.id, { $set: { "payment.status": status } }, { new: true });
        if (!order) return fail(res, 404, "Order not found");

        res.json({ success: true, data: order });
    } catch (err) {
        fail(res, 500, "Payment status update hoyni");
    }
};

/* ---------------- Users ---------------- */
exports.getUsers = async (req, res) => {
    try {
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.min(50, Number(req.query.limit) || 20);
        const search = req.query.search?.trim();

        const filter = {};
        if (search) {
            const re = new RegExp(escapeRegex(search), "i");
            filter.$or = [{ name: re }, { email: re }, { phone: re }];
        }

        const [users, total] = await Promise.all([
            User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).select("-addresses").lean(),
            User.countDocuments(filter),
        ]);

        const stats = await Order.aggregate([
            { $match: { user: { $in: users.map((u) => u._id) }, status: { $ne: "cancelled" } } },
            { $group: { _id: "$user", orders: { $sum: 1 }, spent: { $sum: "$total" } } },
        ]);
        const statMap = new Map(stats.map((s) => [String(s._id), s]));

        const data = users.map((u) => ({
            ...u,
            orders: statMap.get(String(u._id))?.orders || 0,
            spent: statMap.get(String(u._id))?.spent || 0,
        }));

        res.json({ success: true, data, pagination: { page, pages: Math.ceil(total / limit) || 1, total } });
    } catch (err) {
        console.error(err);
        fail(res, 500, "Users load kora jayni");
    }
};

exports.updateUser = async (req, res) => {
    try {
        if (String(req.params.id) === String(req.user._id || req.user.id)) {
            return fail(res, 400, "Nijer account e change kora jabe na");
        }

        const { role, isBlocked } = req.body;
        const update = {};
        if (role !== undefined) {
            if (!["user", "admin"].includes(role)) return fail(res, 400, "Role thik na");
            update.role = role;
        }
        if (isBlocked !== undefined) update.isBlocked = Boolean(isBlocked);

        const user = await User.findByIdAndUpdate(req.params.id, { $set: update }, { new: true });
        if (!user) return fail(res, 404, "User not found");

        res.json({ success: true, data: user });
    } catch (err) {
        fail(res, 500, "User update hoyni");
    }
};