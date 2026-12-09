---
name: generate-images
description: Generate or edit images with FLUX, Qwen Image, or OpenAI and save them in Library Media.
---

Use `execute_delegated_tool` with command `image.generate` and an input object containing the prompt. Optional fields are `provider` (`deepinfra` by default or `openai`), `model`, `size` (`1024x1024`, `1536x1024`, or `1024x1536`), `count` (1–4), `seed` (nonnegative 32-bit integer, DeepInfra only), and `imageReference` (an attached, shared, or chat-linked Library image for editing).

DeepInfra supports `black-forest-labs/FLUX-2-pro` and `Qwen/Qwen-Image-3.0-Pro`. The OpenAI option uses `gpt-image-1.5` at medium quality. To connect either provider, open the API Keys modal via `ui.open_keys`. Ask the user to enter the key there.

The app shows the estimate and exact request for approval. Wait for its result. Completed images appear as image cards and include Library references. If a request fails after approval, check provider history before another generation.
