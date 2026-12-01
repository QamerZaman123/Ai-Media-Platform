import type {
  ModelDefinition,
  ModelParameter,
} from "../model.model.js";

import type {
  ProviderModelDefinition,
  ProviderParameterMapping,
} from "../provider-model.model.js";

import ModelRegistryModel from "../model.model.js";
import ProviderModel from "../provider-model.model.js";

type SeededModel = Omit<ModelDefinition, "isActive"> & { isActive?: boolean };
type SeededProviderModel = Omit<ProviderModelDefinition, "model"> & {
  modelSlug: string;
};

interface ModelSeedEntry {
  model: SeededModel;
  providerModels: SeededProviderModel[];
  previousSlugs?: string[];
}

const noParameters: ModelParameter[] = [];

const sharedFluxProviderMappings: ProviderParameterMapping[] = [
  { publicParameter: "prompt", providerField: "prompt" },
];

export const modelRegistrySeed: ModelSeedEntry[] = [
  {
    model: {
      name: "FLUX.1 Schnell",
      slug: "flux-1-schnell",
      description: "Text-to-image model exposed through compatible providers.",
      modality: "image",
      capabilities: ["text-to-image"],
      // Only parameters common to every registered implementation are public.
      parameters: noParameters,
      isActive: true,
    },
    providerModels: [
      {
        modelSlug: "flux-1-schnell",
        provider: "fal",
        providerModelId: "fal-ai/flux/schnell",
        parameterMapping: sharedFluxProviderMappings,
        transformations: [],
        isActive: true,
      },
      {
        modelSlug: "flux-1-schnell",
        provider: "cloudflare",
        providerModelId: "@cf/black-forest-labs/flux-1-schnell",
        parameterMapping: sharedFluxProviderMappings,
        transformations: [],
        isActive: true,
      },
    ],
    previousSlugs: ["flux-schnell"],
  },
  {
    model: {
      name: "Stable Diffusion 3 Medium",
      slug: "stable-diffusion-3-medium",
      description: "Text-to-image model exposed through Hugging Face Inference.",
      modality: "image",
      capabilities: ["text-to-image"],
      parameters: noParameters,
      isActive: true,
    },
    providerModels: [
      {
        modelSlug: "stable-diffusion-3-medium",
        provider: "huggingface",
        providerModelId: "stabilityai/stable-diffusion-3-medium-diffusers",
        parameterMapping: [
          { publicParameter: "prompt", providerField: "inputs" },
        ],
        transformations: [],
        isActive: true,
      },
    ],
  },
  {
    model: {
      name: "FLUX",
      slug: "flux",
      description: "Text-to-image model from the FLUX model family.",
      modality: "image",
      capabilities: ["text-to-image"],
      parameters: [
        {
          name: "width",
          type: "integer",
          description: "Image width in pixels; provide together with height.",
          required: false,
          constraints: { min: 1, max: Number.MAX_SAFE_INTEGER },
        },
        {
          name: "height",
          type: "integer",
          description: "Image height in pixels; provide together with width.",
          required: false,
          constraints: { min: 1, max: Number.MAX_SAFE_INTEGER },
        },
        {
          name: "seed",
          type: "integer",
          description: "Random seed; -1 allows provider-selected randomness.",
          required: false,
          constraints: { min: -1, max: 2_147_483_647 },
        },
      ],
      isActive: true,
    },
    providerModels: [
      {
        modelSlug: "flux",
        provider: "pollinations",
        providerModelId: "flux",
        parameterMapping: [
          { publicParameter: "prompt", providerField: "prompt" },
          { publicParameter: "seed", providerField: "seed" },
        ],
        transformations: [
          {
            operation: "combine_fields",
            inputParameters: ["width", "height"],
            outputField: "size",
          },
        ],
        isActive: true,
      },
    ],
  },
  {
    model: {
      name: "Stable Image Core",
      slug: "stable-image-core",
      description: "Text-to-image model exposed through Stability AI.",
      modality: "image",
      capabilities: ["text-to-image"],
      parameters: [
        {
          name: "width",
          type: "integer",
          description:
            "Image width in pixels; provide with height and use a supported aspect ratio.",
          required: false,
          constraints: { min: 1, max: Number.MAX_SAFE_INTEGER },
        },
        {
          name: "height",
          type: "integer",
          description:
            "Image height in pixels; provide with width and use a supported aspect ratio.",
          required: false,
          constraints: { min: 1, max: Number.MAX_SAFE_INTEGER },
        },
        {
          name: "seed",
          type: "integer",
          description: "Seed used to control generation randomness.",
          required: false,
          constraints: { min: 0, max: 4_294_967_294 },
        },
      ],
      isActive: true,
    },
    providerModels: [
      {
        modelSlug: "stable-image-core",
        provider: "stability",
        providerModelId: "core",
        parameterMapping: [
          { publicParameter: "prompt", providerField: "prompt" },
          { publicParameter: "seed", providerField: "seed" },
        ],
        transformations: [
          {
            operation: "combine_fields",
            inputParameters: ["width", "height"],
            outputField: "aspect_ratio",
          },
        ],
        isActive: true,
      },
    ],
  },
];

export interface ModelRegistrySeedSummary {
  modelsCreated: number;
  modelsUpdated: number;
  providerModelsCreated: number;
  providerModelsUpdated: number;
}

export async function seedModelRegistry(): Promise<ModelRegistrySeedSummary> {
  
  const summary: ModelRegistrySeedSummary = {
    modelsCreated: 0,
    modelsUpdated: 0,
    providerModelsCreated: 0,
    providerModelsUpdated: 0,
  };

  for (const entry of modelRegistrySeed) {
    const { isActive = true, ...modelDefinition } = entry.model;

    for (const previousSlug of entry.previousSlugs ?? []) {
      const previousModel = await ModelRegistryModel.findOne({ slug: previousSlug })
        .select("_id")
        .lean<{ _id: import("mongoose").Types.ObjectId }>()
        .exec();
      if (!previousModel) continue;

      const targetModel = await ModelRegistryModel.findOne({
        slug: modelDefinition.slug,
      })
        .select("_id")
        .lean<{ _id: import("mongoose").Types.ObjectId }>()
        .exec();
      if (targetModel && String(targetModel._id) !== String(previousModel._id)) {
        throw new Error(
          `Cannot migrate model slug "${previousSlug}": "${modelDefinition.slug}" already exists with a different ID`,
        );
      }

      await ModelRegistryModel.updateOne(
        { _id: previousModel._id },
        { $set: { slug: modelDefinition.slug } },
        { runValidators: true },
      ).exec();
    }

    const modelResult = await ModelRegistryModel.updateOne(
      { slug: modelDefinition.slug },
      { $set: { ...modelDefinition, isActive } },
      { upsert: true, runValidators: true },
    ).exec();

    if (modelResult.upsertedCount > 0) summary.modelsCreated += 1;
    else if (modelResult.modifiedCount > 0) summary.modelsUpdated += 1;

    const model = await ModelRegistryModel.findOne({ slug: modelDefinition.slug })
      .select("_id")
      .lean<{ _id: import("mongoose").Types.ObjectId }>()
      .exec();

    if (!model) {
      throw new Error(`Seeded model "${modelDefinition.slug}" could not be retrieved`);
    }

    for (const providerSeed of entry.providerModels) {
      const {
        modelSlug: _modelSlug,
        isActive: providerIsActive = true,
        ...providerDefinition
      } = providerSeed;
      const providerResult = await ProviderModel.updateOne(
        { model: model._id, provider: providerDefinition.provider },
        {
          $set: {
            ...providerDefinition,
            model: model._id,
            isActive: providerIsActive,
          },
        },
        { upsert: true, runValidators: true },
      ).exec();

      if (providerResult.upsertedCount > 0) summary.providerModelsCreated += 1;
      else if (providerResult.modifiedCount > 0) summary.providerModelsUpdated += 1;
    }
  }

  return summary;
}

