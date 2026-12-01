import { model, Schema } from "mongoose";

export type ModelModality = "image" | "video" | "audio";

export type ModelParameterType =
  | "string"
  | "number"
  | "integer"
  | "boolean"
  | "array";

export interface ModelParameterConstraints {
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  pattern?: string;
}

export interface ModelParameter {
  name: string;
  type: ModelParameterType;
  description?: string;
  required: boolean;
  default?: unknown;
  enum?: unknown[];
  constraints?: ModelParameterConstraints;
}

export interface ModelDefinition {
  name: string;
  slug: string;
  description?: string;
  modality: ModelModality;
  capabilities: string[];
  parameters: ModelParameter[];
  isActive: boolean;
}

const parameterConstraintsSchema = new Schema<ModelParameterConstraints>(
  {
    min: Number,
    max: Number,
    minLength: { type: Number, min: 0, validate: Number.isInteger },
    maxLength: { type: Number, min: 0, validate: Number.isInteger },
    minItems: { type: Number, min: 0, validate: Number.isInteger },
    maxItems: { type: Number, min: 0, validate: Number.isInteger },
    pattern: String,
  },
  { _id: false },
);

const modelParameterSchema = new Schema<ModelParameter>(
  {
    name: { type: String, required: true, trim: true, minlength: 1 },
    type: {
      type: String,
      required: true,
      enum: ["string", "number", "integer", "boolean", "array"],
    },
    description: { type: String, trim: true },
    required: { type: Boolean, default: false },
    default: { type: Schema.Types.Mixed },
    enum: [{ type: Schema.Types.Mixed }],
    constraints: { type: parameterConstraintsSchema },
  },
  { _id: false },
);

const modelSchema = new Schema<ModelDefinition>(
  {
    name: { type: String, required: true, trim: true, minlength: 1 },
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      minlength: 1,
    },
    description: { type: String, trim: true },
    modality: {
      type: String,
      required: true,
      enum: ["image", "video", "audio"],
    },
    capabilities: {
      type: [{ type: String, trim: true, minlength: 1 }],
      default: [],
    },
    parameters: { type: [modelParameterSchema], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

modelSchema.index({ isActive: 1 });
modelSchema.index({ modality: 1 });
modelSchema.index({ capabilities: 1 });

const ModelRegistryModel = model<ModelDefinition>("Model", modelSchema);

export default ModelRegistryModel;
