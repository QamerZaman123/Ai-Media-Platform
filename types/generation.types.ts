export interface ImageGenerationRequest {
  prompt: string;
  model?: string;
  provider?: string;
  parameters?: Record<string, unknown>;
}

/** Provider-specific fields produced by Provider Parameter Mapping. */
export interface ProviderExecutionRequest {
  providerModelId: string;
  input: Record<string, unknown>;
}

export interface ImageGenerationResult {
  /** A remote image URL or an image payload, depending on the provider. */
  image: string;
  /** The normalized model name returned by the provider. */
  model: string;
}
