jest.mock("node:fs/promises", () => ({
  writeFile: jest.fn().mockResolvedValue(undefined),
}));

import { StabilityProvider } from "../../providers/stability.provider";

const ENDPOINT = "https://api.stability.ai/v2beta/stable-image/generate/core";
const execution = {
  providerModelId: "core",
  input: { prompt: "A cat astronaut", aspect_ratio: "16:9", seed: 123 },
};

function response(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: jest.fn().mockResolvedValue(body) };
}

describe("StabilityProvider", () => {
  it("sends mapped provider fields as multipart data", async () => {
    const fetchMock = jest.fn().mockResolvedValue(response({ image: "aW1hZ2U=" }));
    const provider = new StabilityProvider("test-key", fetchMock);

    await expect(provider.generateImage(execution)).resolves.toEqual({ image: "aW1hZ2U=", model: "core" });
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(ENDPOINT);
    expect(options.method).toBe("POST");
    expect(options.headers).toEqual({ Authorization: "Bearer test-key", Accept: "application/json" });
    expect(options.headers).not.toHaveProperty("Content-Type");
    const form = options.body as FormData;
    expect(form.get("prompt")).toBe("A cat astronaut");
    expect(form.get("aspect_ratio")).toBe("16:9");
    expect(form.get("seed")).toBe("123");
    expect(form.get("output_format")).toBe("jpeg");
  });

  it("rejects invalid provider input before making a request", async () => {
    const fetchMock = jest.fn();
    const provider = new StabilityProvider("test-key", fetchMock);
    await expect(provider.generateImage({ providerModelId: "core", input: { prompt: "hi", options: { x: 1 } } })).rejects.toMatchObject({ code: "INVALID_PROVIDER_INPUT" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires a configured API key", async () => {
    const fetchMock = jest.fn();
    await expect(new StabilityProvider("", fetchMock).generateImage(execution)).rejects.toMatchObject({ code: "CONFIGURATION_ERROR", provider: "stability" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([[401, "AUTHENTICATION_FAILED"], [402, "INSUFFICIENT_CREDITS"], [403, "CONTENT_MODERATION"], [422, "INVALID_REQUEST"], [429, "RATE_LIMITED"], [500, "PROVIDER_UNAVAILABLE"]] as const)(
    "maps HTTP %i to %s", async (status, code) => {
      const provider = new StabilityProvider("test-key", jest.fn().mockResolvedValue(response({}, status)));
      await expect(provider.generateImage(execution)).rejects.toMatchObject({ code, provider: "stability" });
    },
  );

  it("rejects a response without image data", async () => {
    const provider = new StabilityProvider("test-key", jest.fn().mockResolvedValue(response({ finish_reason: "SUCCESS" })));
    await expect(provider.generateImage(execution)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("wraps network errors", async () => {
    const cause = new Error("connection reset");
    const provider = new StabilityProvider("secret", jest.fn().mockRejectedValue(cause));
    await expect(provider.generateImage(execution)).rejects.toMatchObject({ code: "REQUEST_FAILED", provider: "stability", cause });
  });
});
