
const mongoose = require("mongoose");

const productSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
        },

        model: {
            type: String,
            trim: true,
        },

        brand: {
            type: String,
            required: true,
            trim: true,
        },

        category: {
            type: String,
            required: true,
            enum: ["phone", "tablet", "laptop", "headphones", "smartwatch"],
            index: true,
        },

        condition: {
            type: String,
            enum: ["New", "Used", "Refurbished"],
            default: "New",
        },

        price: {
            type: Number,
            required: true,
            min: 0,
        },

        discountPrice: {
  type: Number,
  min: 0,
  validate: {
    validator: function (v) {
      if (v === undefined || v === null) return true;

      // update query te price body theke nite hobe, create e document theke
      const price =
        typeof this.getUpdate === "function"
          ? this.getUpdate().price ?? this.getUpdate().$set?.price
          : this.price;

      // update e price na pathale ekhane check korbo na
      return price === undefined || v < price;
    },
    message: "Discount price must be less than price.",
  },
},

        stock: {
            type: Number,
            required: true,
            min: 0,
            default: 0,
        },

        warrantyType: {
            type: String,
            enum: ["Official", "International", "Shop warranty", "No warranty"],
            default: "Official",
        },

        warrantyMonths: {
            type: Number,
            min: 0,
        },

        image: {
            type: String,
            required: true,
        },

        images: {
            type: [String],
            default: [],
        },

        description: {
            type: String,
            trim: true,
        },

        specs: {
            type: mongoose.Schema.Types.Mixed,
            default: {},
        },
    },
    {
        timestamps: true,
        minimize: false,

        toJSON: {
            virtuals: true,
        },

        toObject: {
            virtuals: true,
        },
    }
);

// Automatically calculate inStock from stock
productSchema.virtual("inStock").get(function () {
    return this.stock > 0;
});

module.exports = mongoose.model("Product", productSchema);
