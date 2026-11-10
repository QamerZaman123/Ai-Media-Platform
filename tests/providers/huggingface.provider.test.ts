import {
  HUGGINGFACE_IMAGE_MODEL,
  HuggingFaceProvider,
} from "../../providers/huggingface.provider";

describe("HuggingFaceProvider", () => {
  it("requests an image and returns its image data and normalized model", async () => {
    const client = {
      textToImage: jest
        .fn()
        .mockResolvedValue("data:image/png;base64,aW1hZ2U="),
    };
    const provider = new HuggingFaceProvider("test-token", client);

    await expect(
      provider.generateImage({ prompt: "a red fox" }),
    ).resolves.toEqual({
      image: "data:image/png;base64,aW1hZ2U=",
      model: "stable-diffusion-3-medium",
    });

    expect(client.textToImage).toHaveBeenCalledWith(
      {
        provider: "hf-inference",
        model: HUGGINGFACE_IMAGE_MODEL,
        inputs: "a red fox",
      },
      { outputType: "dataUrl" },
    );
  });

  it("rejects when the Hugging Face token is missing", async () => {
    const client = { textToImage: jest.fn() };
    const provider = new HuggingFaceProvider("", client);

    await expect(
      provider.generateImage({ prompt: "a red fox" }),
    ).rejects.toMatchObject({
      provider: "huggingface",
      code: "CONFIGURATION_ERROR",
    });
    expect(client.textToImage).not.toHaveBeenCalled();
  });

  it("rejects when the SDK returns a value that is not image data", async () => {
    const client = { textToImage: jest.fn().mockResolvedValue(" ") };
    const provider = new HuggingFaceProvider("test-token", client);

    await expect(
      provider.generateImage({ prompt: "a red fox" }),
    ).rejects.toMatchObject({
      provider: "huggingface",
      code: "INVALID_RESPONSE",
    });
  });

  it("preserves the SDK error as the cause", async () => {
    const sdkError = new Error("inference request rejected");
    const client = { textToImage: jest.fn().mockRejectedValue(sdkError) };
    const provider = new HuggingFaceProvider("test-token", client);

    await expect(
      provider.generateImage({ prompt: "a red fox" }),
    ).rejects.toMatchObject({
      provider: "huggingface",
      code: "REQUEST_FAILED",
      cause: sdkError,
    });
  });
});
