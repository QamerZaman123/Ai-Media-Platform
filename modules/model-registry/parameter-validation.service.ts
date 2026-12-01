import type {
  ModelParameter,
  ModelParameterType,
} from "./model.model.js";

export type ParameterValidationIssueCode =
  | "INVALID_PROMPT"
  | "INVALID_PARAMETERS"
  | "UNKNOWN_PARAMETER"
  | "MISSING_REQUIRED_PARAMETER"
  | "INVALID_TYPE"
  | "INVALID_ENUM_VALUE"
  | "MINIMUM_VALUE"
  | "MAXIMUM_VALUE"
  | "MINIMUM_LENGTH"
  | "MAXIMUM_LENGTH"
  | "MINIMUM_ITEMS"
  | "MAXIMUM_ITEMS"
  | "PATTERN_MISMATCH"
  | "INVALID_DEFINITION";

export interface ParameterValidationIssue {
  parameter: string;
  code: ParameterValidationIssueCode;
  message: string;
  value?: unknown;
  expected?: unknown;
  constraint?: string;
}

export type ParameterValidationResult =
  | {
      valid: true;
      prompt: string;
      parameters: Record<string, unknown>;
    }
  | {
      valid: false;
      errors: ParameterValidationIssue[];
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function matchesType(type: ModelParameterType, value: unknown): boolean {
  switch (type) {
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "integer":
      return typeof value === "number" && Number.isSafeInteger(value);
    case "boolean":
      return typeof value === "boolean";
    case "array":
      return Array.isArray(value);
  }
}

export class ParameterValidationService {
  validateAndNormalize(
    parameterDefinitions: readonly ModelParameter[],
    suppliedParameters: unknown = {},
    prompt: unknown,
  ): ParameterValidationResult {
    const errors: ParameterValidationIssue[] = [];

    if (typeof prompt !== "string" || prompt.trim().length === 0) {
      errors.push({
        parameter: "prompt",
        code: "INVALID_PROMPT",
        message: "prompt must be a non-empty string",
        ...(prompt !== undefined ? { value: prompt } : {}),
        expected: "non-empty string",
      });
    }

    if (!isRecord(suppliedParameters)) {
      errors.push({
        parameter: "parameters",
        code: "INVALID_PARAMETERS",
        message: "parameters must be an object",
        value: suppliedParameters,
        expected: "object",
      });
      return { valid: false, errors };
    }

    const definitionsByName = new Map(
      parameterDefinitions.map((definition) => [definition.name, definition]),
    );

    for (const [name, value] of Object.entries(suppliedParameters)) {
      if (!definitionsByName.has(name)) {
        errors.push({
          parameter: name,
          code: "UNKNOWN_PARAMETER",
          message: `Unknown parameter: ${name}`,
          value,
        });
      }
    }

    const normalizedParameters: Record<string, unknown> = {};

    for (const definition of parameterDefinitions) {
      const supplied = Object.hasOwn(suppliedParameters, definition.name);

      if (!supplied && definition.required) {
        errors.push({
          parameter: definition.name,
          code: "MISSING_REQUIRED_PARAMETER",
          message: `Missing required parameter: ${definition.name}`,
        });
        continue;
      }

      if (!supplied && !Object.hasOwn(definition, "default")) continue;

      const value = supplied
        ? suppliedParameters[definition.name]
        : definition.default;
      const valueErrors = this.validateValue(definition, value);
      errors.push(...valueErrors);

      if (valueErrors.length === 0) normalizedParameters[definition.name] = value;
    }

    if (errors.length > 0) return { valid: false, errors };

    return {
      valid: true,
      prompt: (prompt as string).trim(),
      parameters: normalizedParameters,
    };
  }

  private validateValue(
    definition: ModelParameter,
    value: unknown,
  ): ParameterValidationIssue[] {
    if (!matchesType(definition.type, value)) {
      return [
        {
          parameter: definition.name,
          code: "INVALID_TYPE",
          message: `Invalid type for ${definition.name}: expected ${definition.type}`,
          value,
          expected: definition.type,
        },
      ];
    }

    const issues: ParameterValidationIssue[] = [];
    const constraints = definition.constraints;

    if (
      definition.enum &&
      definition.enum.length > 0 &&
      !definition.enum.some((allowed) => Object.is(allowed, value))
    ) {
      issues.push({
        parameter: definition.name,
        code: "INVALID_ENUM_VALUE",
        message: `Invalid value for ${definition.name}; allowed values: ${definition.enum.map(String).join(", ")}`,
        value,
        expected: definition.enum,
      });
    }

    if (typeof value === "number") {
      if (constraints?.min !== undefined && value < constraints.min) {
        issues.push({
          parameter: definition.name,
          code: "MINIMUM_VALUE",
          message: `${definition.name} must be at least ${constraints.min}`,
          value,
          expected: constraints.min,
          constraint: "min",
        });
      }
      if (constraints?.max !== undefined && value > constraints.max) {
        issues.push({
          parameter: definition.name,
          code: "MAXIMUM_VALUE",
          message: `${definition.name} must be at most ${constraints.max}`,
          value,
          expected: constraints.max,
          constraint: "max",
        });
      }
    }

    if (typeof value === "string") {
      if (constraints?.minLength !== undefined && value.length < constraints.minLength) {
        issues.push({
          parameter: definition.name,
          code: "MINIMUM_LENGTH",
          message: `${definition.name} must have at least ${constraints.minLength} characters`,
          value,
          expected: constraints.minLength,
          constraint: "minLength",
        });
      }
      if (constraints?.maxLength !== undefined && value.length > constraints.maxLength) {
        issues.push({
          parameter: definition.name,
          code: "MAXIMUM_LENGTH",
          message: `${definition.name} must have at most ${constraints.maxLength} characters`,
          value,
          expected: constraints.maxLength,
          constraint: "maxLength",
        });
      }
      if (constraints?.pattern !== undefined) {
        try {
          if (!new RegExp(constraints.pattern).test(value)) {
            issues.push({
              parameter: definition.name,
              code: "PATTERN_MISMATCH",
              message: `${definition.name} does not match the required pattern`,
              value,
              expected: constraints.pattern,
              constraint: "pattern",
            });
          }
        } catch {
          issues.push({
            parameter: definition.name,
            code: "INVALID_DEFINITION",
            message: `The pattern for ${definition.name} is invalid`,
            expected: constraints.pattern,
            constraint: "pattern",
          });
        }
      }
    }

    if (Array.isArray(value)) {
      if (constraints?.minItems !== undefined && value.length < constraints.minItems) {
        issues.push({
          parameter: definition.name,
          code: "MINIMUM_ITEMS",
          message: `${definition.name} must contain at least ${constraints.minItems} items`,
          value,
          expected: constraints.minItems,
          constraint: "minItems",
        });
      }
      if (constraints?.maxItems !== undefined && value.length > constraints.maxItems) {
        issues.push({
          parameter: definition.name,
          code: "MAXIMUM_ITEMS",
          message: `${definition.name} must contain at most ${constraints.maxItems} items`,
          value,
          expected: constraints.maxItems,
          constraint: "maxItems",
        });
      }
    }

    return issues;
  }
}
