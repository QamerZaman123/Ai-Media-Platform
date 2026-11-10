import GenerationModel from "./generation.model.js";

import {
  AIProviderError,
  type AIProvider,
  type ImageGenerationResult,
} from "../../providers/ai-provider.js";

import type { ImageGenerationRequest } from "../../types/generation.types.js";

export class GenerationProviderError extends Error {
  readonly provider: string;
  readonly code: string;

  constructor(
    public readonly generationId: string,
    providerError: AIProviderError,
  ) {
    super(providerError.message, { cause: providerError });
    this.name = "GenerationProviderError";
    this.provider = providerError.provider;
    this.code = providerError.code;
  }
}

export class GenerationService {
  constructor(private readonly provider: AIProvider) {}

  async createGenerationRequest(request: ImageGenerationRequest) {

    const generation = await GenerationModel.create({
      prompt: request.prompt.trim(),
      ...(request.model ? { modelId: request.model } : {}),
      status: "processing",
      provider: this.provider.name,
    });

    let result: ImageGenerationResult;
    
    try {
      result = await this.provider.generateImage({
        ...request,
        prompt: generation.prompt,
      });
    } catch (error) {
      const providerError =
        error instanceof AIProviderError
          ? error
          : new AIProviderError(
              this.provider.name,
              "REQUEST_FAILED",
              "Image generation provider request failed",
              { cause: error },
            );

      console.error("Image generation provider request failed", {
        provider: providerError.provider,
        code: providerError.code,
        cause: providerError.cause,
      });

      generation.status = "failed";
      generation.error = `${providerError.code}: ${providerError.message}`;
      await generation.save();
      throw new GenerationProviderError(
        generation._id.toString(),
        providerError,
      );
    }

    generation.status = "succeeded";
    generation.image = result.image;
    generation.modelId = result.model;
    await generation.save();

    return generation;
  }
}
