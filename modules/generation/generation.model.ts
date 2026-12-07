import { model, Schema, Types } from "mongoose";

export type GenerationStatus = "processing" | "succeeded" | "failed";

export interface Generation {
  prompt: string;
  status: GenerationStatus;
  provider: string;
  modelId?: string;
  image?: string;
  downloadUrl?: string;
  error?: string;
}

export interface GenerationHistoryRecord extends Generation {
  _id: Types.ObjectId;
  createdAt: Date;
}

const generationSchema = new Schema<Generation>(
  {
    prompt: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
    },
    status: {
      type: String,
      enum: ["processing", "succeeded", "failed"],
      default: "processing",
      required: true,
    },
    provider: {
      type: String,
      required: true,
      default: "fal",
      trim: true,
    },
    modelId: {
      type: String,
      trim: true,
    },
    image: {
      type: String,
      trim: true,
    },
    downloadUrl: {
      type: String,
      trim: true,
    },
    error: {
      type: String,
      trim: true,
    },
  },
  { timestamps: true },
);

const GenerationModel = model<Generation>("Generation", generationSchema);

export default GenerationModel;
