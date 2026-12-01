import { writeFile } from "node:fs/promises";
import { AIProviderError, type AIProvider } from "./ai-provider.js";
import type {
  ImageGenerationResult,
  ProviderExecutionRequest,
} from "../types/generation.types.js";

const STABILITY_IMAGE_ENDPOINT =
  "https://api.stability.ai/v2beta/stable-image/generate";
type FetchLike = typeof fetch;

function readBase64Image(response: unknown): string | undefined {
  if (
    typeof response !== "object" ||
    response === null ||
    !("image" in response)
  ) {
    return undefined;
  }

  return typeof response.image === "string" && response.image.trim()
    ? response.image
    : undefined;
}

function errorForStatus(status: number): { code: string; message: string } {
  if (status === 401) {
    return {
      code: "AUTHENTICATION_FAILED",
      message: "Stability rejected the API key (HTTP 401)",
    };
  }
  if (status === 402) {
    return {
      code: "INSUFFICIENT_CREDITS",
      message: "Stability reports insufficient credits (HTTP 402)",
    };
  }
  if (status === 403) {
    return {
      code: "CONTENT_MODERATION",
      message: "Stability rejected the request during content moderation (HTTP 403)",
    };
  }
  if (status === 400 || status === 422) {
    return {
      code: "INVALID_REQUEST",
      message: `Stability rejected the generation request (HTTP ${status})`,
    };
  }
  if (status === 413) {
    return {
      code: "REQUEST_TOO_LARGE",
      message: "Stability rejected the request as too large (HTTP 413)",
    };
  }
  if (status === 429) {
    return {
      code: "RATE_LIMITED",
      message: "Stability rate limit exceeded (HTTP 429)",
    };
  }
  if (status >= 500) {
    return {
      code: "PROVIDER_UNAVAILABLE",
      message: `Stability service failed with HTTP ${status}`,
    };
  }
  return {
    code: "REQUEST_FAILED",
    message: `Stability image generation failed with HTTP ${status}`,
  };
}

export class StabilityProvider implements AIProvider {
  readonly name = "stability";

  constructor(
    private readonly apiKey: string | undefined = process.env.STABILITY_API_KEY,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  async generateImage(
    request: ProviderExecutionRequest,
  ): Promise<ImageGenerationResult> {
    if (!this.apiKey?.trim()) {
      throw new AIProviderError(
        this.name,
        "CONFIGURATION_ERROR",
        "Stability API key is not configured",
      );
    }
    if (!request.providerModelId.trim()) {
      throw new AIProviderError(
        this.name,
        "CONFIGURATION_ERROR",
        "Stability provider model is not configured",
      );
    }
    if (
      typeof request.input !== "object" ||
      request.input === null ||
      Array.isArray(request.input) ||
      typeof request.input.prompt !== "string" ||
      Object.hasOwn(request.input, "output_format")
    ) {
      throw new AIProviderError(
        this.name,
        "INVALID_PROVIDER_INPUT",
        "Stability provider input must contain a prompt and cannot override output_format",
      );
    }

    const formData = new FormData();
    for (const [field, value] of Object.entries(request.input)) {
      if (
        typeof value !== "string" &&
        typeof value !== "number" &&
        typeof value !== "boolean"
      ) {
        throw new AIProviderError(
          this.name,
          "INVALID_PROVIDER_INPUT",
          `Stability provider input field "${field}" must be a primitive value`,
        );
      }
      formData.append(field, String(value));
    }
    formData.append("output_format", "jpeg");

    try {
      const response = await this.fetchImpl(
        `${STABILITY_IMAGE_ENDPOINT}/${encodeURIComponent(request.providerModelId)}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            Accept: "application/json",
          },
          body: formData,
          signal: AbortSignal.timeout(120_000),
        },
      );

      if (!response.ok) {
        const providerError = errorForStatus(response.status);
        throw new AIProviderError(
          this.name,
          providerError.code,
          providerError.message,
        );
      }

      let responseBody: unknown;
      try {
        responseBody = await response.json();
      } catch {
        throw new AIProviderError(
          this.name,
          "INVALID_RESPONSE",
          "Stability returned an unreadable JSON response",
        );
      }

      const image = readBase64Image(responseBody);
      if (!image) {
        throw new AIProviderError(
          this.name,
          "INVALID_RESPONSE",
          "Stability returned no Base64 image",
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
        "Stability image generation request failed",
        { cause: error },
      );
    }
  }
}
