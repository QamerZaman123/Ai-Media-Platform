import GenerationModel from "./generation.model.js";
import {
  AIProviderError,
  type AIProvider,
  type ImageGenerationResult,
} from "../../providers/ai-provider.js";
import type { ImageGenerationRequest } from "../../types/generation.types.js";
import {
  ModelRegistryError,
  ModelRegistryService,
} from "../model-registry/model-registry.service.js";
import {
  ParameterValidationService,
  type ParameterValidationIssue,
} from "../model-registry/parameter-validation.service.js";
import {
  ProviderParameterMappingService,
} from "../model-registry/provider-parameter-mapping.service.js";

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

export class GenerationValidationError extends Error {
  readonly code = "INVALID_GENERATION_INPUT";

  constructor(public readonly issues: ParameterValidationIssue[]) {
    super("Generation input validation failed");
    this.name = "GenerationValidationError";
  }
}

export class GenerationProviderSelectionError extends Error {
  readonly code = "PROVIDER_NOT_CONFIGURED";

  constructor(provider: string) {
    super(`Provider "${provider}" is not configured for this application`);
    this.name = "GenerationProviderSelectionError";
  }
}

export class GenerationService {
  private readonly providers: Map<string, AIProvider>;

  constructor(
    providers: AIProvider | AIProvider[],
    private readonly modelRegistry = new ModelRegistryService(),
    private readonly parameterValidator = new ParameterValidationService(),
    private readonly parameterMapper = new ProviderParameterMappingService(),
  ) {
    const providerList = Array.isArray(providers) ? providers : [providers];
    this.providers = new Map(providerList.map((provider) => [provider.name, provider]));
    if (this.providers.size === 0) {
      throw new Error("GenerationService requires at least one configured provider");
    }
  }

  async createGenerationRequest(request: ImageGenerationRequest) {
    let selectedProvider: AIProvider;
    let selected: Awaited<ReturnType<ModelRegistryService["getModelWithProvider"]>>;

    if (request.provider) {
      const provider = this.providers.get(request.provider.trim().toLowerCase());
      if (!provider) throw new GenerationProviderSelectionError(request.provider);
      selectedProvider = provider;
      selected = request.model
        ? await this.modelRegistry.getModelWithProvider(request.model, provider.name)
        : await this.modelRegistry.getOnlyModelWithProvider(provider.name);
    } else if (!request.model && this.providers.size === 1) {
      selectedProvider = this.providers.values().next().value as AIProvider;
      selected = await this.modelRegistry.getOnlyModelWithProvider(selectedProvider.name);
    } else if (!request.model) {
      throw new ModelRegistryError(
        "MODEL_SELECTION_REQUIRED",
        "Specify both a model and provider when multiple providers are configured",
      );
    } else if (this.providers.size === 1) {
      selectedProvider = this.providers.values().next().value as AIProvider;
      selected = await this.modelRegistry.getModelWithProvider(request.model, selectedProvider.name);
    } else {
      const candidates = await this.modelRegistry.getModelWithConfiguredProviders(
        request.model,
        [...this.providers.keys()],
      );
      const providerPriority = new Map(
        [...this.providers.keys()].map((name, index) => [name, index]),
      );
      const candidate = candidates
        .filter((item) => providerPriority.has(item.providerModel.provider.trim().toLowerCase()))
        .sort((left, right) =>
          (providerPriority.get(left.providerModel.provider.trim().toLowerCase()) ?? Number.MAX_SAFE_INTEGER) -
          (providerPriority.get(right.providerModel.provider.trim().toLowerCase()) ?? Number.MAX_SAFE_INTEGER),
        )[0];
      if (!candidate) {
        throw new ModelRegistryError(
          "PROVIDER_IMPLEMENTATION_NOT_FOUND",
          `No configured provider has an active implementation for model "${request.model}"`,
        );
      }
      selected = candidate;
      const provider = this.providers.get(candidate.providerModel.provider.trim().toLowerCase());
      if (!provider) throw new GenerationProviderSelectionError(candidate.providerModel.provider);
      selectedProvider = provider;
    }

    const validation = this.parameterValidator.validateAndNormalize(
      selected.model.parameters,
      request.parameters ?? {},
      request.prompt,
    );
    if (!validation.valid) throw new GenerationValidationError(validation.errors);

    const providerInput = this.parameterMapper.mapParameters(validation, {
      parameterMapping: selected.providerModel.parameterMapping,
      transformations: selected.providerModel.transformations,
    });

    const generation = await GenerationModel.create({
      prompt: validation.prompt,
      modelId: selected.model.slug,
      status: "processing",
      provider: selectedProvider.name,
    });

    let result: ImageGenerationResult;
    try {
      result = await selectedProvider.generateImage({
        providerModelId: selected.providerModel.providerModelId,
        input: providerInput,
      });
    } catch (error) {
      const providerError =
        error instanceof AIProviderError
          ? error
          : new AIProviderError(
              selectedProvider.name,
              "REQUEST_FAILED",
              "Image generation provider request failed",
              { cause: error },
            );

      // Do not log causes or request details; SDK errors may include sensitive headers.
      console.error("Image generation provider request failed", {
        provider: providerError.provider,
        code: providerError.code,
        message: providerError.message,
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
    await generation.save();

    return generation;
  }
}
