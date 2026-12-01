import type { AIProvider } from "./ai-provider.js";
import { FalAIProvider } from "./fal-ai.provider.js";
import { HuggingFaceProvider } from "./huggingface.provider.js";
import { CloudflareProvider } from "./cloudflare.provider.js";
import { PollinationsProvider } from "./pollinations.provider.js";
import { StabilityProvider } from "./stability.provider.js";

export type AIProviderName = "fal" | "huggingface" | "cloudflare" | "pollinations" | "stability";

const PROVIDER_NAMES: AIProviderName[] = [
  "fal",
  "huggingface",
  "cloudflare",
  "pollinations",
  "stability",
];

/** Creates the runtime-enabled providers. AI_PROVIDERS takes precedence over legacy AI_PROVIDER. */
export function createAIProviders(
  environment: NodeJS.ProcessEnv = process.env,
): AIProvider[] {
  const configured = environment.AI_PROVIDERS;
  const names = configured !== undefined
    ? configured.split(",").map((name) => name.trim().toLowerCase()).filter(Boolean)
    : [(environment.AI_PROVIDER?.trim().toLowerCase() || "fal")];

  if (names.length === 0) {
    throw new Error("AI_PROVIDERS must contain at least one provider name");
  }

  const uniqueNames = [...new Set(names)];
  return uniqueNames.map((name) => createConfiguredProvider(name, environment));
}

function createConfiguredProvider(
  providerName: string,
  environment: NodeJS.ProcessEnv,
): AIProvider {
  const requireValue = (key: string): string => {
    const value = environment[key]?.trim();
    if (!value) {
      throw new Error(`Missing ${key} required by configured provider "${providerName}"`);
    }
    return value;
  };

  switch (providerName) {
    case "fal":
      return new FalAIProvider(requireValue("FAL_KEY"));
    case "huggingface":
      return new HuggingFaceProvider(requireValue("HF_TOKEN"));
    case "cloudflare":
      return new CloudflareProvider(
        requireValue("CLOUDFLARE_ACCOUNT_ID"),
        requireValue("CLOUDFLARE_API_TOKEN"),
      );
    case "pollinations":
      return new PollinationsProvider(requireValue("POLLINATIONS_API_KEY"));
    case "stability":
      return new StabilityProvider(requireValue("STABILITY_API_KEY"));
    default:
      throw new Error(
        `Unsupported provider "${providerName}". Use ${PROVIDER_NAMES.map((name) => `"${name}"`).join(", ")}.`,
      );
  }
}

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
    case "pollinations":
      return new PollinationsProvider();
    case "stability":
      return new StabilityProvider();
    default:
      throw new Error(
        `Unsupported AI_PROVIDER "${providerName}". Use "fal", "huggingface", "cloudflare", "pollinations", or "stability".`,
      );
  }
}
