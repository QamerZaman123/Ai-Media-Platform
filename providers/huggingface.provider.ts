import { InferenceClient } from "@huggingface/inference";
import {
  AIProviderError,
  type AIProvider,
  type ImageGenerationRequest,
  type ImageGenerationResult,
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
    request: ImageGenerationRequest,
  ): Promise<ImageGenerationResult> {
    if (request.model && request.model !== "stable-diffusion-3-medium") {
      throw new AIProviderError(
        this.name,
        "UNSUPPORTED_MODEL",
        `Hugging Face provider does not support model "${request.model}"`,
      );
    }
    if (request.parameters && Object.keys(request.parameters).length > 0) {
      throw new AIProviderError(
        this.name,
        "UNSUPPORTED_PARAMETER",
        "Hugging Face provider does not support generation parameters yet",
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
      const imageDataUrl = await client.textToImage(
        {
          provider: "hf-inference",
          model: HUGGINGFACE_IMAGE_MODEL,
          inputs: request.prompt,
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

      return { image: imageDataUrl, model: "stable-diffusion-3-medium" };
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
