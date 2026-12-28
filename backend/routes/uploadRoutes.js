import express from "express";
import { rateLimit } from "express-rate-limit";
import upload from "../middleware/upload.js";
import { protect, isAdmin } from "../middleware/authMiddleware.js";
import cloudinary from "../config/cloudinary.js";
import DemoUpload from "../models/DemoUpload.js";
import { refuseDemo } from "../demo/guard.js";

const router = express.Router();

// Who may upload into which Cloudinary folder. A folder that is not listed
// here is never used, whatever the request asks for.
const FOLDER_ROLES = {
  User: ["user", "seller", "admin"], // profile pictures
  products: ["seller", "admin"],
  categories: ["admin"],
  others: ["user", "seller", "admin"],
};

// Uploads cost Cloudinary credits, so each account gets a budget.
const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `upload:${req.user._id}`,
  skip: () => process.env.NODE_ENV === "test",
  message: { success: false, message: "Too many uploads. Try again in a few minutes." },
});

// Reads the folder from the query or the x-upload-folder header, then checks
// that this account's role is allowed to upload there.
const getUploadFolder = (req, res, next) => {
  const requested = req.query.folder || req.headers["x-upload-folder"];
  const folder =
    typeof requested === "string" && Object.hasOwn(FOLDER_ROLES, requested)
      ? requested
      : "others";

  if (!FOLDER_ROLES[folder].includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: "Your account cannot upload this kind of image",
    });
  }

  // The shared demo seller may add pictures to its own draft products.
  // Every other upload from a demo account is switched off.
  if (req.user.isDemo && !(req.user.role === "seller" && folder === "products")) {
    return refuseDemo(res);
  }

  req.uploadFolder = folder;
  next();
};

// Files uploaded from a demo session are listed, so that they can be removed
// from Cloudinary when the next demo session starts.
const rememberDemoUploads = async (req, publicIds) => {
  if (!req.user.isDemo) return;
  try {
    await DemoUpload.insertMany(
      publicIds.map((publicId) => ({ publicId })),
      { ordered: false }
    );
  } catch (error) {
    console.error("Could not record a demo upload:", error.message);
  }
};

// POST /api/upload/single
router.post("/single", protect, uploadLimiter, getUploadFolder, (req, res, next) => {
  upload.single("image")(req, res, async (err) => {
    if (err) {
      console.error("Upload error:", err);
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({
          success: false,
          message: "File too large (max 5MB)",
        });
      }
      return res.status(400).json({
        success: false,
        message: err.message || "Upload failed",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "No file uploaded",
      });
    }

    await rememberDemoUploads(req, [req.file.filename]);

    res.json({
      success: true,
      image: { imageUrl: req.file.path, publicId: req.file.filename },
      folder: req.uploadFolder,
    });
  });
});

// POST /api/upload/multiple
router.post("/multiple", protect, uploadLimiter, getUploadFolder, (req, res, next) => {
  upload.array("images", 5)(req, res, async (err) => {
    if (err) {
      console.error("Upload error:", err);
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({
          success: false,
          message: "One or more files are too large (max 5MB each)",
        });
      }
      return res.status(400).json({
        success: false,
        message: err.message || "Upload failed",
      });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No files uploaded",
      });
    }

    const urls = req.files.map((file) => ({
      imageUrl: file.path,
      publicId: file.filename,
    }));
    await rememberDemoUploads(req, urls.map((u) => u.publicId));

    res.json({
      success: true,
      images: urls,
      folder: req.uploadFolder,
    });
  });
});

// DELETE /api/upload/:publicId
// Admin only. Image ids are visible in every image URL and the server keeps no
// record of who uploaded a file, so it cannot tell whose image this is. The
// site itself never calls this route: product images are removed when their
// product is deleted (see deleteProduct).
router.delete("/*publicId", protect, isAdmin, async (req, res) => {
  try {
    const publicId = req.params.publicId;
    const fullPublicId = publicId.join("/");

    const result = await cloudinary.uploader.destroy(fullPublicId, {
      invalidate: true,
      resource_type: "image",
    });

    if (result.result !== "ok") {
      return res.status(400).json({
        success: false,
        message: "Delete failed: " + (result.result || "Unknown error"),
      });
    }

    res.json({ success: true, message: "Image deleted" });
  } catch (error) {
    console.error("Delete error:", error);
    res.status(500).json({
      success: false,
      message: error.message || "Server error during deletion",
    });
  }
});

export default router;
