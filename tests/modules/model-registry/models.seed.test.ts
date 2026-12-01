import ModelRegistryModel from "../../../modules/model-registry/model.model";
import ProviderModel from "../../../modules/model-registry/provider-model.model";
import {
  modelRegistrySeed,
  seedModelRegistry,
} from "../../../modules/model-registry/seed/models.seed";
import type { Types } from "mongoose";

function updateQuery(result: {
  upsertedCount: number;
  matchedCount: number;
  modifiedCount: number;
}) {
  return { exec: jest.fn().mockResolvedValue(result) };
}

function modelLookupQuery(id: Types.ObjectId) {
  return {
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue({ _id: id }),
  };
}

describe("Model registry seed", () => {
  afterEach(() => jest.restoreAllMocks());

  it("upserts every logical model and provider implementation without deleting data", async () => {
    const modelId = "507f1f77bcf86cd799439011" as unknown as Types.ObjectId;
    jest
      .spyOn(ModelRegistryModel, "updateOne")
      .mockImplementation(() => updateQuery({ upsertedCount: 1, matchedCount: 0, modifiedCount: 0 }) as never);
    jest
      .spyOn(ModelRegistryModel, "findOne")
      .mockImplementation(() => modelLookupQuery(modelId) as never);
    jest
      .spyOn(ProviderModel, "updateOne")
      .mockImplementation(() => updateQuery({ upsertedCount: 1, matchedCount: 0, modifiedCount: 0 }) as never);

    const result = await seedModelRegistry();

    expect(result).toEqual({
      modelsCreated: 4,
      modelsUpdated: 0,
      providerModelsCreated: 5,
      providerModelsUpdated: 0,
    });
    expect(ModelRegistryModel.updateOne).toHaveBeenCalledTimes(5);
    expect(ProviderModel.updateOne).toHaveBeenCalledTimes(5);
  });

  it("uses upserts so repeated runs update records rather than insert duplicates", async () => {
    jest
      .spyOn(ModelRegistryModel, "updateOne")
      .mockImplementation(() => updateQuery({ upsertedCount: 0, matchedCount: 1, modifiedCount: 0 }) as never);
    jest
      .spyOn(ModelRegistryModel, "findOne")
      .mockImplementation(() => modelLookupQuery("507f1f77bcf86cd799439011" as unknown as Types.ObjectId) as never);
    jest
      .spyOn(ProviderModel, "updateOne")
      .mockImplementation(() => updateQuery({ upsertedCount: 0, matchedCount: 1, modifiedCount: 0 }) as never);

    await seedModelRegistry();
    await seedModelRegistry();

    expect(ModelRegistryModel.updateOne).toHaveBeenCalledTimes(10);
    expect(ProviderModel.updateOne).toHaveBeenCalledTimes(10);
    for (const call of jest.mocked(ModelRegistryModel.updateOne).mock.calls) {
      if ("slug" in (call[0] as object)) {
        expect(call[2]).toMatchObject({ upsert: true, runValidators: true });
      } else {
        expect(call[2]).toMatchObject({ runValidators: true });
      }
    }
    for (const call of jest.mocked(ProviderModel.updateOne).mock.calls) {
      expect(call[2]).toMatchObject({ upsert: true, runValidators: true });
    }
  });

  it("updates existing definitions from seed data and preserves deterministic filters", async () => {
    jest
      .spyOn(ModelRegistryModel, "updateOne")
      .mockImplementation(() => updateQuery({ upsertedCount: 0, matchedCount: 1, modifiedCount: 1 }) as never);
    jest
      .spyOn(ModelRegistryModel, "findOne")
      .mockImplementation(() => modelLookupQuery("507f1f77bcf86cd799439011" as unknown as Types.ObjectId) as never);
    jest
      .spyOn(ProviderModel, "updateOne")
      .mockImplementation(() => updateQuery({ upsertedCount: 0, matchedCount: 1, modifiedCount: 1 }) as never);

    const result = await seedModelRegistry();

    expect(result.modelsUpdated).toBe(4);
    expect(result.providerModelsUpdated).toBe(5);
    expect(ModelRegistryModel.updateOne).toHaveBeenCalledWith(
      { slug: "flux-1-schnell" },
      expect.objectContaining({ $set: expect.objectContaining({ name: "FLUX.1 Schnell" }) }),
      { upsert: true, runValidators: true },
    );
    expect(ProviderModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "fal", model: expect.anything() }),
      expect.objectContaining({ $set: expect.objectContaining({ providerModelId: "fal-ai/flux/schnell" }) }),
      { upsert: true, runValidators: true },
    );
  });

  it("stores accurate provider field mappings and only allowlisted data transformations", () => {
    const pollinations = modelRegistrySeed
      .flatMap((entry) => entry.providerModels)
      .find((entry) => entry.provider === "pollinations");
    const stability = modelRegistrySeed
      .flatMap((entry) => entry.providerModels)
      .find((entry) => entry.provider === "stability");

    expect(pollinations?.parameterMapping).toEqual([
      { publicParameter: "prompt", providerField: "prompt" },
      { publicParameter: "seed", providerField: "seed" },
    ]);
    expect(pollinations?.transformations).toEqual([
      {
        operation: "combine_fields",
        inputParameters: ["width", "height"],
        outputField: "size",
      },
    ]);
    expect(stability?.transformations[0]).toMatchObject({
      operation: "combine_fields",
      inputParameters: ["width", "height"],
      outputField: "aspect_ratio",
    });

    for (const providerModel of modelRegistrySeed.flatMap((entry) => entry.providerModels)) {
      for (const transformation of providerModel.transformations) {
        expect([
          "aspect_ratio_to_dimensions",
          "enum_value_map",
          "combine_fields",
        ]).toContain(transformation.operation);
        expect(JSON.stringify(transformation)).not.toContain("function");
      }
    }
  });

  it("keeps provider-only parameters out of shared logical model definitions", () => {
    const flux = modelRegistrySeed.find((entry) => entry.model.slug === "flux-1-schnell");
    expect(flux?.model.parameters).toEqual([]);
  });
});
