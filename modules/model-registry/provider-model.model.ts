import { model, Schema, Types } from "mongoose";

export type ProviderTransformationOperation =
  | "aspect_ratio_to_dimensions"
  | "enum_value_map"
  | "combine_fields";

export interface ProviderParameterMapping {
  publicParameter: string;
  providerField: string;
}

export interface ProviderTransformationValue {
  from: string;
  to: string;
}

export interface ProviderTransformation {
  operation: ProviderTransformationOperation;
  inputParameters: string[];
  outputField: string;
  values?: ProviderTransformationValue[];
}

export interface ProviderModelDefinition {
  model: Types.ObjectId;
  provider: string;
  providerModelId: string;
  parameterMapping: ProviderParameterMapping[];
  transformations: ProviderTransformation[];
  isActive: boolean;
}

const parameterMappingSchema = new Schema<ProviderParameterMapping>(
  {
    publicParameter: { type: String, required: true, trim: true, minlength: 1 },
    // Dotted paths support nested provider fields, e.g. image_size.width.
    providerField: { type: String, required: true, trim: true, minlength: 1 },
  },
  { _id: false },
);

const transformationValueSchema = new Schema<ProviderTransformationValue>(
  {
    from: { type: String, required: true },
    to: { type: String, required: true },
  },
  { _id: false },
);

const providerTransformationSchema = new Schema<ProviderTransformation>(
  {
    operation: {
      type: String,
      required: true,
      enum: [
        "aspect_ratio_to_dimensions",
        "enum_value_map",
        "combine_fields",
      ],
    },
    inputParameters: {
      type: [{ type: String, trim: true, minlength: 1 }],
      required: true,
      validate: {
        validator: (items: string[]) => items.length > 0,
        message: "A transformation requires at least one input parameter",
      },
    },
    outputField: { type: String, required: true, trim: true, minlength: 1 },
    values: { type: [transformationValueSchema] },
  },
  { _id: false },
);

const providerModelSchema = new Schema<ProviderModelDefinition>(
  {
    model: {
      type: Schema.Types.ObjectId,
      ref: "Model",
      required: true,
    },
    provider: { type: String, required: true, trim: true, lowercase: true },
    providerModelId: { type: String, required: true, trim: true, minlength: 1 },
    parameterMapping: { type: [parameterMappingSchema], default: [] },
    transformations: { type: [providerTransformationSchema], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

providerModelSchema.index({ model: 1, isActive: 1 });
providerModelSchema.index({ provider: 1, isActive: 1 });
providerModelSchema.index({ model: 1, provider: 1 }, { unique: true });

const ProviderModel = model<ProviderModelDefinition>(
  "ProviderModel",
  providerModelSchema,
);

export default ProviderModel;
