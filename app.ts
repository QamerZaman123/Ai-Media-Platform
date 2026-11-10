import express from "express";
import generationRouter from "./modules/generation/generation.routes.js";

const app = express();

app.use(express.json());
app.use("/api/v1/generations", generationRouter);

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

export default app;