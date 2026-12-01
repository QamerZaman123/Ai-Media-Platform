import { writeFile } from "node:fs/promises";

import {
  AIProviderError,
  type AIProvider,
} from "./ai-provider.js";

import type {
  ImageGenerationResult,
  ProviderExecutionRequest,
} from "../types/generation.types.js";

export const CLOUDFLARE_IMAGE_MODEL =
  "@cf/black-forest-labs/flux-1-schnell";

type FetchLike = typeof fetch;

function readImage(response: unknown): string | undefined {
  if (typeof response !== "object" || response === null || !("result" in response)) {
    return undefined;
  }

  const result: unknown = response.result;

  if (typeof result !== "object" || result === null || !("image" in result)) {
    return undefined;
  }
  
  return typeof result.image === "string" && result.image.trim()
    ? result.image
    : undefined;
}

export class CloudflareProvider implements AIProvider {
  readonly name = "cloudflare";

  constructor(
    private readonly accountId: string | undefined = process.env.CLOUDFLARE_ACCOUNT_ID,
    private readonly apiToken: string | undefined = process.env.CLOUDFLARE_API_TOKEN,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  async generateImage(
    request: ProviderExecutionRequest,
  ): Promise<ImageGenerationResult> {
    
    if (!this.accountId?.trim() || !this.apiToken?.trim()) {
      throw new AIProviderError(
        this.name,
        "CONFIGURATION_ERROR",
        "Cloudflare credentials are not configured",
      );
    }

    if (!request.providerModelId.trim()) {
      throw new AIProviderError(
        this.name,
        "CONFIGURATION_ERROR",
        "Cloudflare provider model is not configured",
      );
    }

    if (
      typeof request.input !== "object" ||
      request.input === null ||
      Array.isArray(request.input)
    ) {
      throw new AIProviderError(
        this.name,
        "INVALID_PROVIDER_INPUT",
        "Cloudflare provider input must be an object",
      );
    }

    const modelPath = request.providerModelId
      .split("/")
      .map((segment) => encodeURIComponent(segment))
      .join("/");

    try {
      const response = await this.fetchImpl(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(this.accountId)}/ai/run/${modelPath}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(request.input),
        },
      );

      if (!response.ok) {
        const code =
          response.status === 401 || response.status === 403
            ? "AUTHENTICATION_FAILED"
            : response.status === 429
              ? "RATE_LIMITED"
              : response.status >= 500
                ? "PROVIDER_UNAVAILABLE"
                : "REQUEST_FAILED";
        throw new AIProviderError(
          this.name,
          code,
          `Cloudflare image generation failed with HTTP ${response.status}`,
        );
      }

      const image = readImage(await response.json());
      if (!image) {
        throw new AIProviderError(
          this.name,
          "INVALID_RESPONSE",
          "Cloudflare returned no Base64 image",
        );
      }

      try {
        await writeFile("generated_image.jpg", Buffer.from(image, "base64"));
        console.log("Generated image saved to generated_image.jpg");
      } catch (error) {
        console.warn("Could not save the local generated image preview", error);
      }

      return { image, model: request.providerModelId };
    } catch (error) {
      if (error instanceof AIProviderError) throw error;
      throw new AIProviderError(
        this.name,
        "REQUEST_FAILED",
        "Cloudflare image generation request failed",
        { cause: error },
      );
    }
  }
}
