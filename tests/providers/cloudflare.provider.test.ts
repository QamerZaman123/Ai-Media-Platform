import {
  CLOUDFLARE_IMAGE_MODEL,
  CloudflareProvider,
} from "../../providers/cloudflare.provider";

function response(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn().mockResolvedValue(body),
  };
}

describe("CloudflareProvider", () => {
  it("sends the unified request without adding omitted steps", async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      response({ result: { image: "aW1hZ2U=" } }),
    );
    const provider = new CloudflareProvider("account", "token", fetchMock);

    await expect(
      provider.generateImage({ prompt: "A cat astronaut", model: "flux-1-schnell" }),
    ).resolves.toEqual({ image: "aW1hZ2U=", model: "flux-1-schnell" });

    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `https://api.cloudflare.com/client/v4/accounts/account/ai/run/${CLOUDFLARE_IMAGE_MODEL}`,
    );
    expect(options.method).toBe("POST");
    expect(options.headers).toEqual({
      Authorization: "Bearer token",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(options.body as string)).toEqual({ prompt: "A cat astronaut" });
  });

  it("translates parameters.steps to the Cloudflare request body", async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      response({ result: { image: "aW1hZ2U=" } }),
    );
    const provider = new CloudflareProvider("account", "token", fetchMock);

    await provider.generateImage({
      prompt: "A cat astronaut",
      model: "flux-1-schnell",
      parameters: { steps: 4 },
    });

    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(options.body as string)).toEqual({
      prompt: "A cat astronaut",
      steps: 4,
    });
  });

  it("rejects a model that CloudflareProvider does not support", async () => {
    const provider = new CloudflareProvider("account", "token", jest.fn());
    await expect(
      provider.generateImage({ prompt: "prompt", model: "unknown-model" }),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_MODEL" });
  });

  it("rejects missing credentials", async () => {
    const provider = new CloudflareProvider(undefined, "token", jest.fn());
    await expect(provider.generateImage({ prompt: "prompt" })).rejects.toMatchObject({
      code: "CONFIGURATION_ERROR",
    });
  });

  it("returns a provider error for failed HTTP responses", async () => {
    const provider = new CloudflareProvider(
      "account",
      "token",
      jest.fn().mockResolvedValue(response({}, 401)),
    );
    await expect(provider.generateImage({ prompt: "prompt" })).rejects.toMatchObject({
      code: "REQUEST_FAILED",
      message: "Cloudflare image generation failed with HTTP 401",
    });
  });

  it("rejects successful responses without Base64 image data", async () => {
    const provider = new CloudflareProvider(
      "account",
      "token",
      jest.fn().mockResolvedValue(response({ result: {} })),
    );
    await expect(provider.generateImage({ prompt: "prompt" })).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });
});
