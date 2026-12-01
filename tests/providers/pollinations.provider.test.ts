jest.mock("node:fs/promises", () => ({
  writeFile: jest.fn().mockResolvedValue(undefined),
}));

import { PollinationsProvider } from "../../providers/pollinations.provider";

const ENDPOINT = "https://gen.pollinations.ai/v1/images/generations";
const execution = {
  providerModelId: "flux",
  input: { prompt: "A cat astronaut", size: "512x512", seed: 123 },
};

function response(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: jest.fn().mockResolvedValue(body) };
}

describe("PollinationsProvider", () => {
  it("sends mapped provider input and normalizes the Base64 result", async () => {
    const fetchMock = jest.fn().mockResolvedValue(response({ data: [{ b64_json: "aW1hZ2U=" }] }));
    const provider = new PollinationsProvider("test-key", fetchMock);

    await expect(provider.generateImage(execution)).resolves.toEqual({ image: "aW1hZ2U=", model: "flux" });
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(ENDPOINT);
    expect(options.method).toBe("POST");
    expect(options.headers).toEqual({ Authorization: "Bearer test-key", "Content-Type": "application/json" });
    expect(JSON.parse(options.body as string)).toEqual({ ...execution.input, model: "flux", response_format: "b64_json" });
  });

  it("does not make a request without a configured key", async () => {
    const fetchMock = jest.fn();
    await expect(new PollinationsProvider("", fetchMock).generateImage(execution)).rejects.toMatchObject({ code: "CONFIGURATION_ERROR" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([[401, "AUTHENTICATION_FAILED"], [402, "PAYMENT_REQUIRED"], [403, "AUTHENTICATION_FAILED"]] as const)(
    "maps HTTP %i errors", async (status, code) => {
      const provider = new PollinationsProvider("test-key", jest.fn().mockResolvedValue(response({}, status)));
      await expect(provider.generateImage(execution)).rejects.toMatchObject({ code, provider: "pollinations" });
    },
  );

  it("rejects a successful response without a Base64 image", async () => {
    const provider = new PollinationsProvider("test-key", jest.fn().mockResolvedValue(response({ data: [{ url: "https://example.com/image.jpg" }] })));
    await expect(provider.generateImage(execution)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("wraps network errors", async () => {
    const cause = new Error("connection reset");
    const provider = new PollinationsProvider("secret", jest.fn().mockRejectedValue(cause));
    await expect(provider.generateImage(execution)).rejects.toMatchObject({ code: "REQUEST_FAILED", provider: "pollinations", cause });
  });
});
