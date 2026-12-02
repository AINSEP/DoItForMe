---
name: transcribe-recordings
description: Connect Deepgram and make a timestamped transcript from a user-selected Library recording.
---

Use `list_transcription_providers` to check whether Deepgram Transcription is enabled and has a vault credential. If the user wants to connect it, open `credential_save` with `{"pluginId":"deepgram-transcription","target":"api-key"}`. The user enters the key in the secure card. Ask for neither a key nor an API endpoint in chat.

Use `library_transcribe` with the `LIB:` reference from the current user message or attachment and provider `deepgram-transcription`. The app shows the file and destination for approval. Stop if the user declines. If the provider returns no speech, report that outcome. After a failure ask before retrying the upload. An accepted upload may have incurred a provider charge even if no transcript was saved.

The output is a WebVTT in Library. Its speaker numbers label voices within that file. A speaker number alone does not establish a person's name.
