import type { ModelParameter } from "../../../modules/model-registry/model.model";
import { ParameterValidationService } from "../../../modules/model-registry/parameter-validation.service";

const service = new ParameterValidationService();

function parameter(
  name: string,
  type: ModelParameter["type"],
  overrides: Partial<ModelParameter> = {},
): ModelParameter {
  return { name, type, required: false, ...overrides };
}

function validate(
  definitions: ModelParameter[],
  values: unknown = {},
  prompt: unknown = "A prompt",
) {
  return service.validateAndNormalize(definitions, values, prompt);
}

describe("ParameterValidationService", () => {
  it("accepts and preserves supplied values without mutating the input", () => {
    const supplied = { width: 1024, label: "  bright  " };
    const original = structuredClone(supplied);
    const result = validate(
      [parameter("width", "integer"), parameter("label", "string")],
      supplied,
    );

    expect(result).toEqual({
      valid: true,
      prompt: "A prompt",
      parameters: { width: 1024, label: "  bright  " },
    });
    expect(supplied).toEqual(original);
    if (result.valid) expect(result.parameters).not.toBe(supplied);
  });

  it("applies optional defaults only when omitted", () => {
    const definitions = [
      parameter("steps", "integer", { default: 4 }),
      parameter("seed", "integer"),
    ];

    expect(validate(definitions, {})).toMatchObject({
      valid: true,
      parameters: { steps: 4 },
    });
    expect(validate(definitions, { steps: 8 })).toMatchObject({
      valid: true,
      parameters: { steps: 8 },
    });
  });

  it("rejects missing required parameters and accepts present ones", () => {
    const definitions = [parameter("quality", "string", { required: true })];

    expect(validate(definitions, {})).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({
        parameter: "quality",
        code: "MISSING_REQUIRED_PARAMETER",
      })],
    });
    expect(validate(definitions, { quality: "high" })).toMatchObject({
      valid: true,
      parameters: { quality: "high" },
    });
  });

  it("rejects unknown public parameters", () => {
    const result = validate([parameter("width", "integer")], { foo: "bar" });
    expect(result).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({
        parameter: "foo",
        code: "UNKNOWN_PARAMETER",
        value: "bar",
      })],
    });
  });

  it.each([
    ["string", "text", true],
    ["string", 5, false],
    ["number", 1.5, true],
    ["number", "1.5", false],
    ["integer", 4, true],
    ["integer", 4.5, false],
    ["integer", "4", false],
    ["boolean", true, true],
    ["boolean", "true", false],
    ["array", ["a"], true],
    ["array", "a", false],
  ])("validates %s value %p", (type, value, isValid) => {
    const result = validate([parameter("value", type as ModelParameter["type"])], {
      value,
    });
    expect(result.valid).toBe(isValid);
    if (!isValid) {
      expect(result).toMatchObject({
        valid: false,
        errors: [expect.objectContaining({
          parameter: "value",
          code: "INVALID_TYPE",
          expected: type,
        })],
      });
    }
  });

  it("accepts enum members and reports the supplied and allowed values otherwise", () => {
    const definition = parameter("aspectRatio", "string", {
      enum: ["1:1", "16:9", "9:16"],
    });

    expect(validate([definition], { aspectRatio: "16:9" }).valid).toBe(true);
    expect(validate([definition], { aspectRatio: "4:3" })).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({
        parameter: "aspectRatio",
        code: "INVALID_ENUM_VALUE",
        value: "4:3",
        expected: ["1:1", "16:9", "9:16"],
      })],
    });
  });

  it.each([
    [1, true],
    [12, true],
    [0, false],
    [13, false],
  ])("validates numeric boundaries for %p", (value, isValid) => {
    const result = validate(
      [parameter("steps", "integer", { constraints: { min: 1, max: 12 } })],
      { steps: value },
    );
    expect(result.valid).toBe(isValid);
    if (!isValid) expect(result).toMatchObject({ valid: false, errors: [expect.objectContaining({ parameter: "steps" })] });
  });

  it("enforces string length and pattern constraints", () => {
    const definition = parameter("code", "string", {
      constraints: { minLength: 2, maxLength: 4, pattern: "^[A-Z]+$" },
    });

    expect(validate([definition], { code: "AB" }).valid).toBe(true);
    expect(validate([definition], { code: "A" })).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({ code: "MINIMUM_LENGTH" })],
    });
    expect(validate([definition], { code: "ABCDE" })).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({ code: "MAXIMUM_LENGTH" })],
    });
    expect(validate([definition], { code: "Ab" })).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({ code: "PATTERN_MISMATCH" })],
    });
  });

  it("enforces array item-count constraints without inventing item types", () => {
    const definition = parameter("tags", "array", {
      constraints: { minItems: 1, maxItems: 2 },
    });

    expect(validate([definition], { tags: ["a"] }).valid).toBe(true);
    expect(validate([definition], { tags: [] })).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({ code: "MINIMUM_ITEMS" })],
    });
    expect(validate([definition], { tags: [1, 2, 3] })).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({ code: "MAXIMUM_ITEMS" })],
    });
  });

  it("validates common prompt separately and trims valid prompt text", () => {
    expect(validate([], {}, "  make an image  ")).toEqual({
      valid: true,
      prompt: "make an image",
      parameters: {},
    });
    expect(validate([], {}, "   ")).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({
        parameter: "prompt",
        code: "INVALID_PROMPT",
      })],
    });
    expect(validate([], {}, 12)).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({ parameter: "prompt", value: 12 })],
    });
  });

  it("reports malformed parameters input and invalid registry patterns consistently", () => {
    expect(validate([], [], "prompt")).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({
        parameter: "parameters",
        code: "INVALID_PARAMETERS",
      })],
    });
    expect(
      validate(
        [parameter("text", "string", { constraints: { pattern: "[" } })],
        { text: "value" },
      ),
    ).toMatchObject({
      valid: false,
      errors: [expect.objectContaining({
        parameter: "text",
        code: "INVALID_DEFINITION",
      })],
    });
  });
});
