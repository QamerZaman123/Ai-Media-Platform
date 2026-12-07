import express from "express";
import { createGenerationRouter } from "./modules/generation/generation.routes.js";
import { createModelRegistryRouter } from "./modules/model-registry/model-registry.routes.js";
import { createAIProviders } from "./providers/provider-factory.js";

const app = express();
const providers = createAIProviders();

const allowedFrontendOrigins = new Set(
  (process.env.FRONTEND_ORIGINS || "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);

app.use((req, res, next) => {
  const origin = req.get("origin");
  if (origin && allowedFrontendOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }

  if (req.method === "OPTIONS") {
    res.sendStatus(origin && allowedFrontendOrigins.has(origin) ? 204 : 403);
    return;
  }
  next();
});

app.use(express.json());
app.use("/api/v1/generations", createGenerationRouter(providers));
app.use(
  "/api/v1/models",
  createModelRegistryRouter(providers.map((provider) => provider.name)),
);

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

export default app;
