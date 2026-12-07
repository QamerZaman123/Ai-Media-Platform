import ModelRegistryModel from "../../../modules/model-registry/model.model";
import ProviderModel from "../../../modules/model-registry/provider-model.model";
import {
  ModelRegistryError,
  ModelRegistryService,
  type ModelRegistryRecord,
  type ProviderModelRecord,
} from "../../../modules/model-registry/model-registry.service";

function makeQuery<T>(result: T) {
  return {
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(result),
  };
}

function makeModel(overrides: Partial<ModelRegistryRecord> = {}): ModelRegistryRecord {
  return {
    _id: { toString: () => "model-id" } as ModelRegistryRecord["_id"],
    name: "Flux Schnell",
    slug: "flux-schnell",
    modality: "image",
    capabilities: ["text-to-image"],
    parameters: [
      {
        name: "width",
        type: "integer",
        required: false,
        default: 1024,
        description: "Output width",
        constraints: { min: 256, max: 2048 },
      },
    ],
    isActive: true,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

function makeProviderModel(
  overrides: Partial<ProviderModelRecord> = {},
): ProviderModelRecord {
  return {
    _id: { toString: () => "provider-model-id" } as ProviderModelRecord["_id"],
    model: { toString: () => "model-id" } as ProviderModelRecord["model"],
    provider: "fal",
    providerModelId: "fal-ai/flux/schnell",
    parameterMapping: [
      { publicParameter: "width", providerField: "image_size.width" },
    ],
    transformations: [],
    isActive: true,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

describe("ModelRegistryService", () => {
  const service = new ModelRegistryService();

  afterEach(() => jest.restoreAllMocks());

  it("retrieves an active logical model by normalized slug", async () => {
    const model = makeModel();
    const query = makeQuery(model);
    const findOne = jest
      .spyOn(ModelRegistryModel, "findOne")
      .mockReturnValue(query as never);

    await expect(service.getModelBySlug(" FLUX-SCHNELL ")).resolves.toBe(model);
    expect(findOne).toHaveBeenCalledWith({ slug: "flux-schnell", isActive: true });
  });

  it("reports a missing or inactive model as not found", async () => {
    const findOne = jest
      .spyOn(ModelRegistryModel, "findOne")
      .mockReturnValue(makeQuery(null) as never);

    await expect(service.getModelBySlug("unknown-model")).rejects.toMatchObject({
      name: "ModelRegistryError",
      code: "MODEL_NOT_FOUND",
    });
    expect(findOne).toHaveBeenCalledWith({ slug: "unknown-model", isActive: true });
  });

  it("retrieves the active provider implementation for the resolved model", async () => {
    const model = makeModel();
    const providerModel = makeProviderModel();
    const modelFindOne = jest
      .spyOn(ModelRegistryModel, "findOne")
      .mockReturnValue(makeQuery(model) as never);
    const providerFindOne = jest
      .spyOn(ProviderModel, "findOne")
      .mockReturnValue(makeQuery(providerModel) as never);

    await expect(
      service.getModelWithProvider("flux-schnell", "FAL"),
    ).resolves.toEqual({ model, providerModel });
    expect(modelFindOne).toHaveBeenCalledWith({ slug: "flux-schnell", isActive: true });
    expect(providerFindOne).toHaveBeenCalledWith({
      model: model._id,
      provider: "fal",
      isActive: true,
    });
  });

  it("reports a missing or inactive provider implementation separately", async () => {
    jest
      .spyOn(ModelRegistryModel, "findOne")
      .mockReturnValue(makeQuery(makeModel()) as never);
    jest
      .spyOn(ProviderModel, "findOne")
      .mockReturnValue(makeQuery(null) as never);

    await expect(
      service.getModelWithProvider("flux-schnell", "fal"),
    ).rejects.toMatchObject({ code: "PROVIDER_IMPLEMENTATION_NOT_FOUND" });
  });

  it("finds only implementations for runtime-configured providers", async () => {
    const model = makeModel();
    const providerModels = [makeProviderModel(), makeProviderModel({ provider: "cloudflare" })];
    jest.spyOn(ModelRegistryModel, "findOne").mockReturnValue(makeQuery(model) as never);
    const find = jest.spyOn(ProviderModel, "find").mockReturnValue(makeQuery(providerModels) as never);

    await expect(service.getModelWithConfiguredProviders("flux-schnell", ["FAL", "cloudflare"]))
      .resolves.toEqual(providerModels.map((providerModel) => ({ model, providerModel })));
    expect(find).toHaveBeenCalledWith({
      model: model._id,
      provider: { $in: ["fal", "cloudflare"] },
      isActive: true,
    });
  });

  it("reports when a model has no implementation among configured providers", async () => {
    const model = makeModel();
    jest.spyOn(ModelRegistryModel, "findOne").mockReturnValue(makeQuery(model) as never);
    jest.spyOn(ProviderModel, "find").mockReturnValue(makeQuery([]) as never);

    await expect(service.getModelWithConfiguredProviders("flux-schnell", ["stability"]))
      .rejects.toMatchObject({ code: "PROVIDER_IMPLEMENTATION_NOT_FOUND" });
  });

  it("lists only active models", async () => {
    const models = [makeModel()];
    const find = jest
      .spyOn(ModelRegistryModel, "find")
      .mockReturnValue(makeQuery(models) as never);

    await expect(service.listActiveModels()).resolves.toBe(models);
    expect(find).toHaveBeenCalledWith({ isActive: true });
  });

  it("lists active image models with only active implementations for configured providers", async () => {
    const model = makeModel();
    const providers = [makeProviderModel(), makeProviderModel({ provider: "cloudflare" })];
    jest.spyOn(ModelRegistryModel, "find").mockReturnValue(makeQuery([model]) as never);
    const providerFind = jest.spyOn(ProviderModel, "find").mockReturnValue(makeQuery(providers) as never);

    await expect(service.listAvailableImageModels([" FAL ", "cloudflare", "stability"]))
      .resolves.toEqual([{ model, providers: ["fal", "cloudflare"] }]);
    expect(ModelRegistryModel.find).toHaveBeenCalledWith({ isActive: true, modality: "image" });
    expect(providerFind).toHaveBeenCalledWith({
      model: { $in: [model._id] },
      provider: { $in: ["fal", "cloudflare", "stability"] },
      isActive: true,
    });
  });

  it("returns no available models without querying when no providers are configured", async () => {
    const modelFind = jest.spyOn(ModelRegistryModel, "find");
    await expect(service.listAvailableImageModels([])).resolves.toEqual([]);
    expect(modelFind).not.toHaveBeenCalled();
  });

  it("returns details with configured active providers only", async () => {
    const model = makeModel();
    const providerModels = [makeProviderModel(), makeProviderModel({ provider: "cloudflare" })];
    jest.spyOn(ModelRegistryModel, "findOne").mockReturnValue(makeQuery(model) as never);
    const providerFind = jest.spyOn(ProviderModel, "find").mockReturnValue(makeQuery(providerModels) as never);

    await expect(service.getAvailableImageModel("flux-schnell", ["fal", "cloudflare"]))
      .resolves.toEqual({ model, providers: ["fal", "cloudflare"] });
    expect(providerFind).toHaveBeenCalledWith({
      model: model._id,
      provider: { $in: ["fal", "cloudflare"] },
      isActive: true,
    });
  });

  it("filters active models by modality", async () => {
    const find = jest
      .spyOn(ModelRegistryModel, "find")
      .mockReturnValue(makeQuery([]) as never);

    await expect(service.listActiveModels({ modality: "image" })).resolves.toEqual([]);
    expect(find).toHaveBeenCalledWith({ isActive: true, modality: "image" });
  });

  it("filters active models by capability", async () => {
    const find = jest
      .spyOn(ModelRegistryModel, "find")
      .mockReturnValue(makeQuery([]) as never);

    await expect(
      service.listActiveModels({ capability: "text-to-image" }),
    ).resolves.toEqual([]);
    expect(find).toHaveBeenCalledWith({
      isActive: true,
      capabilities: "text-to-image",
    });
  });

  it("returns parameter definitions including defaults, descriptions, and constraints", async () => {
    const model = makeModel();
    jest
      .spyOn(ModelRegistryModel, "findOne")
      .mockReturnValue(makeQuery(model) as never);

    await expect(service.getModelParameters("flux-schnell")).resolves.toEqual(
      model.parameters,
    );
  });

  it("returns mapping metadata without executing or modifying it", async () => {
    const model = makeModel();
    const providerModel = makeProviderModel();
    const mappingBefore = structuredClone(providerModel.parameterMapping);
    jest
      .spyOn(ModelRegistryModel, "findOne")
      .mockReturnValue(makeQuery(model) as never);
    jest
      .spyOn(ProviderModel, "findOne")
      .mockReturnValue(makeQuery(providerModel) as never);

    const result = await service.getModelWithProvider("flux-schnell", "fal");

    expect(result.providerModel.parameterMapping).toEqual(mappingBefore);
    expect(result.providerModel.parameterMapping).toBe(providerModel.parameterMapping);
  });

  it("wraps database failures without exposing the raw error as the message", async () => {
    const databaseError = new Error("connection string details");
    jest
      .spyOn(ModelRegistryModel, "findOne")
      .mockReturnValue(makeQuery(null) as never);
    const query = {
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockRejectedValue(databaseError),
    };
    jest.spyOn(ModelRegistryModel, "findOne").mockReturnValue(query as never);

    let thrown: unknown;
    try {
      await service.getModelBySlug("flux-schnell");
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ModelRegistryError);
    expect(thrown).toMatchObject({
      code: "DATABASE_ERROR",
      message: "Unable to find model by slug",
      cause: databaseError,
    });
    expect((thrown as Error).message).not.toContain("connection string details");
  });
});
