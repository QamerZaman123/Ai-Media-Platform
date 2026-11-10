import type { AIProvider } from "./ai-provider.js";
import { FalAIProvider } from "./fal-ai.provider.js";
import { HuggingFaceProvider } from "./huggingface.provider.js";
import { CloudflareProvider } from "./cloudflare.provider.js";

export type AIProviderName = "fal" | "huggingface" | "cloudflare";

export function createAIProvider(
  configuredProvider: string | undefined = process.env.AI_PROVIDER,
): AIProvider {
  const providerName = configuredProvider?.trim().toLowerCase() || "fal";

  switch (providerName) {
    case "fal":
      return new FalAIProvider();
    case "huggingface":
      return new HuggingFaceProvider();
    case "cloudflare":
      return new CloudflareProvider();
    default:
      throw new Error(
        `Unsupported AI_PROVIDER "${providerName}". Use "fal", "huggingface", or "cloudflare".`,
      );
  }
}
