import type { Request, Response } from "express";
import {
  createGenerationController,
  createGenerationHistoryController,
} from "../../../modules/generation/generation.controller";
import { GenerationProviderError, GenerationProviderSelectionError } from "../../../modules/generation/generation.service";
import { AIProviderError } from "../../../providers/ai-provider";

function makeResponse() {
  const res = {
    status: jest.fn(),
    json: jest.fn(),
  };
  res.status.mockReturnValue(res);
  return res;
}

describe("generation controller", () => {
  const createGenerationRequest = jest.fn();
  const controller = createGenerationController({ createGenerationRequest });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    undefined,
    null,
    [],
    {},
    { prompt: "" },
    { prompt: "  " },
    { prompt: 42 },
  ])("rejects invalid request body %#", async (body) => {
    const req = { body } as Request;
    const res = makeResponse();

    await controller(req, res as unknown as Response, jest.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        code: "INVALID_PROMPT",
        message: "prompt must be a non-empty string",
      },
    });
    expect(createGenerationRequest).not.toHaveBeenCalled();
  });

  it("returns the generated image on success", async () => {
    createGenerationRequest.mockResolvedValueOnce({
      _id: { toString: () => "generation-id" },
      prompt: "a mountain",
      status: "succeeded",
      image: "https://fal.media/generated.png",
      modelId: "flux-1-schnell",
    });
    const req = { body: { prompt: "a mountain" } } as Request;
    const res = makeResponse();

    await controller(req, res as unknown as Response, jest.fn());

    expect(createGenerationRequest).toHaveBeenCalledWith({ prompt: "a mountain" });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({
      data: {
        id: "generation-id",
        prompt: "a mountain",
        status: "succeeded",
        image: "https://fal.media/generated.png",
        model: "flux-1-schnell",
      },
    });
  });

  it("returns a Cloudinary download URL with a successful generation", async () => {
    createGenerationRequest.mockResolvedValueOnce({
      _id: { toString: () => "generation-id" },
      prompt: "a mountain",
      status: "succeeded",
      image: "https://res.cloudinary.com/demo/image/upload/image.jpg",
      downloadUrl: "https://res.cloudinary.com/demo/image/upload/fl_attachment/image.jpg",
      modelId: "flux-1-schnell",
    });
    const req = { body: { prompt: "a mountain" } } as Request;
    const res = makeResponse();

    await controller(req, res as unknown as Response, jest.fn());

    expect(res.json).toHaveBeenCalledWith({ data: {
      id: "generation-id",
      prompt: "a mountain",
      status: "succeeded",
      image: "https://res.cloudinary.com/demo/image/upload/image.jpg",
      downloadUrl: "https://res.cloudinary.com/demo/image/upload/fl_attachment/image.jpg",
      model: "flux-1-schnell",
    } });
  });

  it("lists recent generations for the self-hosted instance", async () => {
    const listGenerations = jest.fn().mockResolvedValue([{
      _id: { toString: () => "generation-id" },
      prompt: "a mountain",
      status: "succeeded",
      provider: "cloudflare",
      modelId: "flux-1-schnell",
      image: "https://cloudinary.example/image.jpg",
      downloadUrl: "https://cloudinary.example/fl_attachment/image.jpg",
      createdAt: new Date("2026-12-07T00:00:00.000Z"),
    }]);
    const historyController = createGenerationHistoryController({ listGenerations });
    const res = makeResponse();

    await historyController({} as Request, res as unknown as Response, jest.fn());

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ data: [{
      id: "generation-id",
      prompt: "a mountain",
      status: "succeeded",
      provider: "cloudflare",
      model: "flux-1-schnell",
      image: "https://cloudinary.example/image.jpg",
      downloadUrl: "https://cloudinary.example/fl_attachment/image.jpg",
      createdAt: new Date("2026-12-07T00:00:00.000Z"),
    }] });
  });

  it("passes model and parameters through the unified request contract", async () => {
    createGenerationRequest.mockResolvedValueOnce({
      _id: { toString: () => "generation-id" },
      prompt: "A cat astronaut",
      status: "succeeded",
      image: "aW1hZ2U=",
      modelId: "flux-1-schnell",
    });
    const req = {
      body: {
        prompt: "A cat astronaut",
        model: "flux-1-schnell",
        parameters: { steps: 4 },
      },
    } as Request;
    const res = makeResponse();

    await controller(req, res as unknown as Response, jest.fn());

    expect(createGenerationRequest).toHaveBeenCalledWith({
      prompt: "A cat astronaut",
      model: "flux-1-schnell",
      parameters: { steps: 4 },
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({
      data: {
        id: "generation-id",
        prompt: "A cat astronaut",
        status: "succeeded",
        image: "aW1hZ2U=",
        model: "flux-1-schnell",
      },
    });
  });

  it.each([
    { prompt: "a mountain", parameters: null },
    { prompt: "a mountain", parameters: [] },
    { prompt: "a mountain", parameters: "steps=4" },
  ])("rejects malformed parameters %#", async (body) => {
    const req = { body } as Request;
    const res = makeResponse();

    await controller(req, res as unknown as Response, jest.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: { code: "INVALID_PARAMETERS", message: "parameters must be an object" },
    });
    expect(createGenerationRequest).not.toHaveBeenCalled();
  });

  it("rejects an empty model name", async () => {
    const req = { body: { prompt: "a mountain", model: " " } } as Request;
    const res = makeResponse();

    await controller(req, res as unknown as Response, jest.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: { code: "INVALID_MODEL", message: "model must be a non-empty string" },
    });
    expect(createGenerationRequest).not.toHaveBeenCalled();
  });

  it("rejects an empty provider name", async () => {
    const req = { body: { prompt: "a mountain", provider: " " } } as Request;
    const res = makeResponse();

    await controller(req, res as unknown as Response, jest.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: { code: "INVALID_PROVIDER", message: "provider must be a non-empty string" },
    });
    expect(createGenerationRequest).not.toHaveBeenCalled();
  });

  it("passes a normalized provider name without including credentials", async () => {
    createGenerationRequest.mockResolvedValueOnce({
      _id: { toString: () => "generation-id" },
      prompt: "a mountain",
      status: "succeeded",
      image: "image-data",
      modelId: "flux-1-schnell",
    });
    const req = { body: { prompt: "a mountain", provider: " CloudFlare " } } as Request;
    const res = makeResponse();

    await controller(req, res as unknown as Response, jest.fn());

    expect(createGenerationRequest).toHaveBeenCalledWith({
      prompt: "a mountain",
      provider: "cloudflare",
    });
    expect(JSON.stringify(createGenerationRequest.mock.calls)).not.toContain("token");
  });

  it("returns a client error when the requested provider is not configured", async () => {
    createGenerationRequest.mockRejectedValueOnce(
      new GenerationProviderSelectionError("replicate"),
    );
    const req = { body: { prompt: "a mountain", provider: "replicate" } } as Request;
    const res = makeResponse();

    await controller(req, res as unknown as Response, jest.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        code: "PROVIDER_NOT_CONFIGURED",
        message: 'Provider "replicate" is not configured for this application',
      },
    });
  });

  it("returns a gateway error with the standardized provider diagnostic", async () => {
    const providerError = new AIProviderError(
      "fal",
      "AUTHENTICATION_FAILED",
      "fal.ai authentication failed",
    );
    createGenerationRequest.mockRejectedValueOnce(
      new GenerationProviderError("generation-id", providerError),
    );
    const req = { body: { prompt: "a mountain" } } as Request;
    const res = makeResponse();

    await controller(req, res as unknown as Response, jest.fn());

    expect(res.status).toHaveBeenCalledWith(502);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        code: "AUTHENTICATION_FAILED",
        message: "fal.ai authentication failed",
      },
      data: { id: "generation-id", status: "failed" },
    });
  });

  it("returns a safe internal error when persistence fails", async () => {
    createGenerationRequest.mockRejectedValueOnce(
      new Error("database unavailable"),
    );
    const req = { body: { prompt: "a mountain" } } as Request;
    const res = makeResponse();

    await controller(req, res as unknown as Response, jest.fn());

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        code: "INTERNAL_ERROR",
        message: "Unable to complete generation request",
      },
    });
  });
});
