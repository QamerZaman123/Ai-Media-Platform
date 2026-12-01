jest.mock("node:fs/promises", () => ({
  ...jest.requireActual("node:fs/promises"),
  writeFile: jest.fn().mockResolvedValue(undefined),
}));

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

const request = {
  providerModelId: CLOUDFLARE_IMAGE_MODEL,
  input: { prompt: "A cat astronaut", image_size: { width: 1024, height: 1024 } },
};

describe("CloudflareProvider", () => {
  it("sends the selected model and already-mapped provider input", async () => {
    const fetchMock = jest.fn().mockResolvedValue(response({ result: { image: "aW1hZ2U=" } }));
    const provider = new CloudflareProvider("account", "token", fetchMock);

    await expect(provider.generateImage(request)).resolves.toEqual({
      image: "aW1hZ2U=",
      model: CLOUDFLARE_IMAGE_MODEL,
    });

    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain(`/accounts/account/ai/run/%40cf/black-forest-labs/flux-1-schnell`);
    expect(options.method).toBe("POST");
    expect(options.headers).toEqual({
      Authorization: "Bearer token",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(options.body as string)).toEqual(request.input);
  });

  it("rejects missing credentials before making a request", async () => {
    const fetchMock = jest.fn();
    await expect(
      new CloudflareProvider(undefined, "token", fetchMock).generateImage(request),
    ).rejects.toMatchObject({ code: "CONFIGURATION_ERROR" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [401, "AUTHENTICATION_FAILED"],
    [429, "RATE_LIMITED"],
    [503, "PROVIDER_UNAVAILABLE"],
  ])("normalizes HTTP %i errors", async (status, code) => {
    const provider = new CloudflareProvider(
      "account",
      "token",
      jest.fn().mockResolvedValue(response({}, status)),
    );
    await expect(provider.generateImage(request)).rejects.toMatchObject({
      code,
      message: `Cloudflare image generation failed with HTTP ${status}`,
    });
  });

  it("rejects a successful response without image data", async () => {
    const provider = new CloudflareProvider(
      "account",
      "token",
      jest.fn().mockResolvedValue(response({ result: {} })),
    );
    await expect(provider.generateImage(request)).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("wraps network failures without exposing the token", async () => {
    const provider = new CloudflareProvider(
      "account",
      "secret-token",
      jest.fn().mockRejectedValue(new Error("connection reset")),
    );
    let thrown: unknown;
    try {
      await provider.generateImage(request);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({ code: "REQUEST_FAILED" });
    expect((thrown as Error).message).not.toContain("secret-token");
  });
});
