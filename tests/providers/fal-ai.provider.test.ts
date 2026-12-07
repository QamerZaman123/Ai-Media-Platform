import { FAL_IMAGE_MODEL, FalAIProvider } from "../../providers/fal-ai.provider";

const request = {
  providerModelId: FAL_IMAGE_MODEL,
  input: { prompt: "a red fox", image_size: { width: 1024, height: 768 } },
};

describe("FalAIProvider", () => {
  it("forwards the selected provider model and mapped input and normalizes the image URL", async () => {
    const client = {
      config: jest.fn(),
      subscribe: jest.fn().mockResolvedValue({
        data: { images: [{ url: "https://fal.media/generated.png" }] },
      }),
    };
    const provider = new FalAIProvider("test-key", client);

    await expect(provider.generateImage(request)).resolves.toEqual({
      image: "https://fal.media/generated.png",
      model: FAL_IMAGE_MODEL,
    });

    expect(client.config).toHaveBeenCalledWith({ credentials: "test-key" });

    expect(client.subscribe).toHaveBeenCalledWith(FAL_IMAGE_MODEL, {
      input: request.input,
      logs: false,
    });

  });

  it("fails clearly when credentials are missing", async () => {
    const client = { config: jest.fn(), subscribe: jest.fn() };
    const provider = new FalAIProvider("", client);
    await expect(provider.generateImage(request)).rejects.toMatchObject({
      provider: "fal",
      code: "CONFIGURATION_ERROR",
    });
    expect(client.subscribe).not.toHaveBeenCalled();
  });

  it("rejects successful responses without an image URL", async () => {
    const client = {
      config: jest.fn(),
      subscribe: jest.fn().mockResolvedValue({ data: { images: [] } }),
    };
    await expect(
      new FalAIProvider("test-key", client).generateImage(request),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("wraps request failures without exposing credentials", async () => {
    const sdkError = new Error("failure with secret token");
    const client = {
      config: jest.fn(),
      subscribe: jest.fn().mockRejectedValue(sdkError),
    };
    const provider = new FalAIProvider("secret-key", client);
    let thrown: unknown;
    try {
      await provider.generateImage(request);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({
      code: "REQUEST_FAILED",
      provider: "fal",
      message: "fal.ai image generation request failed",
      cause: sdkError,
    });
    expect((thrown as Error).message).not.toContain("secret-key");
  });
  
});
