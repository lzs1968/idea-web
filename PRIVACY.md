# Privacy

This project is designed to run locally.

## What Stays Local

- LLM requests are sent to the configured Ollama endpoint, which defaults to `http://localhost:11434`.
- Canvas history and generated terms are stored in the browser's `localStorage`.
- Environment variables are read only by the local Node.js server.

## What Is Not Included

- No cloud LLM API key is required.
- No analytics or telemetry scripts are included.
- No user account system is included.
- No server-side database is included.

## Before Publishing

Before pushing to a public repository, check:

- Do not commit `.env`.
- Do not commit screenshots that contain personal information.
- Do not commit local absolute paths from your machine.
- Do not commit browser exports, chat logs, or test data that may contain private prompts.

The current `.gitignore` already excludes `.env`, `.env.*`, logs, caches, and temporary folders.
