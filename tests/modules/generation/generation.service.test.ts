import GenerationModel from "../../../modules/generation/generation.model";
import {
  GenerationProviderError,
  GenerationStorageError,
  GenerationService,
  GenerationValidationError,
} from "../../../modules/generation/generation.service";
import type { ModelWithProvider } from "../../../modules/model-registry/model-registry.service";
import { AIProviderError, type AIProvider } from "../../../providers/ai-provider";
import { FalAIProvider } from "../../../providers/fal-ai.provider";
import { CloudflareProvider } from "../../../providers/cloudflare.provider";
import type { ImageStorage } from "../../../services/cloudinary-image-storage.service";
import { CloudinaryImageStorageError } from "../../../services/cloudinary-image-storage.service";

function makeGeneration() {
  return {
    _id: { toString: () => "generation-id" },
    prompt: "a lake at sunset",
    status: "processing" as "processing" | "succeeded" | "failed",
    provider: "fal",
    image: undefined as string | undefined,
    modelId: undefined as string | undefined,
    error: undefined as string | undefined,
    save: jest.fn().mockResolvedValue(undefined),
  };
}

function makeRegistryResult(overrides: Partial<ModelWithProvider> = {}): ModelWithProvider {
  return {
    model: {
      _id: { toString: () => "model-id" },
      name: "FLUX.1 Schnell",
      slug: "flux-1-schnell",
      modality: "image",
      capabilities: ["text-to-image"],
      parameters: [
        {
          name: "width",
          type: "integer",
          required: false,
          constraints: { min: 1, max: 4096 },
        },
        {
          name: "height",
          type: "integer",
          required: false,
          constraints: { min: 1, max: 4096 },
        },
      ],
      isActive: true,
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-01"),
    } as ModelWithProvider["model"],
    providerModel: {
      _id: { toString: () => "provider-model-id" },
      model: { toString: () => "model-id" },
      provider: "fal",
      providerModelId: "fal-ai/flux/schnell",
      parameterMapping: [
        { publicParameter: "prompt", providerField: "prompt" },
        { publicParameter: "width", providerField: "image_size.width" },
        { publicParameter: "height", providerField: "image_size.height" },
      ],
      transformations: [],
      isActive: true,
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-01"),
    } as ModelWithProvider["providerModel"],
    ...overrides,
  };
}

function makeRegistry(result = makeRegistryResult()) {
  return {
    getModelWithProvider: jest.fn().mockResolvedValue(result),
    getOnlyModelWithProvider: jest.fn().mockResolvedValue(result),
    getModelWithConfiguredProviders: jest.fn().mockResolvedValue([result]),
  };
}

function makeService(providers: AIProvider | AIProvider[], registry: unknown) {
  const imageStorage: ImageStorage = {
    store: jest.fn(async (image) => ({ imageUrl: image, downloadUrl: image })),
  };
  return new GenerationService(
    providers,
    registry as never,
    undefined,
    undefined,
    imageStorage,
  );
}

describe("GenerationService", () => {
  afterEach(() => jest.restoreAllMocks());

  it("resolves registry config, maps normalized input, and persists the successful result", async () => {
    const generation = makeGeneration();
    const createSpy = jest
      .spyOn(GenerationModel, "create")
      .mockResolvedValueOnce(generation as never);
    const registry = makeRegistry();
    const provider: AIProvider = {
      name: "fal",
      generateImage: jest.fn().mockResolvedValue({
        image: "https://fal.media/generated.png",
        model: "fal-ai/flux/schnell",
      }),
    };
    const service = makeService(provider, registry);

    await expect(
      service.createGenerationRequest({
        prompt: "  a lake at sunset  ",
        model: "flux-1-schnell",
        parameters: { width: 1024, height: 768 },
      }),
    ).resolves.toBe(generation);

    expect(registry.getModelWithProvider).toHaveBeenCalledWith(
      "flux-1-schnell",
      "fal",
    );
    expect(createSpy).toHaveBeenCalledWith({
      prompt: "a lake at sunset",
      modelId: "flux-1-schnell",
      status: "processing",
      provider: "fal",
    });
    expect(provider.generateImage).toHaveBeenCalledWith({
      providerModelId: "fal-ai/flux/schnell",
      input: {
        prompt: "a lake at sunset",
        image_size: { width: 1024, height: 768 },
      },
    });
    expect(generation.status).toBe("succeeded");
    expect(generation.image).toBe("https://fal.media/generated.png");
    expect(generation.downloadUrl).toBe("https://fal.media/generated.png");
    expect(generation.save).toHaveBeenCalledTimes(1);
  });

  it("uses the only active model for the configured provider when model is omitted", async () => {
    const generation = makeGeneration();
    const createSpy = jest.spyOn(GenerationModel, "create").mockResolvedValueOnce(generation as never);
    const registry = makeRegistry();
    const provider: AIProvider = {
      name: "fal",
      generateImage: jest.fn().mockResolvedValue({ image: "url", model: "provider-id" }),
    };
    const service = makeService(provider, registry);

    await service.createGenerationRequest({ prompt: "a lake at sunset" });

    expect(registry.getOnlyModelWithProvider).toHaveBeenCalledWith("fal");
    expect(registry.getModelWithProvider).not.toHaveBeenCalled();
  });

  it("selects the only configured ProviderModel for a logical model", async () => {
    const generation = makeGeneration();
    jest.spyOn(GenerationModel, "create").mockResolvedValueOnce(generation as never);
    const registry = makeRegistry();
    const fal: AIProvider = {
      name: "fal",
      generateImage: jest.fn().mockResolvedValue({ image: "fal-image", model: "fal-model" }),
    };
    const cloudflare: AIProvider = { name: "cloudflare", generateImage: jest.fn() };
    const service = makeService([fal, cloudflare], registry);

    await service.createGenerationRequest({ prompt: "a lake", model: "flux-1-schnell" });

    expect(registry.getModelWithConfiguredProviders).toHaveBeenCalledWith(
      "flux-1-schnell",
      ["fal", "cloudflare"],
    );
    expect(fal.generateImage).toHaveBeenCalled();
    expect(cloudflare.generateImage).not.toHaveBeenCalled();
  });

  it("uses configured provider order when a model has multiple implementations", async () => {
    const first = makeRegistryResult();
    const second = makeRegistryResult({
      providerModel: {
        ...first.providerModel,
        provider: "cloudflare",
      },
    });
    const registry = makeRegistry();
    // Deliberately return candidates in the reverse order to the configured providers.
    registry.getModelWithConfiguredProviders.mockResolvedValue([second, first]);
    const fal: AIProvider = {
      name: "fal",
      generateImage: jest.fn().mockResolvedValue({ image: "fal-image", model: "fal-model" }),
    };
    const cloudflare: AIProvider = { name: "cloudflare", generateImage: jest.fn() };
    jest.spyOn(GenerationModel, "create").mockResolvedValueOnce(makeGeneration() as never);
    const service = makeService([fal, cloudflare], registry);

    await service.createGenerationRequest({
      prompt: "a lake",
      model: "flux-1-schnell",
    });

    expect(fal.generateImage).toHaveBeenCalledWith({
      providerModelId: "fal-ai/flux/schnell",
      input: { prompt: "a lake" },
    });
    expect(cloudflare.generateImage).not.toHaveBeenCalled();
  });

  it("selects Cloudflare over fal when Cloudflare appears first in configured order", async () => {
    const generation = makeGeneration();
    jest.spyOn(GenerationModel, "create").mockResolvedValueOnce(generation as never);
    const falResult = makeRegistryResult();
    const cloudflareResult = makeRegistryResult({
      providerModel: {
        ...falResult.providerModel,
        provider: "cloudflare",
        providerModelId: "@cf/black-forest-labs/flux-1-schnell",
      },
    });
    const registry = makeRegistry();
    registry.getModelWithConfiguredProviders.mockResolvedValue([falResult, cloudflareResult]);
    const fal: AIProvider = { name: "fal", generateImage: jest.fn() };
    const cloudflare: AIProvider = {
      name: "cloudflare",
      generateImage: jest.fn().mockResolvedValue({ image: "cloudflare-image", model: "cloudflare-model" }),
    };
    const service = makeService([cloudflare, fal], registry);

    await service.createGenerationRequest({ prompt: "a lake", model: "flux-1-schnell" });

    expect(cloudflare.generateImage).toHaveBeenCalledWith({
      providerModelId: "@cf/black-forest-labs/flux-1-schnell",
      input: { prompt: "a lake" },
    });
    expect(fal.generateImage).not.toHaveBeenCalled();
  });

  it("dispatches to the explicitly requested configured provider", async () => {
    const generation = makeGeneration();
    const createSpy = jest.spyOn(GenerationModel, "create").mockResolvedValueOnce(generation as never);
    const registry = makeRegistry(makeRegistryResult({
      providerModel: {
        ...makeRegistryResult().providerModel,
        provider: "cloudflare",
        providerModelId: "@cf/black-forest-labs/flux-1-schnell",
      },
    }));
    const fal: AIProvider = { name: "fal", generateImage: jest.fn() };
    const cloudflare: AIProvider = {
      name: "cloudflare",
      generateImage: jest.fn().mockResolvedValue({ image: "cloudflare-image", model: "cloudflare-model" }),
    };
    const service = makeService([fal, cloudflare], registry);

    await service.createGenerationRequest({
      prompt: "a lake",
      model: "flux-1-schnell",
      provider: "cloudflare",
    });

    expect(registry.getModelWithProvider).toHaveBeenCalledWith("flux-1-schnell", "cloudflare");
    expect(cloudflare.generateImage).toHaveBeenCalledWith({
      providerModelId: "@cf/black-forest-labs/flux-1-schnell",
      input: { prompt: "a lake" },
    });
    expect(fal.generateImage).not.toHaveBeenCalled();
    expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({ provider: "cloudflare" }));
  });

  it("does not pass provider credentials into model registry resolution", async () => {
    jest.spyOn(GenerationModel, "create").mockResolvedValueOnce(makeGeneration() as never);
    const registry = makeRegistry();
    const fal: AIProvider = new FalAIProvider("private-fal-token", {
      config: jest.fn(),
      subscribe: jest.fn().mockResolvedValue({ data: { images: [{ url: "https://example.test/image.png" }] } }),
    });
    const cloudflare: AIProvider = new CloudflareProvider(
      "private-account-id",
      "private-cloudflare-token",
      jest.fn(),
    );
    const service = makeService([fal, cloudflare], registry);

    await service.createGenerationRequest({ prompt: "a lake", model: "flux-1-schnell" });

    expect(registry.getModelWithConfiguredProviders.mock.calls[0]).toEqual([
      "flux-1-schnell",
      ["fal", "cloudflare"],
    ]);
    expect(JSON.stringify(registry.getModelWithConfiguredProviders.mock.calls)).not.toContain("secret");
    expect(JSON.stringify(registry.getModelWithConfiguredProviders.mock.calls)).not.toContain("private-");
  });

  it("rejects an explicitly requested provider that is not configured", async () => {
    const fal: AIProvider = { name: "fal", generateImage: jest.fn() };
    const service = makeService(fal, makeRegistry());

    await expect(service.createGenerationRequest({
      prompt: "a lake",
      model: "flux-1-schnell",
      provider: "cloudflare",
    })).rejects.toMatchObject({ code: "PROVIDER_NOT_CONFIGURED" });
  });

  it("requires a model/provider choice when both are omitted with multiple providers", async () => {
    const registry = makeRegistry();
    const fal: AIProvider = { name: "fal", generateImage: jest.fn() };
    const cloudflare: AIProvider = { name: "cloudflare", generateImage: jest.fn() };
    const service = makeService([fal, cloudflare], registry);

    await expect(service.createGenerationRequest({ prompt: "a lake" })).rejects.toMatchObject({
      code: "MODEL_SELECTION_REQUIRED",
    });
    expect(registry.getModelWithProvider).not.toHaveBeenCalled();
  });

  it("rejects invalid normalized parameters before creating a generation", async () => {
    const registry = makeRegistry();
    const provider: AIProvider = {
      name: "fal",
      generateImage: jest.fn(),
    };
    const createSpy = jest.spyOn(GenerationModel, "create");
    const service = makeService(provider, registry);

    await expect(
      service.createGenerationRequest({
        prompt: "a lake",
        model: "flux-1-schnell",
        parameters: { width: "1024" },
      }),
    ).rejects.toBeInstanceOf(GenerationValidationError);
    expect(createSpy).not.toHaveBeenCalled();
    expect(provider.generateImage).not.toHaveBeenCalled();
  });

  it("persists provider diagnostics without logging the raw cause", async () => {
    const generation = makeGeneration();
    jest.spyOn(GenerationModel, "create").mockResolvedValueOnce(generation as never);
    const sdkError = new Error("request had Authorization: secret-key");
    const providerError = new AIProviderError(
      "fal",
      "AUTHENTICATION_FAILED",
      "fal.ai authentication failed",
      { cause: sdkError },
    );
    const provider: AIProvider = {
      name: "fal",
      generateImage: jest.fn().mockRejectedValue(providerError),
    };
    const logSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const service = makeService(provider, makeRegistry());

    await expect(
      service.createGenerationRequest({ prompt: "a prompt" }),
    ).rejects.toMatchObject({
      name: "GenerationProviderError",
      generationId: "generation-id",
      provider: "fal",
      code: "AUTHENTICATION_FAILED",
    } satisfies Partial<GenerationProviderError>);

    expect(generation.status).toBe("failed");
    expect(generation.error).toBe(
      "AUTHENTICATION_FAILED: fal.ai authentication failed",
    );
    expect(generation.save).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith(
      "Image generation provider request failed",
      {
        provider: "fal",
        code: "AUTHENTICATION_FAILED",
        message: "fal.ai authentication failed",
      },
    );
    expect(JSON.stringify(logSpy.mock.calls)).not.toContain("secret-key");
  });

  it("marks a generation failed when Cloudinary cannot store the image", async () => {
    const generation = makeGeneration();
    jest.spyOn(GenerationModel, "create").mockResolvedValueOnce(generation as never);
    const provider: AIProvider = {
      name: "fal",
      generateImage: jest.fn().mockResolvedValue({ image: "provider-image", model: "fal-model" }),
    };
    const imageStorage: ImageStorage = {
      store: jest.fn().mockRejectedValue(new CloudinaryImageStorageError("UPLOAD_FAILED", "Cloudinary upload failed")),
    };
    const logSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const service = new GenerationService(
      provider,
      makeRegistry() as never,
      undefined,
      undefined,
      imageStorage,
    );

    await expect(service.createGenerationRequest({ prompt: "a prompt" })).rejects.toBeInstanceOf(GenerationStorageError);

    expect(generation.status).toBe("failed");
    expect(generation.error).toContain("IMAGE_STORAGE_FAILED");
    expect(generation.image).toBeUndefined();
    expect(generation.save).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith("Generated image storage failed", { code: "UPLOAD_FAILED" });
  });

  it("propagates database failures before provider execution", async () => {
    const provider: AIProvider = {
      name: "fal",
      generateImage: jest.fn(),
    };
    const registry = {
      getModelWithProvider: jest.fn().mockRejectedValue(new Error("database unavailable")),
      getOnlyModelWithProvider: jest.fn(),
    };
    const service = makeService(provider, registry);

    await expect(
      service.createGenerationRequest({ prompt: "a prompt", model: "flux-1-schnell" }),
    ).rejects.toThrow("database unavailable");
    expect(provider.generateImage).not.toHaveBeenCalled();
  });
});
