import { FalAIProvider } from "../../providers/fal-ai.provider";
import { HuggingFaceProvider } from "../../providers/huggingface.provider";
import { createAIProvider, createAIProviders } from "../../providers/provider-factory";
import { CloudflareProvider } from "../../providers/cloudflare.provider";
import { PollinationsProvider } from "../../providers/pollinations.provider";
import { StabilityProvider } from "../../providers/stability.provider";

describe("createAIProvider", () => {
  it("defaults to fal", () => {
    expect(createAIProvider()).toBeInstanceOf(FalAIProvider);
  });

  it("selects fal when configured", () => {
    expect(createAIProvider("fal")).toBeInstanceOf(FalAIProvider);
  });

  it("selects Hugging Face when configured", () => {
    expect(createAIProvider("huggingface")).toBeInstanceOf(HuggingFaceProvider);
  });

  it("selects Cloudflare when configured", () => {
    expect(createAIProvider("cloudflare")).toBeInstanceOf(CloudflareProvider);
  });

  it("selects Pollinations when configured", () => {
    expect(createAIProvider("pollinations")).toBeInstanceOf(PollinationsProvider);
  });

  it("selects Stability when configured", () => {
    expect(createAIProvider("stability")).toBeInstanceOf(StabilityProvider);
  });

  it("rejects an unsupported provider", () => {
    expect(() => createAIProvider("unknown")).toThrow(
      'Unsupported AI_PROVIDER "unknown"',
    );
  });
});

describe("createAIProviders", () => {
  it("preserves the single-provider AI_PROVIDER configuration", () => {
    expect(createAIProviders({ AI_PROVIDER: "fal", FAL_KEY: "fal-secret" })).toEqual([
      expect.objectContaining({ name: "fal" }),
    ]);
  });

  it("creates each provider listed in AI_PROVIDERS", () => {
    const providers = createAIProviders({
      AI_PROVIDERS: "fal, cloudflare",
      FAL_KEY: "fal-secret",
      CLOUDFLARE_ACCOUNT_ID: "account",
      CLOUDFLARE_API_TOKEN: "cloudflare-secret",
    });

    expect(providers.map((provider) => provider.name)).toEqual(["fal", "cloudflare"]);
  });

  it("requires credentials for every enabled provider without printing credential values", () => {
    expect(() => createAIProviders({
      AI_PROVIDERS: "cloudflare",
      CLOUDFLARE_ACCOUNT_ID: "account",
    })).toThrow("Missing CLOUDFLARE_API_TOKEN required by configured provider \"cloudflare\"");
  });

  it("does not register unsupported providers", () => {
    expect(() => createAIProviders({
      AI_PROVIDERS: "replicate",
      REPLICATE_API_TOKEN: "replicate-secret",
    })).toThrow('Unsupported provider "replicate"');
  });
});
