import type { RequestHandler } from "express";
import type { GenerationService } from "./generation.service.js";
import {
  GenerationProviderSelectionError,
  GenerationProviderError,
  GenerationStorageError,
  GenerationValidationError,
} from "./generation.service.js";
import { ModelRegistryError } from "../model-registry/model-registry.service.js";
import { ProviderParameterMappingError } from "../model-registry/provider-parameter-mapping.service.js";

export function createGenerationController(
  generationService: Pick<GenerationService, "createGenerationRequest">,
): RequestHandler {
  return async (req, res) => {
    const body: unknown = req.body;
    const input =
      typeof body === "object" && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : undefined;
    const prompt = input?.prompt;

    if (typeof prompt !== "string" || prompt.trim().length === 0) {
      res.status(400).json({
        error: {
          code: "INVALID_PROMPT",
          message: "prompt must be a non-empty string",
        },
      });
      return;
    }

    if (
      input?.model !== undefined &&
      (typeof input.model !== "string" || input.model.trim().length === 0)
    ) {
      res.status(400).json({
        error: { code: "INVALID_MODEL", message: "model must be a non-empty string" },
      });
      return;
    }

    if (
      input?.provider !== undefined &&
      (typeof input.provider !== "string" || input.provider.trim().length === 0)
    ) {
      res.status(400).json({
        error: { code: "INVALID_PROVIDER", message: "provider must be a non-empty string" },
      });
      return;
    }

    if (
      input?.parameters !== undefined &&
      (typeof input.parameters !== "object" ||
        input.parameters === null ||
        Array.isArray(input.parameters))
    ) {
      res.status(400).json({
        error: {
          code: "INVALID_PARAMETERS",
          message: "parameters must be an object",
        },
      });
      return;
    }

    try {
      const generation = await generationService.createGenerationRequest({
        prompt: prompt.trim(),
        ...(typeof input?.model === "string" ? { model: input.model.trim() } : {}),
        ...(typeof input?.provider === "string" ? { provider: input.provider.trim().toLowerCase() } : {}),
        ...(input?.parameters !== undefined
          ? { parameters: input.parameters as Record<string, unknown> }
          : {}),
      });
      res.status(201).json({
        data: {
          id: generation._id.toString(),
          prompt: generation.prompt,
          status: generation.status,
          image: generation.image,
          ...(generation.downloadUrl ? { downloadUrl: generation.downloadUrl } : {}),
          model: generation.modelId,
        },
      });
    } catch (error) {
      if (error instanceof GenerationProviderSelectionError) {
        res.status(400).json({
          error: { code: error.code, message: error.message },
        });
        return;
      }

      if (error instanceof GenerationProviderError) {
        res.status(502).json({
          error: {
            code: error.code,
            message: error.message,
          },
          data: {
            id: error.generationId,
            status: "failed",
          },
        });
        return;
      }

      if (error instanceof GenerationStorageError) {
        res.status(502).json({
          error: {
            code: error.code,
            message: "Generated image could not be saved to Cloudinary",
          },
          data: { id: error.generationId, status: "failed" },
        });
        return;
      }

      if (error instanceof GenerationValidationError) {
        const firstIssue = error.issues[0];
        res.status(400).json({
          error: {
            code: firstIssue?.code ?? error.code,
            message: firstIssue?.message ?? error.message,
            details: error.issues,
          },
        });
        return;
      }

      if (error instanceof ModelRegistryError) {
        if (error.code === "DATABASE_ERROR") {
          res.status(500).json({
            error: {
              code: "INTERNAL_ERROR",
              message: "Unable to resolve the requested model",
            },
          });
          return;
        }

        const status =
          error.code === "MODEL_NOT_FOUND"
            ? 404
            : error.code === "MODEL_SELECTION_REQUIRED"
              ? 400
              : 503;
        res.status(status).json({
          error: { code: error.code, message: error.message },
        });
        return;
      }

      if (error instanceof ProviderParameterMappingError) {
        res.status(500).json({
          error: {
            code: "PROVIDER_MAPPING_ERROR",
            message: "Unable to map parameters for the selected provider",
            details: error.details,
          },
        });
        return;
      }

      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to complete generation request",
        },
      });
    }
  };
}

export function createGenerationHistoryController(
  generationService: Pick<GenerationService, "listGenerations">,
): RequestHandler {
  return async (_req, res) => {
    try {
      const generations = await generationService.listGenerations();
      res.status(200).json({
        data: generations.map((generation) => ({
          id: generation._id.toString(),
          prompt: generation.prompt,
          status: generation.status,
          provider: generation.provider,
          model: generation.modelId,
          image: generation.image,
          downloadUrl: generation.downloadUrl,
          createdAt: generation.createdAt,
        })),
      });
    } catch {
      res.status(500).json({
        error: { code: "INTERNAL_ERROR", message: "Unable to load generation history" },
      });
    }
  };
}
