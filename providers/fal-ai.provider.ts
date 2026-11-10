import { fal } from "@fal-ai/client";
import {
  AIProviderError,
  type AIProvider,
  type ImageGenerationRequest,
  type ImageGenerationResult,
} from "./ai-provider.js";

export const FAL_IMAGE_MODEL = "fal-ai/flux/schnell";

interface FalClient {
  config(options: { credentials: string }): void;
  subscribe(
    endpointId: string,
    options: { input: { prompt: string }; logs?: boolean },
  ): Promise<unknown>;
}

function readImageUrl(response: unknown): string | undefined {
  if (typeof response !== "object" || response === null || !("data" in response)) {
    return undefined;
  }

  const data: unknown = response.data;
  if (typeof data !== "object" || data === null || !("images" in data)) {
    return undefined;
  }

  const images: unknown = data.images;
  if (!Array.isArray(images) || images.length === 0) {
    return undefined;
  }

  const firstImage: unknown = images[0];
  if (
    typeof firstImage !== "object" ||
    firstImage === null ||
    !("url" in firstImage) ||
    typeof firstImage.url !== "string" ||
    firstImage.url.trim().length === 0
  ) {
    return undefined;
  }

  return firstImage.url;
}

export class FalAIProvider implements AIProvider {
  readonly name = "fal";

  constructor(
    private readonly apiKey: string | undefined = process.env.FAL_KEY,
    private readonly client: FalClient = fal as unknown as FalClient,
  ) {}

  async generateImage(
    request: ImageGenerationRequest,
  ): Promise<ImageGenerationResult> {
    if (request.model && request.model !== "flux-1-schnell") {
      throw new AIProviderError(
        this.name,
        "UNSUPPORTED_MODEL",
        `fal.ai provider does not support model "${request.model}"`,
      );
    }
    if (request.parameters && Object.keys(request.parameters).length > 0) {
      throw new AIProviderError(
        this.name,
        "UNSUPPORTED_PARAMETER",
        "fal.ai provider does not support generation parameters yet",
      );
    }

    if (!this.apiKey) {
      throw new AIProviderError(
        this.name,
        "CONFIGURATION_ERROR",
        "fal.ai credentials are not configured",
      );
    }

    try {
      this.client.config({ credentials: this.apiKey });

      const response = await this.client.subscribe(FAL_IMAGE_MODEL, {
        input: { prompt: request.prompt },
        logs: false,
      });
      const imageUrl = readImageUrl(response);

      if (!imageUrl) {
        throw new AIProviderError(
          this.name,
          "INVALID_RESPONSE",
          "fal.ai returned no image URL",
        );
      }

      return { image: imageUrl, model: "flux-1-schnell" };
    } catch (error) {
      if (error instanceof AIProviderError) {
        throw error;
      }

      throw new AIProviderError(
        this.name,
        "REQUEST_FAILED",
        "fal.ai image generation request failed",
        { cause: error },
      );
    }
  }
}
