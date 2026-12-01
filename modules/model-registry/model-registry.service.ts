import type { Types } from "mongoose";

import ModelRegistryModel, {
  type ModelDefinition,
  type ModelModality,
  type ModelParameter,
} from "./model.model.js";

import ProviderModel, {
  type ProviderModelDefinition,
} from "./provider-model.model.js";

export type ModelRegistryErrorCode =
  | "MODEL_NOT_FOUND"
  | "PROVIDER_IMPLEMENTATION_NOT_FOUND"
  | "MODEL_SELECTION_REQUIRED"
  | "DATABASE_ERROR";

export class ModelRegistryError extends Error {
  constructor(
    public readonly code: ModelRegistryErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "ModelRegistryError";
  }
}

export type ModelRegistryRecord = ModelDefinition & {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

export type ProviderModelRecord = ProviderModelDefinition & {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

export interface ListActiveModelsOptions {
  modality?: ModelModality;
  capability?: string;
}

export interface ModelWithProvider {
  model: ModelRegistryRecord;
  providerModel: ProviderModelRecord;
}

export class ModelRegistryService {
  async getModelBySlug(slug: string): Promise<ModelRegistryRecord> {
    try {
      const model = await ModelRegistryModel.findOne({
        slug: slug.trim().toLowerCase(),
        isActive: true,
      })
        .lean<ModelRegistryRecord>()
        .exec();

      if (!model) {
        throw new ModelRegistryError(
          "MODEL_NOT_FOUND",
          `Active model "${slug}" was not found`,
        );
      }

      return model;
    } catch (error) {
      if (error instanceof ModelRegistryError) throw error;
      throw this.databaseError("find model by slug", error);
    }
  }

  async getModelWithProvider(
    slug: string,
    provider: string,
  ): Promise<ModelWithProvider> {
    const model = await this.getModelBySlug(slug);

    try {
      const providerModel = await ProviderModel.findOne({
        model: model._id,
        provider: provider.trim().toLowerCase(),
        isActive: true,
      })
        .lean<ProviderModelRecord>()
        .exec();

      if (!providerModel) {
        throw new ModelRegistryError(
          "PROVIDER_IMPLEMENTATION_NOT_FOUND",
          `Active provider implementation for model "${slug}" and provider "${provider}" was not found`,
        );
      }

      return { model, providerModel };
    } catch (error) {
      if (error instanceof ModelRegistryError) throw error;
      throw this.databaseError("find provider implementation", error);
    }
  }

  async getModelWithConfiguredProviders(
    slug: string,
    providers: string[],
  ): Promise<ModelWithProvider[]> {
    const model = await this.getModelBySlug(slug);
    const configuredProviders = [...new Set(
      providers.map((provider) => provider.trim().toLowerCase()).filter(Boolean),
    )];

    if (configuredProviders.length === 0) {
      throw new ModelRegistryError(
        "PROVIDER_IMPLEMENTATION_NOT_FOUND",
        "No providers are configured at runtime",
      );
    }

    try {
      const providerModels = await ProviderModel.find({
        model: model._id,
        provider: { $in: configuredProviders },
        isActive: true,
      })
        .lean<ProviderModelRecord[]>()
        .exec();

      if (providerModels.length === 0) {
        throw new ModelRegistryError(
          "PROVIDER_IMPLEMENTATION_NOT_FOUND",
          `No configured provider has an active implementation for model "${slug}"`,
        );
      }

      return providerModels.map((providerModel) => ({ model, providerModel }));
    } catch (error) {
      if (error instanceof ModelRegistryError) throw error;
      throw this.databaseError("find configured provider implementations", error);
    }
  }

  async getOnlyModelWithProvider(provider: string): Promise<ModelWithProvider> {
    try {
      const providerModels = await ProviderModel.find({
        provider: provider.trim().toLowerCase(),
        isActive: true,
      })
        .lean<ProviderModelRecord[]>()
        .exec();

      if (providerModels.length === 0) {
        throw new ModelRegistryError(
          "PROVIDER_IMPLEMENTATION_NOT_FOUND",
          `No active model is configured for provider "${provider}"`,
        );
      }
      if (providerModels.length > 1) {
        throw new ModelRegistryError(
          "MODEL_SELECTION_REQUIRED",
          `Provider "${provider}" has multiple active models; specify a model slug`,
        );
      }

      const providerModel = providerModels[0];
      if (!providerModel) {
        throw new ModelRegistryError(
          "PROVIDER_IMPLEMENTATION_NOT_FOUND",
          `No active model is configured for provider "${provider}"`,
        );
      }

      const model = await ModelRegistryModel.findOne({
        _id: providerModel.model,
        isActive: true,
      })
        .lean<ModelRegistryRecord>()
        .exec();

      if (!model) {
        throw new ModelRegistryError(
          "MODEL_NOT_FOUND",
          "The active provider implementation references no active model",
        );
      }

      return { model, providerModel };
    } catch (error) {
      if (error instanceof ModelRegistryError) throw error;
      throw this.databaseError("find the provider's active model", error);
    }
  }

  async listActiveModels(
    options: ListActiveModelsOptions = {},
  ): Promise<ModelRegistryRecord[]> {
    const filter: {
      isActive: true;
      modality?: ModelModality;
      capabilities?: string;
    } = { isActive: true };

    if (options.modality) filter.modality = options.modality;
    if (options.capability) filter.capabilities = options.capability.trim();

    try {
      return await ModelRegistryModel.find(filter)
        .lean<ModelRegistryRecord[]>()
        .exec();
    } catch (error) {
      throw this.databaseError("list active models", error);
    }
  }

  async getModelParameters(slug: string): Promise<ModelParameter[]> {
    const model = await this.getModelBySlug(slug);
    return model.parameters;
  }

  private databaseError(operation: string, cause: unknown): ModelRegistryError {
    return new ModelRegistryError(
      "DATABASE_ERROR",
      `Unable to ${operation}`,
      { cause },
    );
  }
}
