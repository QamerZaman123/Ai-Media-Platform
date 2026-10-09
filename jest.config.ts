import { createDefaultPreset } from "ts-jest";
import type { Config } from "jest";

const tsJestTransformCfg = createDefaultPreset({
tsconfig: {
module: "CommonJS",
esModuleInterop: true,
},
}).transform;

const config: Config = {
testEnvironment: "node",
transform: {
...tsJestTransformCfg,
},
roots: ["<rootDir>/tests"],
testMatch: ["**/*.test.ts"],
clearMocks: true,
};

export default config;