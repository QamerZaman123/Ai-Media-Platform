import type { RequestHandler } from "express";
import type { GenerationService } from "./generation.service.js";
import { GenerationProviderError } from "./generation.service.js";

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
          model: generation.modelId,
        },
      });
    } catch (error) {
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

      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to complete generation request",
        },
      });
    }
  };
}
