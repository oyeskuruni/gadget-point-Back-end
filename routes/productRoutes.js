
const express = require("express");
const router = express.Router();

const {
    getProducts,
    getBrands,
    getCategoryCounts,
    getProductById,
    createProduct,
    updateProduct,
    deleteProduct,
} = require("../controllers/productController");

// Home Controller
const { getHomeData } = require("../controllers/homeController");

const { verifyToken, verifyAdmin } = require("../middleware/authMiddleware");

// Public Routes
router.get("/", getProducts);
router.get("/home", getHomeData);
router.get("/brands", getBrands);
router.get("/category-counts", getCategoryCounts);

// Dynamic Route (সব fixed route-এর পরে)
router.get("/:id", getProductById);

// Admin Routes
router.post("/", verifyToken, verifyAdmin, createProduct);
router.put("/:id", verifyToken, verifyAdmin, updateProduct);
router.delete("/:id", verifyToken, verifyAdmin, deleteProduct);

module.exports = router;
