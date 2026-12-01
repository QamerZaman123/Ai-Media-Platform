import { InferenceClient } from "@huggingface/inference";
import {
  AIProviderError,
  type AIProvider,
  type ImageGenerationResult,
  type ProviderExecutionRequest,
} from "./ai-provider.js";

export const HUGGINGFACE_IMAGE_MODEL =
  "stabilityai/stable-diffusion-3-medium-diffusers";

interface HuggingFaceClient {
  textToImage(
    args: { provider: "hf-inference"; model: string; inputs: string },
    options: { outputType: "dataUrl" },
  ) : Promise<string>;
}

export class HuggingFaceProvider implements AIProvider {
  readonly name = "huggingface";

  constructor(
    private readonly token: string | undefined = process.env.HF_TOKEN,
    private readonly client?: HuggingFaceClient,
  ) {}

  async generateImage(
    request: ProviderExecutionRequest,
  ): Promise<ImageGenerationResult> {
    if (!request.providerModelId.trim()) {
      throw new AIProviderError(
        this.name,
        "CONFIGURATION_ERROR",
        "Hugging Face provider model is not configured",
      );
    }

    if (!this.token) {
      throw new AIProviderError(
        this.name,
        "CONFIGURATION_ERROR",
        "Hugging Face credentials are not configured",
      );
    }

    try {
      const client =
        this.client ??
        (new InferenceClient(this.token) as unknown as HuggingFaceClient);
      const inputs = request.input.inputs;
      if (typeof inputs !== "string") {
        throw new AIProviderError(
          this.name,
          "INVALID_PROVIDER_INPUT",
          "Hugging Face provider input must include a string inputs field",
        );
      }
      const imageDataUrl = await client.textToImage(
        {
          provider: "hf-inference",
          model: request.providerModelId,
          inputs,
        },
        { outputType: "dataUrl" },
      );

      if (
        typeof imageDataUrl !== "string" ||
        !imageDataUrl.startsWith("data:image/")
      ) {
        throw new AIProviderError(
          this.name,
          "INVALID_RESPONSE",
          "Hugging Face returned no image data",
        );
      }

      return { image: imageDataUrl, model: request.providerModelId };
    } catch (error) {
      if (error instanceof AIProviderError) {
        throw error;
      }

      throw new AIProviderError(
        this.name,
        "REQUEST_FAILED",
        "Hugging Face image generation request failed",
        { cause: error },
      );
    }
  }
}
