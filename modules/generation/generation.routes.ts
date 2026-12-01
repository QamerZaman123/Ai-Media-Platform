import { Router } from "express";
import { createGenerationController } from "./generation.controller.js";
import { GenerationService } from "./generation.service.js";
import { createAIProviders } from "../../providers/provider-factory.js";

const generationRouter = Router();

const generationService = new GenerationService(createAIProviders());

generationRouter.post("/", createGenerationController(generationService));

export default generationRouter;
