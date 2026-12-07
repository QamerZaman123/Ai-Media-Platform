import type { Request, Response } from "express";
import {
  createModelDetailsController,
  createModelListController,
} from "../../../modules/model-registry/model-registry.controller";

function makeResponse() {
  const res = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  return res;
}

describe("model registry controllers", () => {
  it("returns public model data and configured providers without provider credentials", async () => {
    const listAvailableImageModels = jest.fn().mockResolvedValue([{
      model: {
        name: "Flux Schnell",
        slug: "flux-schnell",
        description: "Image model",
        modality: "image",
        capabilities: ["text-to-image"],
        parameters: [{ name: "steps", type: "integer", required: false, default: 4 }],
        isActive: true,
      },
      providers: ["fal", "cloudflare"],
    }]);
    const controller = createModelListController(["fal", "cloudflare"], { listAvailableImageModels } as never);
    const res = makeResponse();

    await controller({} as Request, res as unknown as Response, jest.fn());

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ data: [{
      name: "Flux Schnell",
      slug: "flux-schnell",
      description: "Image model",
      modality: "image",
      capabilities: ["text-to-image"],
      parameters: [{ name: "steps", type: "integer", required: false, default: 4 }],
      providers: ["fal", "cloudflare"],
    }] });
    expect(JSON.stringify(res.json.mock.calls)).not.toMatch(/api.?key|token|secret/i);
  });

  it("returns model details for one slug", async () => {
    const getAvailableImageModel = jest.fn().mockResolvedValue({
      model: { name: "Flux", slug: "flux", modality: "image", capabilities: [], parameters: [] },
      providers: ["pollinations"],
    });
    const controller = createModelDetailsController(["pollinations"], { getAvailableImageModel } as never);
    const res = makeResponse();

    await controller({ params: { slug: "flux" } } as unknown as Request, res as unknown as Response, jest.fn());

    expect(getAvailableImageModel).toHaveBeenCalledWith("flux", ["pollinations"]);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ data: {
      name: "Flux", slug: "flux", modality: "image", capabilities: [], parameters: [], providers: ["pollinations"],
    } });
  });
});
