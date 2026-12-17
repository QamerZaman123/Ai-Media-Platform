# AI Media Platform

A self-hosted image-generation platform with a provider-agnostic REST API and a browser-based playground. Configure your own AI provider and Cloudinary credentials, then generate, browse, and download images from your own deployment.

> **Status:** Actively under development. The platform currently supports AI image generation through multiple provider integrations, with plans to expand into a broader AI media generation platform. User authentication and authorization are not yet implemented, so generation history is shared across the running application instance and visible to anyone who can access it.

## Features

- One API for image models exposed through multiple AI providers.
- A MongoDB model registry maps logical model names to provider-specific model IDs and parameter mappings.
- Provider configuration and credentials stay in the backend environment.
- Generated images are stored in Cloudinary; MongoDB stores generation metadata and image URLs.
- A React playground discovers available models, submits prompts, displays recent generations, and offers downloads.
- Unit tests use Jest and can mock provider calls; running the test suite does not require live AI calls.

## Architecture

```text
Browser / API client
        |
        v
Express REST API -> Generation Controller -> Generation Service
                                             |             |
                                             v             v
                                      Model Registry   AIProvider adapter
                                                            |
                                                            v
                                                   External AI provider
                                                            |
                                                            v
                                                   Cloudinary storage
```

The Model Registry contains logical models and their provider-specific implementations. `AI_PROVIDERS` controls which adapters are enabled at runtime; it does not add or change registry records. For a request without an explicit provider, the service uses the first configured provider that has an active implementation for the requested model. If the request names a provider, that implementation is selected explicitly.

## Technology

- Node.js and TypeScript
- Express 5
- MongoDB and Mongoose
- React, Vite, and Tailwind CSS for the frontend
- Provider integrations: fal.ai, Hugging Face, Cloudflare, Pollinations, and Stability AI
- Cloudinary for image storage and download URLs

## Prerequisites

- A supported Node.js release and npm
- A MongoDB connection string
- Credentials for at least one configured AI provider
- A Cloudinary account for saving generated images

Provider accounts may have their own pricing, quotas, and model availability. This application does not provide provider credits.

## Getting started

### 1. Install backend dependencies

From the repository root:

```sh
npm install
```

### 2. Configure the backend

Create the root `.env` from `.env.example` and set `MONGODB_URI`, the provider selection and corresponding credentials, and the Cloudinary values. Keep `.env` private; never commit provider tokens or Cloudinary secrets.

To enable one provider, use the legacy single-provider setting:

```ini
AI_PROVIDER=cloudflare
CLOUDFLARE_ACCOUNT_ID=your-account-id
CLOUDFLARE_API_TOKEN=your-api-token
```

To enable multiple providers, use a comma-separated list. Its order is also the default provider priority when a model has more than one configured implementation:

```ini
AI_PROVIDERS=cloudflare,pollinations,stability
CLOUDFLARE_ACCOUNT_ID=your-account-id
CLOUDFLARE_API_TOKEN=your-api-token
POLLINATIONS_API_KEY=your-api-key
STABILITY_API_KEY=your-api-key
```

Supported provider names and environment credentials:

| Provider | Selection name | Required environment variables |
| --- | --- | --- |
| fal.ai | `fal` | `FAL_KEY` |
| Hugging Face | `huggingface` | `HF_TOKEN` |
| Cloudflare | `cloudflare` | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` |
| Pollinations | `pollinations` | `POLLINATIONS_API_KEY` |
| Stability AI | `stability` | `STABILITY_API_KEY` |

`AI_PROVIDERS` takes precedence over `AI_PROVIDER`. The selected provider names must have their required credentials. Configure Cloudinary on the backend as well:

```ini
CLOUDINARY_CLOUD_NAME=your-cloud-name
CLOUDINARY_API_KEY=your-api-key
CLOUDINARY_API_SECRET=your-api-secret
```

Optional settings:

```ini
PORT=3000
FRONTEND_ORIGINS=http://localhost:5173
```

`FRONTEND_ORIGINS` is a comma-separated list of browser origins allowed by the API. The default is `http://localhost:5173`.

### 3. Seed the model registry

```sh
npm run seed
```

Run the seed after MongoDB is available. It inserts or updates the logical models and provider-specific model mappings used by the API. The seed script is idempotent and can be run again as the registry definitions change.

### 4. Start the backend

```sh
npm run dev
```

The API listens on `http://localhost:3000` by default. Check it with:

```text
GET http://localhost:3000/health
```

### 5. Start the frontend

In a separate terminal:

```sh
cd frontend
npm install
```

Create `frontend/.env` from `frontend/.env.example`. Set the API base URL if the backend is not running at its default address:

```ini
VITE_API_BASE_URL=http://localhost:3000/api/v1
```

Then start the development server:

```sh
npm run dev
```

Open the local URL printed by Vite, usually `http://localhost:5173`.

## API

The API is rooted at `/api/v1`. Responses use a `data` envelope on success and an `error` object on failure.

### List available models

```http
GET /api/v1/models
```

Returns active image models with their public parameters and the configured providers that can serve each model.

### Get model details

```http
GET /api/v1/models/{slug}
```

Example: `GET /api/v1/models/flux`.

### Generate an image

```http
POST /api/v1/generations
Content-Type: application/json
```

Example request:

```json
{
  "prompt": "A cinematic mountain landscape at sunrise",
  "model": "flux",
  "provider": "pollinations",
  "parameters": {
    "width": 1024,
    "height": 1024,
    "seed": 42
  }
}
```

`prompt` is required. `model` is a logical model slug returned by `GET /models`. `provider` is optional; when omitted, configured provider order determines selection if multiple implementations are available. `parameters` are defined and validated by the selected logical model; different models may support different parameters. Omit values the model does not list.

Successful response (`201 Created`):

```json
{
  "data": {
    "id": "generation-id",
    "prompt": "A cinematic mountain landscape at sunrise",
    "status": "succeeded",
    "image": "https://res.cloudinary.com/...",
    "downloadUrl": "https://res.cloudinary.com/...",
    "model": "flux"
  }
}
```

Provider or Cloudinary failures return an error response and mark the saved generation as `failed`; the API does not report a failed provider call as a successful image.

### List recent generations

```http
GET /api/v1/generations
```

Returns up to 50 most recent successful generations for this application instance. There is no account isolation or authentication in the MVP.

### Health check

```http
GET /health
```

## Development

Run backend unit tests:

```sh
npm test
```

Build the backend:

```sh
npm run build
```

Build the frontend from `frontend/`:

```sh
npm run build
```

Provider tests should mock SDK/fetch boundaries. They do not need real API credentials or paid provider calls. End-to-end generation requires valid provider and Cloudinary credentials.

## Security and deployment notes

- Keep backend `.env` files and all provider/Cloudinary credentials private. Only `frontend/.env.example` values prefixed with `VITE_` belong in the browser build; never put secret keys there.
- The frontend calls the backend; provider credentials are not returned by the API.
- Configure `FRONTEND_ORIGINS` for the deployed frontend origin.
- The API has no authentication or per-user history yet. Anyone with access to a deployment can use its configured providers and see its generation history. Deploy it only where that behavior is acceptable.
- The API stores successful images in the configured Cloudinary account. MongoDB stores the prompt, status, provider, model slug, and returned image/download URLs.

## License

This repository currently declares the `ISC` license in `package.json`.
