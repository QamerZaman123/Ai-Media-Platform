import GenerationModel from "../../../modules/generation/generation.model";
import { GenerationService, GenerationProviderError } from "../../../modules/generation/generation.service";
import { AIProviderError, type AIProvider } from "../../../providers/ai-provider";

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

describe("GenerationService", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("stores the generated image and marks the record succeeded", async () => {
    const generation = makeGeneration();
    const createSpy = jest
      .spyOn(GenerationModel, "create")
      .mockResolvedValueOnce(generation as never);
    const provider: AIProvider = {
      name: "fal",
      generateImage: jest.fn().mockResolvedValue({
        image: "https://fal.media/generated.png",
        model: "flux-1-schnell",
      }),
    };
    const service = new GenerationService(provider);

    await expect(
      service.createGenerationRequest({ prompt: "  a lake at sunset  " }),
    ).resolves.toBe(generation);

    expect(createSpy).toHaveBeenCalledWith({
      prompt: "a lake at sunset",
      status: "processing",
      provider: "fal",
    });
    expect(provider.generateImage).toHaveBeenCalledWith({
      prompt: "a lake at sunset",
    });
    expect(generation.status).toBe("succeeded");
    expect(generation.image).toBe("https://fal.media/generated.png");
    expect(generation.modelId).toBe("flux-1-schnell");
    expect(generation.save).toHaveBeenCalledTimes(1);
  });

  it("persists provider diagnostics and retains the original provider error", async () => {
    const generation = makeGeneration();
    jest
      .spyOn(GenerationModel, "create")
      .mockResolvedValueOnce(generation as never);
    const sdkError = new Error("provider returned 401 Unauthorized");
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
    const service = new GenerationService(provider);

    let thrownError: unknown;
    try {
      await service.createGenerationRequest({ prompt: "a prompt" });
    } catch (error) {
      thrownError = error;
    }

    expect(thrownError).toBeInstanceOf(GenerationProviderError);
    expect(thrownError).toMatchObject({
      generationId: "generation-id",
      provider: "fal",
      code: "AUTHENTICATION_FAILED",
      cause: providerError,
    });
    expect(generation.status).toBe("failed");
    expect(generation.error).toBe(
      "AUTHENTICATION_FAILED: fal.ai authentication failed",
    );
    expect(generation.save).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith(
      "Image generation provider request failed",
      expect.objectContaining({ provider: "fal", cause: sdkError }),
    );
  });

  it("forwards the unified request to the injected AIProvider", async () => {
    const generation = makeGeneration();
    generation.prompt = "A cat astronaut";
    jest.spyOn(GenerationModel, "create").mockResolvedValueOnce(generation as never);
    const provider: AIProvider = {
      name: "cloudflare",
      generateImage: jest.fn().mockResolvedValue({
        image: "aW1hZ2U=",
        model: "flux-1-schnell",
      }),
    };
    const service = new GenerationService(provider);

    await service.createGenerationRequest({
      prompt: "A cat astronaut",
      model: "flux-1-schnell",
      parameters: { steps: 4 },
    });

    expect(provider.generateImage).toHaveBeenCalledWith({
      prompt: "A cat astronaut",
      model: "flux-1-schnell",
      parameters: { steps: 4 },
    });
  });

  it("propagates database failures without calling the provider", async () => {
    jest
      .spyOn(GenerationModel, "create")
      .mockRejectedValueOnce(new Error("database unavailable"));
    const provider: AIProvider = {
      name: "fal",
      generateImage: jest.fn(),
    };
    const service = new GenerationService(provider);

    await expect(service.createGenerationRequest({ prompt: "a prompt" })).rejects.toThrow(
      "database unavailable",
    );
    expect(provider.generateImage).not.toHaveBeenCalled();
  });
});
