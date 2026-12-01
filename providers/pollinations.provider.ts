import { writeFile } from "node:fs/promises";

import {
  AIProviderError,
  type AIProvider,
} from "./ai-provider.js";

import type {
  ImageGenerationResult,
  ProviderExecutionRequest,
} from "../types/generation.types.js";

const POLLINATIONS_IMAGE_ENDPOINT =
  "https://gen.pollinations.ai/v1/images/generations";
type FetchLike = typeof fetch;

function readBase64Image(response: unknown): string | undefined {
  if (typeof response !== "object" || response === null || !("data" in response)) {
    return undefined;
  }

  const data: unknown = response.data;
  if (!Array.isArray(data) || data.length === 0) return undefined;

  const firstImage: unknown = data[0];
  if (
    typeof firstImage !== "object" ||
    firstImage === null ||
    !("b64_json" in firstImage)
  ) {
    return undefined;
  }

  return typeof firstImage.b64_json === "string" &&
    firstImage.b64_json.trim().length > 0
    ? firstImage.b64_json
    : undefined;
}

export class PollinationsProvider implements AIProvider {
  readonly name = "pollinations";

  constructor(
    private readonly apiKey: string | undefined = process.env.POLLINATIONS_API_KEY,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  async generateImage(
    request: ProviderExecutionRequest,
  ): Promise<ImageGenerationResult> {
    if (!this.apiKey?.trim()) {
      throw new AIProviderError(
        this.name,
        "CONFIGURATION_ERROR",
        "Pollinations API key is not configured",
      );
    }

    if (!request.providerModelId.trim()) {
      throw new AIProviderError(
        this.name,
        "CONFIGURATION_ERROR",
        "Pollinations provider model is not configured",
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
        "Pollinations provider input must be an object",
      );
    }

    const body = {
      ...request.input,
      model: request.providerModelId,
      response_format: "b64_json",
    };

    try {
      const response = await this.fetchImpl(POLLINATIONS_IMAGE_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const code =
          response.status === 401 || response.status === 403
            ? "AUTHENTICATION_FAILED"
            : response.status === 402
              ? "PAYMENT_REQUIRED"
              : "REQUEST_FAILED";
        throw new AIProviderError(
          this.name,
          code,
          `Pollinations image generation failed with HTTP ${response.status}`,
        );
      }

      const image = readBase64Image(await response.json());
      if (!image) {
        throw new AIProviderError(
          this.name,
          "INVALID_RESPONSE",
          "Pollinations returned no Base64 image",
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
        "Pollinations image generation request failed",
        { cause: error },
      );
    }
  }
}
