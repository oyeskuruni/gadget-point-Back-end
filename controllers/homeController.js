
const Product = require("../models/Product");

// GET /api/products/home
exports.getHomeData = async (req, res) => {
    try {
        // Latest 8 products
        const newArrivals = await Product.find({
            inStock: true,
        })
            .sort({ createdAt: -1 })
            .limit(8)
            .select("-description -images");

        // Cache for 30 seconds
        res.set("Cache-Control", "public, max-age=30");

        res.status(200).json({
            success: true,
            data: {
                newArrivals,
            },
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};
