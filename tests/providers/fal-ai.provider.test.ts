import {
  FAL_IMAGE_MODEL,
  FalAIProvider,
} from "../../providers/fal-ai.provider";

describe("FalAIProvider", () => {
  it("calls fal.ai and returns the first generated image URL", async () => {
    const client = {
      config: jest.fn(),
      subscribe: jest.fn().mockResolvedValue({
        data: { images: [{ url: "https://fal.media/generated.png" }] },
      }),
    };
    const provider = new FalAIProvider("test-key", client);

    await expect(provider.generateImage({ prompt: "a red fox" })).resolves.toEqual({
      image: "https://fal.media/generated.png",
      model: "flux-1-schnell",
    });

    expect(client.config).toHaveBeenCalledWith({ credentials: "test-key" });
    expect(client.subscribe).toHaveBeenCalledWith(FAL_IMAGE_MODEL, {
      input: { prompt: "a red fox" },
      logs: false,
    });
  });

  it("rejects when FAL_KEY is missing", async () => {
    const client = {
      config: jest.fn(),
      subscribe: jest.fn(),
    };
    const provider = new FalAIProvider("", client);

    await expect(provider.generateImage({ prompt: "a red fox" })).rejects.toThrow(
      "fal.ai credentials are not configured",
    );
    expect(client.subscribe).not.toHaveBeenCalled();
  });

  it("rejects a response without an image URL", async () => {
    const client = {
      config: jest.fn(),
      subscribe: jest.fn().mockResolvedValue({ data: { images: [] } }),
    };
    const provider = new FalAIProvider("test-key", client);

    await expect(provider.generateImage({ prompt: "a red fox" })).rejects.toThrow(
      "fal.ai returned no image URL",
    );
  });

  it("propagates fal.ai request failures", async () => {
    const client = {
      config: jest.fn(),
      subscribe: jest.fn().mockRejectedValue(new Error("fal request failed")),
    };
    const provider = new FalAIProvider("test-key", client);

    await expect(
      provider.generateImage({ prompt: "a red fox" }),
    ).rejects.toMatchObject({
      name: "AIProviderError",
      provider: "fal",
      code: "REQUEST_FAILED",
      cause: new Error("fal request failed"),
    });
  });
});
