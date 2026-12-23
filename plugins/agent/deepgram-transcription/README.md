# Deepgram Transcription

This bundled plugin is the manifest and guidance for Deepgram transcription. The desktop host calls `@jini-ai/voice/providers/deepgram`, which uploads a user-approved Library audio or video file to Deepgram's prerecorded speech API and returns time-coded segments. The host saves them as WebVTT. Enable the plugin and connect a project API key through the secure credential card before transcribing.

The provider accepts detected audio and video formats up to 100 MiB, subject to Deepgram's supported formats and project limits. The provider returns speaker numbers when available. Its current model uses Deepgram's default English recognition.
