
const User = require("../models/User");
const { OAuth2Client } = require("google-auth-library");
const generateToken = require("../utils/generateToken");

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Common user response
const userResponse = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  avatar: user.avatar || "",
});

// POST /api/auth/register
exports.register = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "Name, email and password required",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const exists = await User.findOne({ email: normalizedEmail });

    if (exists) {
      return res.status(409).json({
        success: false,
        message: "Email already registered",
      });
    }

    const user = await User.create({
      name,
      email: normalizedEmail,
      password,
      authProvider: "local",
    });

    return res.status(201).json({
      success: true,
      token: generateToken(user),
      user: userResponse(user),
    });
  } catch (error) {
    console.error("REGISTER ERROR:", error);

    const status = error.name === "ValidationError" ? 400 : 500;

    return res.status(status).json({
      success: false,
      message: status === 400 ? error.message : "Registration failed",
    });
  }
};

// POST /api/auth/login
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password required",
      });
    }

    const user = await User.findOne({
      email: email.trim().toLowerCase(),
    }).select("+password");

    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    return res.json({
      success: true,
      token: generateToken(user),
      user: userResponse(user),
    });
  } catch (error) {
    console.error("LOGIN ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Login failed",
    });
  }
};

// POST /api/auth/google
exports.googleLogin = async (req, res) => {
  try {
    const { credential } = req.body;

    if (!credential) {
      return res.status(400).json({
        success: false,
        message: "Google credential required",
      });
    }

    // Verify Google ID token
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();

    if (!payload?.email || !payload.email_verified || !payload.sub) {
      return res.status(401).json({
        success: false,
        message: "Google email not verified",
      });
    }

    const { sub, email, name, picture } = payload;
    const normalizedEmail = email.trim().toLowerCase();

    // First check Google ID
    let user = await User.findOne({ googleId: sub });

    if (user) {
      // Update existing Google user's avatar
      if (picture && user.avatar !== picture) {
        user.avatar = picture;
        await user.save();
      }
    } else {
      // If Google ID not found, check email
      user = await User.findOne({ email: normalizedEmail });

      if (!user) {
        // Create new Google user
        user = await User.create({
          name: name || normalizedEmail.split("@")[0],
          email: normalizedEmail,
          googleId: sub,
          avatar: picture || "",
          authProvider: "google",
        });
      } else {
        // Existing account: check Google ID conflict
        if (user.googleId && user.googleId !== sub) {
          return res.status(409).json({
            success: false,
            message: "This email is linked to another Google account",
          });
        }

        // Link Google account
        user.googleId = sub;

        if (picture) {
          user.avatar = picture;
        }

        await user.save();
      }
    }

    return res.json({
      success: true,
      token: generateToken(user),
      user: userResponse(user),
    });
  } catch (error) {
    console.error("GOOGLE LOGIN ERROR:", error);

    return res.status(401).json({
      success: false,
      message: "Google login failed",
    });
  }
};

// GET /api/auth/me
exports.getMe = async (req, res) => {
  try {
    return res.json({
      success: true,
      user: userResponse(req.user),
    });
  } catch (error) {
    console.error("GET ME ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to get user profile",
    });
  }
};
