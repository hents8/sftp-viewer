import mongoose from "mongoose";

const fileSchema = new mongoose.Schema({
  name: String,
  type: String,
  path: { type: String, unique: true },
  size: Number,
  modifyTime: Number,
}, { timestamps: true });

export default mongoose.model("File", fileSchema);
