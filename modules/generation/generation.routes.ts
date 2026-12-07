import { Router } from "express";
import {
  createGenerationController,
  createGenerationHistoryController,
} from "./generation.controller.js";
import { GenerationService } from "./generation.service.js";
import type { AIProvider } from "../../providers/ai-provider.js";
import { CloudinaryImageStorage } from "../../services/cloudinary-image-storage.service.js";

export function createGenerationRouter(
  providers: AIProvider[],
  imageStorage = new CloudinaryImageStorage(),
) {
  const router = Router();
  const generationService = new GenerationService(
    providers,
    undefined,
    undefined,
    undefined,
    imageStorage,
  );
  router.get("/", createGenerationHistoryController(generationService));
  router.post("/", createGenerationController(generationService));
  return router;
}
