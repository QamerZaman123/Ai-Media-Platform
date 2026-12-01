import mongoose from "mongoose";
import ModelRegistryModel from "../../../modules/model-registry/model.model";

describe("Model schema", () => {
  it("accepts a valid logical image model and applies defaults", async () => {
    const model = new ModelRegistryModel({
      name: "Flux Schnell",
      slug: "FLUX-SCHNELL",
      modality: "image",
      capabilities: ["text-to-image"],
      parameters: [
        {
          name: "width",
          type: "integer",
          default: 1024,
          constraints: { min: 256, max: 2048 },
        },
      ],
    });

    await expect(model.validate()).resolves.toBeUndefined();
    expect(model.slug).toBe("flux-schnell");
    expect(model.isActive).toBe(true);
    expect(model.parameters[0]?.required).toBe(false);
    expect(ModelRegistryModel.schema.options.timestamps).toBe(true);
  });

  it("declares a unique index on slug", () => {
    expect(ModelRegistryModel.schema.indexes()).toContainEqual([
      { slug: 1 },
      { unique: true },
    ]);
  });

  it("rejects unsupported parameter types and missing required fields", async () => {
    const model = new ModelRegistryModel({
      slug: "bad-model",
      modality: "image",
      parameters: [{ name: "width", type: "decimal" }],
    });

    await expect(model.validate()).rejects.toMatchObject({
      errors: expect.objectContaining({
        name: expect.any(mongoose.Error.ValidatorError),
        "parameters.0.type": expect.any(mongoose.Error.ValidatorError),
      }),
    });
  });

  it("stores inactive models and supports the declared modalities", async () => {
    const model = new ModelRegistryModel({
      name: "Archived Audio Model",
      slug: "archived-audio",
      modality: "audio",
      isActive: false,
    });

    await expect(model.validate()).resolves.toBeUndefined();
    expect(model.isActive).toBe(false);
  });
});
