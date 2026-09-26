# AI Media Platform - Development Guidelines

## Project Goal

Build a small production-minded AI media platform that provides a
unified interface for AI media generation providers.

The initial MVP supports image generation through a single external
AI provider.

## Tech Stack

- TypeScript
- Node.js
- Express
- MongoDB
- fal.ai as the initial AI provider

## Architecture

The initial request flow is:

Developer
→ REST API
→ Controller
→ Service
→ AIProvider
→ FalAIProvider
→ fal.ai
→ Response

## Architecture Rules

- Keep the MVP simple.
- Do not introduce microservices.
- Do not introduce an infrastructure API gateway.
- Do not add Redis, queues, MCP, or multiple providers until they are
  actually required.
- Keep business logic out of controllers.
- Controllers are responsible for HTTP concerns.
- Services contain application/business logic.
- External AI provider communication belongs in the provider layer.
- The core application should depend on the AIProvider abstraction,
  not directly on a specific provider.
- Provider-specific implementation details must stay inside provider
  adapters.

## Development Principles

- Prefer simple solutions over premature abstraction.
- Do not create files, folders, or layers without a reason.
- Do not rewrite working code unnecessarily.
- Preserve existing architecture unless there is a strong reason to
  change it.
- Use TypeScript strictly.
- Keep functions focused and easy to understand.
- Handle errors explicitly.
- Validate external input.
- Never expose secrets or API keys in source code.

## Working Style

Before making significant architectural changes:

1. Explain the proposed change.
2. Explain why it is needed.
3. Identify what files will be affected.
4. Wait for approval if the change affects the architecture.

For normal implementation tasks, make the smallest reasonable change.

After implementation:
- Explain what was changed.
- Explain important design decisions.
- Mention any assumptions.
- Mention tests that were run or still need to be run.

## Code Changes

For implementation tasks:

- Prefer proposing changes before applying them when the environment
  supports reviewable patches.
- Keep changes limited to the requested task.
- Do not modify unrelated files.
- Do not introduce new dependencies unless necessary.
- Do not make architectural changes without explaining them first.
- After making changes, summarize the files changed and why.