// controllers/productController.js
const mongoose = require("mongoose");
const Product = require("../models/Product");

const CATEGORIES = ["phone", "tablet", "laptop", "headphones", "smartwatch"];

const SORT_MAP = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    "price-asc": { price: 1 },
    "price-desc": { price: -1 },
    "name-asc": { name: 1 },
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");;

// ---------------------------------------------------------------
// GET /api/products
// ?category=phone&brand=Apple,Samsung&minPrice=1000&maxPrice=90000
// &spec_ram=8GB,12GB&spec_network=5G&sort=price_asc&page=1&limit=12&search=iphone
// ---------------------------------------------------------------
exports.getProducts = async (req, res) => {
    try {
        const {
            category,
            brand,
            minPrice,
            maxPrice,
            inStock,
            search,
            sort,
            page = 1,
            limit = 12,
        } = req.query;

        const filter = {};

        // Category ("all" hole filter hobe na)
        if (category && category !== "all") {
    filter.category = String(category);
}

        // Brand (comma separated)
        if (brand) {
            filter.brand = { $in: String(brand).split(",").filter(Boolean) };
        }

        // Price range
        if (minPrice || maxPrice) {
            filter.price = {};
            if (minPrice) filter.price.$gte = Number(minPrice);
            if (maxPrice) filter.price.$lte = Number(maxPrice);
        }

       if (inStock === "true") {
    filter.stock = { $gt: 0 };
}

        // Category-wise spec filter: spec_ram=8GB,12GB -> specs.ram $in [...]
        for (const [key, value] of Object.entries(req.query)) {
            if (key.startsWith("spec_") && typeof value === "string") {
                const field = key.slice(5);
                // security: operator injection (jemon $where) block
                if (/^[a-zA-Z0-9]+$/.test(field)) {
                    filter[`specs.${field}`] = {
                        $in: value.split(",").filter(Boolean),
                    };
                }
            }
        }

        // Search
        if (search) {
            const regex = new RegExp(escapeRegex(String(search)), "i");
            filter.$or = [{ name: regex }, { brand: regex }, { model: regex }];
        }

        const currentPage = Math.max(1, Number(page) || 1);
        const perPage = Math.min(50, Math.max(1, Number(limit) || 12));

        const [total, products] = await Promise.all([
            Product.countDocuments(filter),
            Product.find(filter)
                .sort(SORT_MAP[sort] || SORT_MAP.newest)
                .skip((currentPage - 1) * perPage)
                .limit(perPage),
        ]);

        res.status(200).json({
            success: true,
            data: products,
            page: currentPage,
            pages: Math.ceil(total / perPage),
            total,
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// ---------------------------------------------------------------
// GET /api/products/brands?category=phone
// ---------------------------------------------------------------
exports.getBrands = async (req, res) => {
    try {
        const { category } = req.query;
        const filter = category && category !== "all" ? { category } : {};

        const brands = await Product.distinct("brand", filter);
        brands.sort((a, b) => a.localeCompare(b));

        res.status(200).json({ success: true, data: brands });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// ---------------------------------------------------------------
// GET /api/products/category-counts  -> { all: 20, phone: 8, ... }
// ---------------------------------------------------------------
exports.getCategoryCounts = async (req, res) => {
    try {
        const rows = await Product.aggregate([
            { $group: { _id: "$category", count: { $sum: 1 } } },
        ]);

        const counts = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
        let all = 0;
        for (const row of rows) {
            counts[row._id] = row.count;
            all += row.count;
        }
        counts.all = all;

        res.status(200).json({ success: true, data: counts });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// ---------------------------------------------------------------
// GET /api/products/:id
// ---------------------------------------------------------------
exports.getProductById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: "Invalid product ID" });
        }

        const product = await Product.findById(id);

        if (!product) {
            return res.status(404).json({ success: false, message: "Product not found" });
        }

        res.status(200).json({ success: true, data: product });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// ---------------------------------------------------------------
// POST /api/products   (ProductForm theke ashbe)
// ---------------------------------------------------------------
exports.createProduct = async (req, res) => {
    try {
        // shudhu allowed field nao (mass-assignment theke bachar jonno)
        const {
            name,
            model,
            brand,
            category,
            condition,
            price,
            discountPrice,
            stock,
            warrantyType,
            warrantyMonths,
            image,
            images,
            description,
            specs,
        } = req.body;

        const product = await Product.create({
            name,
            model,
            brand,
            category,
            condition,
            price,
            discountPrice,
            stock,
            inStock: Number(stock) > 0, // server e-o calculate kora hocche
            warrantyType,
            warrantyMonths,
            image,
            images,
            description,
            specs,
        });

        res.status(201).json({
            success: true,
            message: "Product created successfully",
            data: product,
        });
    } catch (error) {
        if (error.name === "ValidationError") {
            const message = Object.values(error.errors)
                .map((e) => e.message)
                .join(", ");
            return res.status(400).json({ success: false, message });
        }
        res.status(500).json({ success: false, message: error.message });
    }
};

// ---------------------------------------------------------------
// PUT /api/products/:id   (ProductForm edit mode theke ashbe)
// ---------------------------------------------------------------
const UPDATABLE_FIELDS = [
    "name",
    "model",
    "brand",
    "category",
    "condition",
    "price",
    "discountPrice",
    "stock",
    "warrantyType",
    "warrantyMonths",
    "image",
    "images",
    "description",
    "specs",
];

exports.updateProduct = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: "Invalid product ID" });
        }

        // findByIdAndUpdate na, findById + save():
        // karon discountPrice validator `this.price` use kore, ja update query te kaj kore na
        const product = await Product.findById(id);

        if (!product) {
            return res.status(404).json({ success: false, message: "Product not found" });
        }

        for (const field of UPDATABLE_FIELDS) {
            if (req.body[field] !== undefined) {
                product[field] = req.body[field]; // null dile (discountPrice) field ta clear hoy
            }
        }

        product.inStock = product.stock > 0;

        await product.save(); // validation ekhane cholbe

        res.status(200).json({
            success: true,
            message: "Product updated successfully",
            data: product,
        });
    } catch (error) {
        if (error.name === "ValidationError") {
            const message = Object.values(error.errors).map((e) => e.message).join(", ");
            return res.status(400).json({ success: false, message });
        }
        res.status(500).json({ success: false, message: error.message });
    }
};

// ---------------------------------------------------------------
// DELETE /api/products/:id
// ---------------------------------------------------------------

exports.deleteProduct = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID"
            });
        }

        const product = await Product.findByIdAndDelete(id);

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            });
        }

        // Remove deleted product from all users' wishlists
        await User.updateMany(
            {},
            { $pull: { wishlist: id } }
        );

        res.status(200).json({
            success: true,
            message: "Product deleted successfully and removed from all wishlists"
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};
