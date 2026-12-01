import { modelRegistrySeed } from "../../../modules/model-registry/seed/models.seed";
import {
  ProviderParameterMappingError,
  ProviderParameterMappingService,
  type NormalizedPublicInput,
  type ProviderMappingConfiguration,
} from "../../../modules/model-registry/provider-parameter-mapping.service";

const service = new ProviderParameterMappingService();

function input(
  parameters: Record<string, unknown> = {},
  prompt = "A futuristic city",
): NormalizedPublicInput {
  return { prompt, parameters };
}

function configuration(
  parameterMapping: ProviderMappingConfiguration["parameterMapping"],
  transformations: ProviderMappingConfiguration["transformations"] = [],
): ProviderMappingConfiguration {
  return { parameterMapping, transformations };
}

function seededProvider(provider: string): ProviderMappingConfiguration {
  const entry = modelRegistrySeed
    .flatMap((model) => model.providerModels)
    .find((providerModel) => providerModel.provider === provider);
  if (!entry) throw new Error(`Missing seed for provider ${provider}`);
  return entry;
}

describe("ProviderParameterMappingService", () => {
  it("maps one or more public values directly to provider fields", () => {
    const result = service.mapParameters(
      input({ seed: 17, quality: "high" }),
      configuration([
        { publicParameter: "prompt", providerField: "prompt" },
        { publicParameter: "seed", providerField: "seed" },
        { publicParameter: "quality", providerField: "output_quality" },
      ]),
    );

    expect(result).toEqual({
      prompt: "A futuristic city",
      seed: 17,
      output_quality: "high",
    });
  });

  it("builds nested objects and combines multiple values in shared nested paths", () => {
    const result = service.mapParameters(
      input({ width: 1024, height: 768, steps: 4 }),
      configuration([
        { publicParameter: "prompt", providerField: "input.prompt" },
        { publicParameter: "width", providerField: "image_size.width" },
        { publicParameter: "height", providerField: "image_size.height" },
        { publicParameter: "steps", providerField: "sampling.num_inference_steps" },
      ]),
    );

    expect(result).toEqual({
      input: { prompt: "A futuristic city" },
      image_size: { width: 1024, height: 768 },
      sampling: { num_inference_steps: 4 },
    });
  });

  it("maps prompt through its configured target, including a provider-specific name", () => {
    expect(
      service.mapParameters(input(), configuration([
        { publicParameter: "prompt", providerField: "inputs" },
      ])),
    ).toEqual({ inputs: "A futuristic city" });
  });

  it("skips absent optional values and never inserts undefined", () => {
    const result = service.mapParameters(
      input({ width: undefined }),
      configuration([
        { publicParameter: "prompt", providerField: "prompt" },
        { publicParameter: "width", providerField: "image_size.width" },
        { publicParameter: "height", providerField: "image_size.height" },
      ]),
    );

    expect(result).toEqual({ prompt: "A futuristic city" });
    expect(JSON.stringify(result)).not.toContain("undefined");
  });

  it("does not mutate normalized input", () => {
    const normalized = input({ dimensions: [1024, 768] });
    const original = structuredClone(normalized);

    service.mapParameters(
      normalized,
      configuration([
        { publicParameter: "prompt", providerField: "prompt" },
        { publicParameter: "dimensions", providerField: "dimensions" },
      ]),
    );

    expect(normalized).toEqual(original);
  });

  it("rejects target path conflicts instead of overwriting values", () => {
    expect(() =>
      service.mapParameters(
        input({ width: 1024, imageSize: "invalid" }),
        configuration([
          { publicParameter: "prompt", providerField: "prompt" },
          { publicParameter: "imageSize", providerField: "image_size" },
          { publicParameter: "width", providerField: "image_size.width" },
        ]),
      ),
    ).toThrow(expect.objectContaining({
      code: "TARGET_CONFLICT",
      targetPath: "image_size.width",
    }));
  });

  it.each(["", ".width", "width.", "image..width", "__proto__.polluted", "constructor.prototype", "safe.prototype"]) (
    "rejects invalid or dangerous target path %s",
    (providerField) => {
      expect(() =>
        service.mapParameters(
          input({ width: 10 }),
          configuration([
            { publicParameter: "prompt", providerField: "prompt" },
            { publicParameter: "width", providerField },
          ]),
        ),
      ).toThrow(expect.objectContaining({ code: "INVALID_TARGET_PATH" }));
    },
  );

  it("does not pollute object prototypes when unsafe paths are supplied", () => {
    delete (Object.prototype as { polluted?: unknown }).polluted;

    try {
      service.mapParameters(
        input({ value: true }),
        configuration([
          { publicParameter: "prompt", providerField: "prompt" },
          { publicParameter: "value", providerField: "__proto__.polluted" },
        ]),
      );
    } catch (error) {
      expect(error).toBeInstanceOf(ProviderParameterMappingError);
    }

    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();
  });

  it("requires one configured prompt mapping", () => {
    expect(() => service.mapParameters(input(), configuration([]))).toThrow(
      expect.objectContaining({ code: "INVALID_MAPPING_CONFIGURATION" }),
    );
  });

  it("executes the registered dimension-to-size transformation", () => {
    const result = service.mapParameters(
      input({ width: 1024, height: 768 }),
      seededProvider("pollinations"),
    );

    expect(result).toEqual({
      prompt: "A futuristic city",
      size: "1024x768",
    });
  });

  it("executes the registered dimension-to-aspect-ratio transformation", () => {
    const result = service.mapParameters(
      input({ width: 1024, height: 1024, seed: 0 }),
      seededProvider("stability"),
    );

    expect(result).toEqual({
      prompt: "A futuristic city",
      seed: 0,
      aspect_ratio: "1:1",
    });
  });

  it("omits optional dimension transforms when all transform inputs are absent", () => {
    expect(service.mapParameters(input(), seededProvider("pollinations"))).toEqual({
      prompt: "A futuristic city",
    });
  });

  it("rejects partial or invalid transformation inputs", () => {
    expect(() =>
      service.mapParameters(input({ width: 1024 }), seededProvider("pollinations")),
    ).toThrow(expect.objectContaining({
      code: "MISSING_TRANSFORMATION_INPUT",
      parameter: "height",
    }));

    expect(() =>
      service.mapParameters(
        input({ width: 1024, height: 777 }),
        seededProvider("stability"),
      ),
    ).toThrow(expect.objectContaining({ code: "INVALID_TRANSFORMATION_INPUT" }));

    expect(() =>
      service.mapParameters(
        input({ width: "1024", height: 768 }),
        seededProvider("pollinations"),
      ),
    ).toThrow(expect.objectContaining({ code: "INVALID_TRANSFORMATION_INPUT" }));
  });

  it("rejects transformation names not explicitly registered", () => {
    const unsupported = configuration(
      [{ publicParameter: "prompt", providerField: "prompt" }],
      [
        {
          operation: "enum_value_map",
          inputParameters: ["quality"],
          outputField: "quality",
        },
      ],
    );

    expect(() => service.mapParameters(input({ quality: "high" }), unsupported)).toThrow(
      expect.objectContaining({
        code: "UNSUPPORTED_TRANSFORMATION",
        transformation: "enum_value_map:quality",
      }),
    );
  });

  it("rejects executable or malformed transformation metadata as configuration", () => {
    const malformed = {
      parameterMapping: [{ publicParameter: "prompt", providerField: "prompt" }],
      transformations: [
        {
          operation: "constructor",
          inputParameters: ["prompt"],
          outputField: "prototype",
          code: "globalThis.polluted = true",
        },
      ],
    } as unknown as ProviderMappingConfiguration;

    expect(() => service.mapParameters(input(), malformed)).toThrow(
      expect.objectContaining({ code: "UNSUPPORTED_TRANSFORMATION" }),
    );
    expect((globalThis as { polluted?: unknown }).polluted).toBeUndefined();
  });

  it("maps actual Falcon, Cloudflare, and Hugging Face seed prompt structures", () => {
    expect(service.mapParameters(input(), seededProvider("fal"))).toEqual({
      prompt: "A futuristic city",
    });
    expect(service.mapParameters(input(), seededProvider("cloudflare"))).toEqual({
      prompt: "A futuristic city",
    });
    expect(service.mapParameters(input(), seededProvider("huggingface"))).toEqual({
      inputs: "A futuristic city",
    });
  });
});
