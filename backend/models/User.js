import mongoose from "mongoose";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    avatar: {
      imageUrl: { type: String },
      publicId: { type: String },
    },
    role: {
      type: String,
      enum: ["user", "seller", "admin", "superadmin"],
      default: "user",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isEmailVerified: {
      type: Boolean,
      default: false,
    },
    emailVerificationToken: { type: String },
    emailVerificationExpires: { type: Date },
    // SHA-256 of the one-time code, never the code itself
    otp: { type: String },
    otpExpires: { type: Date },
    otpAttempts: { type: Number, default: 0 },
    // One of the shared sample accounts behind the "demo" buttons on the login
    // page (see backend/demo). Never set through sign-up or the admin panel.
    isDemo: { type: Boolean, default: false },
  },
  {
    timestamps: true,
  }
);

// Instance method to hash password before saving
// (Mongoose 9: hooks are plain or async functions, with no next().)
userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 10);
});

// Instance method to compare password
userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

// Instance method to generate JWT token
userSchema.methods.getSignedJwtToken = function () {
  return jwt.sign(
    {
      id: this._id,
      role: this.role,
      name: this.name,
      email: this.email,
      isActive: this.isActive,
      isEmailVerified: this.isEmailVerified,
      avatar: this.avatar,
      ...(this.isDemo ? { isDemo: true } : {}),
    },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
};

const User = mongoose.model("User", userSchema);

export default User;
