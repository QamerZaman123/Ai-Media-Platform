import type {
  ImageGenerationRequest,
  ImageGenerationResult,
} from "../types/generation.types.js";

export type { ImageGenerationRequest, ImageGenerationResult } from "../types/generation.types.js";

export class AIProviderError extends Error {
  constructor(
    public readonly provider: string,
    public readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "AIProviderError";
  }
}

export interface AIProvider {
  readonly name: string;
  generateImage(
    request: ImageGenerationRequest,
  ): Promise<ImageGenerationResult>;
}
