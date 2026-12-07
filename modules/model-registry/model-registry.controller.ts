import type { RequestHandler } from "express";
import {
  ModelRegistryError,
  ModelRegistryService,
  type AvailableImageModel,
} from "./model-registry.service.js";

function toPublicModel(item: AvailableImageModel) {
  const { model, providers } = item;
  return {
    name: model.name,
    slug: model.slug,
    ...(model.description ? { description: model.description } : {}),
    modality: model.modality,
    capabilities: model.capabilities,
    parameters: model.parameters,
    providers,
  };
}

function sendRegistryError(error: unknown, res: Parameters<RequestHandler>[1]): void {
  if (error instanceof ModelRegistryError) {
    const notFound =
      error.code === "MODEL_NOT_FOUND" ||
      error.code === "PROVIDER_IMPLEMENTATION_NOT_FOUND";
    res.status(notFound ? 404 : 500).json({
      error: {
        code: notFound ? "MODEL_NOT_FOUND" : "INTERNAL_ERROR",
        message: notFound ? error.message : "Unable to retrieve model information",
      },
    });
    return;
  }

  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Unable to retrieve model information",
    },
  });
}

export function createModelListController(
  providers: string[],
  modelRegistry = new ModelRegistryService(),
): RequestHandler {
  return async (_req, res) => {
    try {
      const models = await modelRegistry.listAvailableImageModels(providers);
      res.status(200).json({ data: models.map(toPublicModel) });
    } catch (error) {
      sendRegistryError(error, res);
    }
  };
}

export function createModelDetailsController(
  providers: string[],
  modelRegistry = new ModelRegistryService(),
): RequestHandler {
  return async (req, res) => {
    try {
      const slug = typeof req.params.slug === "string" ? req.params.slug : "";
      const model = await modelRegistry.getAvailableImageModel(slug, providers);
      res.status(200).json({ data: toPublicModel(model) });
    } catch (error) {
      sendRegistryError(error, res);
    }
  };
}
