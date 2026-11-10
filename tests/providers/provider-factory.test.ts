import { FalAIProvider } from "../../providers/fal-ai.provider";
import { HuggingFaceProvider } from "../../providers/huggingface.provider";
import { createAIProvider } from "../../providers/provider-factory";
import { CloudflareProvider } from "../../providers/cloudflare.provider";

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

  it("rejects an unsupported provider", () => {
    expect(() => createAIProvider("unknown")).toThrow(
      'Unsupported AI_PROVIDER "unknown"',
    );
  });
});
