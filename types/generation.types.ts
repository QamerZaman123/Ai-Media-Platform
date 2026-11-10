export interface ImageGenerationRequest {
  prompt: string;
  model?: string;
  parameters?: Record<string, unknown>;
}

export interface ImageGenerationResult {
  /** A remote image URL or an image payload, depending on the provider. */
  image: string;
  /** The normalized model name returned by the provider. */
  model: string;
}
