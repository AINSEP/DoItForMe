---
name: generate-video
description: Generate a DeepInfra video from text or animate a Library image, then save the clip in Library Media.
---

Use `execute_delegated_tool` with command `video.generate` and an input object containing the prompt. Optional fields are `model` (use the listed video model), `seconds` (1–10, default 5), `resolution` (`720p` or `1080p`), `aspectRatio` (`16:9`, `9:16`, `1:1`, `4:3`, `3:4`, `3:2`, `2:3`), `seed` (nonnegative 32-bit integer), and `imageReference` (an attached, shared, or chat-linked Library image as the first frame). The source image can determine the final aspect ratio.

Use `ui.open_keys` to open API Keys if DeepInfra needs connecting. The app shows the estimate and waits for approval before submitting. After submission, wait for the app to poll and save the video in Library Media. Report the Library reference. If polling fails or is canceled, advise checking provider history for the existing job before attempting another generation.
