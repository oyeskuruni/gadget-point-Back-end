// models/Order.js  (CommonJS, tomar baki backend er moto)
const mongoose = require("mongoose");

const orderItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    name: { type: String, required: true },
    image: String,
    price: { type: Number, required: true }, // order er somoy er unit price (discount hole discountPrice)
    qty: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, unique: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    items: { type: [orderItemSchema], required: true },

    customer: {
      name: { type: String, required: true, trim: true },
      phone: { type: String, required: true },
      email: { type: String, trim: true, lowercase: true },
    },

    shipping: {
      area: { type: String, enum: ["dhaka", "outside"], required: true },
      address: { type: String, required: true, trim: true },
      note: { type: String, trim: true },
    },

    payment: {
      method: { type: String, enum: ["cod", "bkash", "nagad"], required: true },
      senderNumber: String,
      trxId: String,
      status: { type: String, enum: ["pending", "paid", "failed"], default: "pending" },
    },

    subtotal: { type: Number, required: true },
    deliveryCharge: { type: Number, required: true },
    total: { type: Number, required: true },

    status: {
      type: String,
      enum: ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled"],
      default: "pending",
      index: true,
    },
    statusHistory: [
      { status: String, at: { type: Date, default: Date.now }, _id: false },
    ],
  },
);

// Ekta TrxID duibar use kora jabe na (COD te trxId nei, tai sparse)
orderSchema.index({ "payment.trxId": 1 }, { unique: true, sparse: true });

module.exports = mongoose.model("Order", orderSchema);