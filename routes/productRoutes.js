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
const { verifyToken, verifyAdmin } = require("../middleware/authMiddleware");

// Public
router.get("/", getProducts);

// Fixed path gulo "/:id" er AGE thakte hobe, nahole "brands" ke id dhore nibe
router.get("/brands", getBrands);
router.get("/category-counts", getCategoryCounts);

router.get("/:id", getProductById);

// Admin only
router.post("/", verifyToken, verifyAdmin, createProduct);
router.put("/:id", verifyToken, verifyAdmin, updateProduct);
router.delete("/:id", verifyToken, verifyAdmin, deleteProduct);

module.exports = router;