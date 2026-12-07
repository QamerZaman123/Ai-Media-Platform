import type { ProviderModelDefinition } from "./provider-model.model.js";

export type ProviderParameterMappingErrorCode =
  | "INVALID_MAPPING_CONFIGURATION"
  | "INVALID_TARGET_PATH"
  | "TARGET_CONFLICT"
  | "UNSUPPORTED_TRANSFORMATION"
  | "MISSING_TRANSFORMATION_INPUT"
  | "INVALID_TRANSFORMATION_INPUT";

export class ProviderParameterMappingError extends Error {
  readonly parameter: string | undefined;
  readonly targetPath: string | undefined;
  readonly transformation: string | undefined;

  constructor(
    public readonly code: ProviderParameterMappingErrorCode,
    message: string,
    public readonly details: {
      parameter?: string;
      targetPath?: string;
      transformation?: string;
    } = {},
  ) {
    super(message);
    this.name = "ProviderParameterMappingError";
    this.parameter = details.parameter;
    this.targetPath = details.targetPath;
    this.transformation = details.transformation;
  }
}

export interface NormalizedPublicInput {
  prompt: string;
  parameters: Readonly<Record<string, unknown>>;
}

export type ProviderMappingConfiguration = Pick<
  ProviderModelDefinition,
  "parameterMapping" | "transformations"
>;

type ProviderInputObject = Record<string, unknown>;

type TransformationHandler = (
  values: readonly unknown[],
) => unknown;

const supportedAspectRatios = [
  { value: "21:9", ratio: 21 / 9 },
  { value: "16:9", ratio: 16 / 9 },
  { value: "3:2", ratio: 3 / 2 },
  { value: "5:4", ratio: 5 / 4 },
  { value: "1:1", ratio: 1 },
  { value: "4:5", ratio: 4 / 5 },
  { value: "2:3", ratio: 2 / 3 },
  { value: "9:16", ratio: 9 / 16 },
  { value: "9:21", ratio: 9 / 21 },
] as const;

function requireDimensions(values: readonly unknown[], name: string): [number, number] {

  const [width, height] = values;
  
  if (
    values.length !== 2 ||
    typeof width !== "number" ||
    !Number.isSafeInteger(width) ||
    width < 1 ||
    typeof height !== "number" ||
    !Number.isSafeInteger(height) ||
    height < 1
  ) {
    throw new ProviderParameterMappingError(
      "INVALID_TRANSFORMATION_INPUT",
      `Transformation ${name} requires positive safe-integer width and height values`,
      { transformation: name },
    );
  }
  return [width, height];
}

const transformationRegistry: Readonly<Record<string, TransformationHandler>> = {
  "combine_fields:size": (values) => {
    const [width, height] = requireDimensions(values, "combine_fields:size");
    return `${width}x${height}`;
  },
  "combine_fields:aspect_ratio": (values) => {
    const [width, height] = requireDimensions(values, "combine_fields:aspect_ratio");
    const ratio = width / height;
    const match = supportedAspectRatios.find(
      (candidate) => Math.abs(candidate.ratio - ratio) < 0.001,
    );
    if (!match) {
      throw new ProviderParameterMappingError(
        "INVALID_TRANSFORMATION_INPUT",
        "width and height do not form a supported aspect ratio",
        { transformation: "combine_fields:aspect_ratio" },
      );
    }
    return match.value;
  },
};

function parseTargetPath(
  targetPath: unknown,
  parameter?: string,
  transformation?: string,
): string[] {
  if (typeof targetPath !== "string" || targetPath.length === 0) {
    throw new ProviderParameterMappingError(
      "INVALID_TARGET_PATH",
      "A provider target path must be a non-empty string",
      { ...(parameter ? { parameter } : {}), ...(transformation ? { transformation } : {}) },
    );
  }

  const segments = targetPath.split(".");
  const validSegment = /^[A-Za-z][A-Za-z0-9_]*$/;

  if (
    segments.some(
      (segment) =>
        !validSegment.test(segment) ||
        segment === "__proto__" ||
        segment === "prototype" ||
        segment === "constructor",
    )
  ) {
    throw new ProviderParameterMappingError(
      "INVALID_TARGET_PATH",
      `Invalid or unsafe provider target path "${targetPath}"`,
      {
        ...(parameter ? { parameter } : {}),
        targetPath,
        ...(transformation ? { transformation } : {}),
      },
    );
  }

  return segments;
}

function isPlainObject(value: unknown): value is ProviderInputObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function setTargetValue(
  target: ProviderInputObject,
  path: string[],
  value: unknown,
  details: { parameter?: string; targetPath: string; transformation?: string },
): void {
  let current = target;

  for (const segment of path.slice(0, -1)) {
    if (Object.hasOwn(current, segment)) {
      const nested = current[segment];
      if (!isPlainObject(nested)) {
        throw new ProviderParameterMappingError(
          "TARGET_CONFLICT",
          `Provider target path "${details.targetPath}" conflicts with an existing value`,
          details,
        );
      }
      current = nested;
    } else {
      const nested: ProviderInputObject = {};
      current[segment] = nested;
      current = nested;
    }
  }

  const finalSegment = path[path.length - 1];
  if (finalSegment === undefined) {
    throw new ProviderParameterMappingError(
      "INVALID_TARGET_PATH",
      `Invalid provider target path "${details.targetPath}"`,
      details,
    );
  }
  if (Object.hasOwn(current, finalSegment)) {
    throw new ProviderParameterMappingError(
      "TARGET_CONFLICT",
      `Provider target path "${details.targetPath}" is assigned more than once`,
      details,
    );
  }
  current[finalSegment] = value;
}

export class ProviderParameterMappingService {
  mapParameters(
    normalizedInput: NormalizedPublicInput,
    providerModel: ProviderMappingConfiguration,
  ): ProviderInputObject {
    
    if (!Array.isArray(providerModel.parameterMapping)) {
      throw new ProviderParameterMappingError(
        "INVALID_MAPPING_CONFIGURATION",
        "Provider parameterMapping must be an array",
      );
    }
    if (!Array.isArray(providerModel.transformations)) {
      throw new ProviderParameterMappingError(
        "INVALID_MAPPING_CONFIGURATION",
        "Provider transformations must be an array",
      );
    }

    for (const mapping of providerModel.parameterMapping) {
      if (
        !isPlainObject(mapping) ||
        typeof mapping.publicParameter !== "string" ||
        mapping.publicParameter.length === 0 ||
        typeof mapping.providerField !== "string"
      ) {
        throw new ProviderParameterMappingError(
          "INVALID_MAPPING_CONFIGURATION",
          "Provider parameter mapping entries require a public parameter and target path",
        );
      }
    }

    const promptMappings = providerModel.parameterMapping.filter(
      (mapping) => mapping.publicParameter === "prompt",
    );
    if (promptMappings.length !== 1) {
      throw new ProviderParameterMappingError(
        "INVALID_MAPPING_CONFIGURATION",
        "Provider configuration must contain exactly one prompt mapping",
        { parameter: "prompt" },
      );
    }

    const output: ProviderInputObject = {};

    for (const mapping of providerModel.parameterMapping) {
      const hasPrompt = mapping.publicParameter === "prompt";
      const hasParameter = Object.hasOwn(
        normalizedInput.parameters,
        mapping.publicParameter,
      );
      const value = hasPrompt
        ? normalizedInput.prompt
        : hasParameter
          ? normalizedInput.parameters[mapping.publicParameter]
          : undefined;

      // Absent optional values should not create request fields.
      if (value === undefined) continue;

      const path = parseTargetPath(mapping.providerField, mapping.publicParameter);
      setTargetValue(output, path, value, {
        parameter: mapping.publicParameter,
        targetPath: mapping.providerField,
      });
    }

    for (const transformation of providerModel.transformations) {
      if (
        !isPlainObject(transformation) ||
        typeof transformation.operation !== "string" ||
        !Array.isArray(transformation.inputParameters) ||
        transformation.inputParameters.length === 0 ||
        transformation.inputParameters.some(
          (parameter) => typeof parameter !== "string" || parameter.length === 0,
        ) ||
        typeof transformation.outputField !== "string"
      ) {
        throw new ProviderParameterMappingError(
          "INVALID_MAPPING_CONFIGURATION",
          "Transformation entries require an operation, input parameters, and output field",
        );
      }

      const transformationName = `${transformation.operation}:${transformation.outputField}`;
      const handler = Object.hasOwn(transformationRegistry, transformationName)
        ? transformationRegistry[transformationName]
        : undefined;
      if (!handler) {
        throw new ProviderParameterMappingError(
          "UNSUPPORTED_TRANSFORMATION",
          `Transformation "${transformationName}" is not supported`,
          {
            targetPath: transformation.outputField,
            transformation: transformationName,
          },
        );
      }

      const values = transformation.inputParameters.map((name) =>
        Object.hasOwn(normalizedInput.parameters, name)
          ? normalizedInput.parameters[name]
          : undefined,
      );
      const presentValues = values.filter((value) => value !== undefined);

      // All inputs absent means an optional transformation is omitted. Partial input is an error.
      if (presentValues.length === 0) continue;
      if (presentValues.length !== values.length) {
        const missingParameter = transformation.inputParameters[
          values.findIndex((value) => value === undefined)
        ];
        throw new ProviderParameterMappingError(
          "MISSING_TRANSFORMATION_INPUT",
          `Transformation "${transformationName}" is missing input "${missingParameter}"`,
          {
            ...(missingParameter ? { parameter: missingParameter } : {}),
            targetPath: transformation.outputField,
            transformation: transformationName,
          },
        );
      }

      const outputValue = handler(values);
      const path = parseTargetPath(
        transformation.outputField,
        undefined,
        transformationName,
      );
      setTargetValue(output, path, outputValue, {
        targetPath: transformation.outputField,
        transformation: transformationName,
      });
    }

    return output;
  }
}
