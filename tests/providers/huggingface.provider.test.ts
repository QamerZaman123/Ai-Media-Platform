import {
  HUGGINGFACE_IMAGE_MODEL,
  HuggingFaceProvider,
} from "../../providers/huggingface.provider";

describe("HuggingFaceProvider", () => {
  it("uses the selected model and mapped inputs and normalizes the image", async () => {
    const client = {
      textToImage: jest.fn().mockResolvedValue("data:image/png;base64,aW1hZ2U="),
    };
    const provider = new HuggingFaceProvider("test-token", client);

    await expect(
      provider.generateImage({
        providerModelId: HUGGINGFACE_IMAGE_MODEL,
        input: { inputs: "a red fox" },
      }),
    ).resolves.toEqual({
      image: "data:image/png;base64,aW1hZ2U=",
      model: HUGGINGFACE_IMAGE_MODEL,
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

  it("fails clearly when the token is missing", async () => {
    const client = { textToImage: jest.fn() };
    await expect(
      new HuggingFaceProvider("", client).generateImage({
        providerModelId: HUGGINGFACE_IMAGE_MODEL,
        input: { inputs: "a red fox" },
      }),
    ).rejects.toMatchObject({ code: "CONFIGURATION_ERROR" });
    expect(client.textToImage).not.toHaveBeenCalled();
  });

  it("rejects invalid mapped input and malformed provider responses", async () => {
    const client = { textToImage: jest.fn().mockResolvedValue(" ") };
    const provider = new HuggingFaceProvider("test-token", client);
    await expect(
      provider.generateImage({
        providerModelId: HUGGINGFACE_IMAGE_MODEL,
        input: { prompt: "wrong adapter field" },
      }),
    ).rejects.toMatchObject({ code: "INVALID_PROVIDER_INPUT" });
    expect(client.textToImage).not.toHaveBeenCalled();

    await expect(
      provider.generateImage({
        providerModelId: HUGGINGFACE_IMAGE_MODEL,
        input: { inputs: "a red fox" },
      }),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("wraps SDK failures with a safe message", async () => {
    const sdkError = new Error("SDK request contains private headers");
    const client = { textToImage: jest.fn().mockRejectedValue(sdkError) };
    let thrown: unknown;
    try {
      await new HuggingFaceProvider("secret-token", client).generateImage({
        providerModelId: HUGGINGFACE_IMAGE_MODEL,
        input: { inputs: "a red fox" },
      });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({
      code: "REQUEST_FAILED",
      cause: sdkError,
      message: "Hugging Face image generation request failed",
    });
    expect((thrown as Error).message).not.toContain("secret-token");
  });
});
