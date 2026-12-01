import mongoose from "mongoose";
import ModelRegistryModel from "../../../modules/model-registry/model.model";
import ProviderModel from "../../../modules/model-registry/provider-model.model";

describe("ProviderModel schema", () => {
  const logicalModelId = new mongoose.Types.ObjectId();

  it("references a logical model and accepts nested mappings and safe transformations", async () => {
    const providerModel = new ProviderModel({
      model: logicalModelId,
      provider: "FAL",
      providerModelId: "fal-ai/flux/schnell",
      parameterMapping: [
        { publicParameter: "width", providerField: "image_size.width" },
        { publicParameter: "height", providerField: "image_size.height" },
      ],
      transformations: [
        {
          operation: "enum_value_map",
          inputParameters: ["quality"],
          outputField: "output_quality",
          values: [{ from: "high", to: "hd" }],
        },
      ],
    });

    await expect(providerModel.validate()).resolves.toBeUndefined();
    expect(providerModel.model).toEqual(logicalModelId);
    expect(providerModel.provider).toBe("fal");
    expect(providerModel.isActive).toBe(true);
    expect(ProviderModel.schema.path("model").options.ref).toBe("Model");
    expect(ModelRegistryModel.modelName).toBe("Model");
  });

  it("declares the unique model/provider index and lookup indexes", () => {
    const indexes = ProviderModel.schema.indexes();
    expect(indexes).toContainEqual([
      { model: 1, provider: 1 },
      { unique: true },
    ]);
    expect(indexes).toContainEqual([
      { model: 1, isActive: 1 },
      {},
    ]);
    expect(indexes).toContainEqual([
      { provider: 1, isActive: 1 },
      {},
    ]);
  });

  it("requires the reference and provider model identifier", async () => {
    const providerModel = new ProviderModel({
      provider: "fal",
      parameterMapping: [],
    });

    await expect(providerModel.validate()).rejects.toMatchObject({
      errors: expect.objectContaining({
        model: expect.any(mongoose.Error.ValidatorError),
        providerModelId: expect.any(mongoose.Error.ValidatorError),
      }),
    });
  });

  it("rejects unrecognized transformation operations and stores inactive implementations", async () => {
    const providerModel = new ProviderModel({
      model: logicalModelId,
      provider: "fal",
      providerModelId: "fal-ai/flux/schnell",
      isActive: false,
      transformations: [
        {
          operation: "run_javascript",
          inputParameters: ["prompt"],
          outputField: "prompt",
        },
      ],
    });

    await expect(providerModel.validate()).rejects.toMatchObject({
      errors: expect.objectContaining({
        "transformations.0.operation": expect.any(mongoose.Error.ValidatorError),
      }),
    });
    providerModel.transformations = [];
    await expect(providerModel.validate()).resolves.toBeUndefined();
    expect(providerModel.isActive).toBe(false);
  });
});
