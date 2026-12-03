// controllers/userController.js
const mongoose = require("mongoose");
const User = require("../models/User");

const MAX_ADDRESSES = 5;
const BD_PHONE = /^01[3-9]\d{8}$/;

const isStr = (v) => typeof v === "string";
const normalizePhone = (p) => p.trim().replace(/[\s-]/g, "").replace(/^(\+?88)/, ""); // +8801712345678 -> 01712345678

// protect middleware req.user e document ba { id } dite pare, duitai handle kora hocche
const getUserId = (req) => req.user?._id || req.user?.id;

const publicUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  avatar: user.avatar || "",
  phone: user.phone,
  addresses: user.addresses,
  createdAt: user.createdAt,
});

const fail = (res, status, message) => res.status(status).json({ success: false, message });

const handleError = (res, error) => {
  if (error.name === "ValidationError") {
    return fail(res, 400, Object.values(error.errors).map((e) => e.message).join(", "));
  }
  return fail(res, 500, error.message);
};

// ---------------------------------------------------------------
// GET /api/users/me
// ---------------------------------------------------------------
exports.getProfile = async (req, res) => {
  try {
    const user = await User.findById(getUserId(req));
    if (!user) return fail(res, 404, "User not found");
    res.status(200).json({ success: true, data: publicUser(user) });
  } catch (error) {
    handleError(res, error);
  }
};

// ---------------------------------------------------------------
// PUT /api/users/me   { name, phone }   (email/role ekhan theke bodlano jabe na)
// ---------------------------------------------------------------
exports.updateProfile = async (req, res) => {
  try {
    const { name, phone } = req.body;
    const user = await User.findById(getUserId(req));
    if (!user) return fail(res, 404, "User not found");

    if (name !== undefined) {
      if (!isStr(name) || !name.trim() || name.trim().length > 60) {
        return fail(res, 400, "Name must be 1-60 characters");
      }
      user.name = name.trim();
    }

    if (phone !== undefined) {
      if (!isStr(phone)) return fail(res, 400, "Invalid phone number");
      if (phone.trim() === "") {
        user.phone = "";
      } else {
        const normalized = normalizePhone(phone);
        if (!BD_PHONE.test(normalized)) {
          return fail(res, 400, "Enter a valid Bangladeshi mobile number (01XXXXXXXXX)");
        }
        user.phone = normalized;
      }
    }

    await user.save();
    res.status(200).json({ success: true, message: "Profile updated", data: publicUser(user) });
  } catch (error) {
    handleError(res, error);
  }
};

// ---------------------------------------------------------------
// PUT /api/users/me/password   { currentPassword, newPassword }
// ---------------------------------------------------------------
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!isStr(currentPassword) || !isStr(newPassword) || !currentPassword || !newPassword) {
      return fail(res, 400, "Current and new password are required");
    }
    if (newPassword.length < 8) return fail(res, 400, "New password must be at least 8 characters");
    if (newPassword === currentPassword) return fail(res, 400, "New password must be different");

    const user = await User.findById(getUserId(req)).select("+password");
    if (!user) return fail(res, 404, "User not found");

    // ⚠️ 401 na, 400 dilam: frontend interceptor 401 dekhle user ke logout kore dey
    if (!(await user.comparePassword(currentPassword))) {
      return fail(res, 400, "Current password is incorrect");
    }

    user.password = newPassword; // pre("save") hook hash korbe
    await user.save();

    res.status(200).json({ success: true, message: "Password updated" });
  } catch (error) {
    handleError(res, error);
  }
};

// ---------------------------------------------------------------
// Address helpers
// ---------------------------------------------------------------
const ADDRESS_FIELDS = ["label", "fullName", "phone", "division", "district", "area", "addressLine", "postalCode"];
const REQUIRED_ADDRESS_FIELDS = ["fullName", "phone", "division", "district", "addressLine"];

// body theke shudhu allowed field nao, string kore trim koro
function pickAddress(body) {
  const data = {};
  for (const field of ADDRESS_FIELDS) {
    if (body[field] !== undefined) {
      if (!isStr(body[field])) return { error: `Invalid ${field}` };
      data[field] = body[field].trim();
    }
  }
  if (data.phone !== undefined) {
    data.phone = normalizePhone(data.phone);
    if (!BD_PHONE.test(data.phone)) {
      return { error: "Enter a valid Bangladeshi mobile number (01XXXXXXXXX)" };
    }
  }
  return { data };
}

function makeOnlyDefault(user, addressId) {
  user.addresses.forEach((a) => {
    a.isDefault = String(a._id) === String(addressId);
  });
}

// ---------------------------------------------------------------
// POST /api/users/me/addresses
// ---------------------------------------------------------------
exports.addAddress = async (req, res) => {
  try {
    const user = await User.findById(getUserId(req));
    if (!user) return fail(res, 404, "User not found");

    if (user.addresses.length >= MAX_ADDRESSES) {
      return fail(res, 400, `You can save up to ${MAX_ADDRESSES} addresses`);
    }

    const { data, error } = pickAddress(req.body);
    if (error) return fail(res, 400, error);

    const missing = REQUIRED_ADDRESS_FIELDS.filter((f) => !data[f]);
    if (missing.length) return fail(res, 400, `Required: ${missing.join(", ")}`);

    user.addresses.push({ ...data, isDefault: false });
    const added = user.addresses[user.addresses.length - 1];

    // prothom address ba user chaile default
    if (req.body.isDefault === true || user.addresses.length === 1) {
      makeOnlyDefault(user, added._id);
    }

    await user.save();
    res.status(201).json({ success: true, message: "Address added", data: publicUser(user) });
  } catch (error) {
    handleError(res, error);
  }
};

// ---------------------------------------------------------------
// PUT /api/users/me/addresses/:addressId   (partial update, jemon shudhu { isDefault: true })
// ---------------------------------------------------------------
exports.updateAddress = async (req, res) => {
  try {
    const { addressId } = req.params;
    if (!mongoose.isValidObjectId(addressId)) return fail(res, 400, "Invalid address ID");

    const user = await User.findById(getUserId(req));
    if (!user) return fail(res, 404, "User not found");

    const address = user.addresses.id(addressId);
    if (!address) return fail(res, 404, "Address not found");

    const { data, error } = pickAddress(req.body);
    if (error) return fail(res, 400, error);

    for (const [key, value] of Object.entries(data)) {
      if (REQUIRED_ADDRESS_FIELDS.includes(key) && !value) {
        return fail(res, 400, `${key} cannot be empty`);
      }
      address[key] = value;
    }

    if (req.body.isDefault === true) makeOnlyDefault(user, addressId);

    await user.save();
    res.status(200).json({ success: true, message: "Address updated", data: publicUser(user) });
  } catch (error) {
    handleError(res, error);
  }
};

// ---------------------------------------------------------------
// DELETE /api/users/me/addresses/:addressId
// ---------------------------------------------------------------
exports.deleteAddress = async (req, res) => {
  try {
    const { addressId } = req.params;
    if (!mongoose.isValidObjectId(addressId)) return fail(res, 400, "Invalid address ID");

    const user = await User.findById(getUserId(req));
    if (!user) return fail(res, 404, "User not found");

    const address = user.addresses.id(addressId);
    if (!address) return fail(res, 404, "Address not found");

    const wasDefault = address.isDefault;
    user.addresses.pull(addressId);

    // default address delete hole baki gulor prothom ta default hobe
    if (wasDefault && user.addresses.length > 0) {
      user.addresses[0].isDefault = true;
    }

    await user.save();
    res.status(200).json({ success: true, message: "Address deleted", data: publicUser(user) });
  } catch (error) {
    handleError(res, error);
  }
};