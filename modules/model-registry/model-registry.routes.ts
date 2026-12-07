import { Router } from "express";
import {
  createModelDetailsController,
  createModelListController,
} from "./model-registry.controller.js";

export function createModelRegistryRouter(providers: string[]) {
  const router = Router();
  router.get("/", createModelListController(providers));
  router.get("/:slug", createModelDetailsController(providers));
  return router;
}
