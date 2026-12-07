export type ParameterType = "string" | "number" | "integer" | "boolean" | "array";

export interface ModelParameter {
  name: string;
  type: ParameterType;
  description?: string;
  required: boolean;
  default?: unknown;
  enum?: unknown[];
  constraints?: {
    min?: number;
    max?: number;
    minLength?: number;
    maxLength?: number;
    minItems?: number;
    maxItems?: number;
    pattern?: string;
  };
}

export interface AvailableModel {
  name: string;
  slug: string;
  description?: string;
  modality: "image";
  capabilities: string[];
  parameters: ModelParameter[];
  providers: string[];
}

export interface GenerationResponse {
  id: string;
  prompt: string;
  status: "processing" | "succeeded" | "failed";
  image?: string;
  downloadUrl?: string;
  model?: string;
}

export interface GenerationHistoryItem extends GenerationResponse {
  provider: string;
  createdAt: string;
}

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api/v1"
).replace(/\/$/, "");

interface ApiEnvelope<T> {
  data?: T;
  error?: { code?: string; message?: string; details?: unknown };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new Error(`Cannot reach the API at ${API_BASE_URL}. Check that the backend is running.`);
  }

  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!response.ok) {
    throw new Error(payload.error?.message || `The API returned HTTP ${response.status}.`);
  }
  if (payload.data === undefined) throw new Error("The API response did not contain data.");
  return payload.data;
}

export function listModels(): Promise<AvailableModel[]> {
  return request<AvailableModel[]>("/models");
}

export function getModel(slug: string): Promise<AvailableModel> {
  return request<AvailableModel>(`/models/${encodeURIComponent(slug)}`);
}

export function createGeneration(body: {
  prompt: string;
  model: string;
  provider: string;
  parameters: Record<string, unknown>;
}): Promise<GenerationResponse> {
  return request<GenerationResponse>("/generations", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function listGenerations(): Promise<GenerationHistoryItem[]> {
  return request<GenerationHistoryItem[]>("/generations");
}
