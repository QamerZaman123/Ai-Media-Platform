import { Router } from "express";
import { createGenerationController } from "./generation.controller.js";
import { GenerationService } from "./generation.service.js";
import { createAIProvider } from "../../providers/provider-factory.js";

const generationRouter = Router();

const generationService = new GenerationService(createAIProvider());

generationRouter.post("/", createGenerationController(generationService));

export default generationRouter;
