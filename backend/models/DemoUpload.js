import mongoose from "mongoose";

// An image that somebody uploaded while signed in as the shared demo seller.
// The list exists so that these files can be removed from Cloudinary when the
// next demo session starts, whether or not they ended up on a product.
const demoUploadSchema = new mongoose.Schema(
  {
    publicId: { type: String, required: true, unique: true },
  },
  { timestamps: true }
);

const DemoUpload = mongoose.model("DemoUpload", demoUploadSchema);
export default DemoUpload;
