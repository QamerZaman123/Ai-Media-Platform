import { writeFile } from "node:fs/promises";

import {
  AIProviderError,
  type AIProvider,
} from "./ai-provider.js";

import type {
  ImageGenerationRequest,
  ImageGenerationResult,
} from "../types/generation.types.js";

export const CLOUDFLARE_IMAGE_MODEL =
  "@cf/black-forest-labs/flux-1-schnell";

const PUBLIC_MODEL = "flux-1-schnell";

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
    request: ImageGenerationRequest,
  ): Promise<ImageGenerationResult> {
    
    if (!this.accountId?.trim() || !this.apiToken?.trim()) {
      throw new AIProviderError(
        this.name,
        "CONFIGURATION_ERROR",
        "Cloudflare credentials are not configured",
      );
    }

    if (request.model && request.model !== PUBLIC_MODEL) {
      throw new AIProviderError(
        this.name,
        "UNSUPPORTED_MODEL",
        `Cloudflare does not support model "${request.model}"`,
      );
    }

    const unsupportedParameters = Object.keys(request.parameters ?? {}).filter(
      (parameter) => parameter !== "steps",
    );
    if (unsupportedParameters.length > 0) {
      throw new AIProviderError(
        this.name,
        "UNSUPPORTED_PARAMETER",
        `Cloudflare does not support parameter "${unsupportedParameters[0]}"`,
      );
    }

    const steps = request.parameters?.steps;
    if (
      steps !== undefined &&
      (typeof steps !== "number" || !Number.isInteger(steps) || steps < 1 || steps > 8)
    ) {
      throw new AIProviderError(
        this.name,
        "INVALID_PARAMETER",
        "parameters.steps must be an integer from 1 to 8",
      );
    }

    const body: { prompt: string; steps?: number } = { prompt: request.prompt };
    if (typeof steps === "number") body.steps = steps;

    try {
      const response = await this.fetchImpl(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(this.accountId)}/ai/run/${CLOUDFLARE_IMAGE_MODEL}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        },
      );

      if (!response.ok) {
        throw new AIProviderError(
          this.name,
          "REQUEST_FAILED",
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

      return { image, model: PUBLIC_MODEL };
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
