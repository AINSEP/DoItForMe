# Voice input and output · 2026-12-01

Branch `cloud/voice`, based on `origin/main`.

## Built

- Main Chat and the docked assistant share a push-to-talk microphone. Hold the mic or Alt+Shift+V and release to append the transcript to the current draft. The regular composer controls when to send it.
- Settings → Voice configures microphone transcription, spoken replies, and voice-note transcription independently. All three start Off. Enable the bundled On-device browser speech or OpenAI Voice plugin in Agent Plugins. OpenAI Voice uses a saved key from the DIFM vault. On-device recognition uses the browser language and requires on-device support and its language pack. On-device playback uses local browser voices.
- The selected spoken reply provider reads new successful chat replies. Voice and speed apply to playback. Use Play reply to replay the latest reply or resume when the browser blocks autoplay, and Stop playback to stop it.
- Paired Telegram and WhatsApp voice notes use a server transcription provider. The host checks the channel pairing and deduplicates the message before downloading the audio. It opens a channel-titled Chat with the transcript and passes that text to an eligible selected agent. Voice transcripts use the messaging turn's existing restrictions on external writes.
- Voice notes are processed while the host is running. Pending notes are held in memory. If the host closes during processing or a download or transcription fails, send the note again. Recordings are limited to one minute and clips to 2 MB. If the active agent cannot accept a messaging turn, the stored transcript is available in Chat.

## Owner browser-mode hand-check · unverified

Use a disposable profile and a browser on the same machine as the loopback host. Start with `npm run dev`. Choose a signed-in, compatible local agent in Chat. For provider checks, use a working test key and a host that can reach the selected provider and messaging services.

### Agent Plugins and vault

- [ ] Follow **Settings → Voice → Agent Plugins**. In the bundled list, toggle **Enable On-device browser speech** and **Enable OpenAI Voice** on and off. Verify each enabled provider appears only in the appropriate Voice fields. Disable a selected provider, return to Voice, and verify it shows as unavailable. Re-enable it.
- [ ] Follow **Secrets** under Provider credentials. Choose **Add secret**, fill **Label** and **Secret value**, check the reveal and mask control, and try **Cancel**. Reopen the form and choose **Save secret** with a test key. Verify the saved row masks the value and that Voice shows only the label and masked suffix.
- [ ] Bind the saved key through the **OpenAI Voice · OpenAI API key** dropdown and **Save voice settings**. Verify Secrets reports the plugin under **Used by**. Try **Rotate**, **New secret value**, masking, **Cancel**, and **Save new value**. Confirm the next clip uses the replacement key. Try **Delete**, cancel the inline confirmation once, then use **Delete secret** on a disposable key. Confirm the deleted key stops working and can be replaced by a different saved key.

### Voice settings

- [ ] Open the **Voice** tab and verify **Microphone provider**, **Voice-note transcription provider**, and **Spoken reply provider** start **Off** in a fresh profile. Exercise Off and each enabled option. Verify browser speech is excluded from the voice-note picker.
- [ ] With browser speech selected for the microphone, use **Prepare on-device speech** and check the busy state and result. Try a supported language and a browser or language with unavailable on-device recognition. Check that the browser option stays local and shows an error when it cannot recognize locally.
- [ ] With spoken replies selected, exercise **Voice**, including **Provider default**, and the **Speed** field at 0.5, 1, and 2. Try empty and out-of-range speeds and confirm the form rejects them. Switch providers and choose a voice from the new list. In a browser without local voices, check the unavailable-voice playback error.
- [ ] Exercise **No saved key**, a missing key, and a working key in the provider credential dropdown. Exercise **Save voice settings** with and without changes, then reload and verify the saved selectors, voice, speed, and key reference. The tab and vault forms are inline.

### Main Chat and docked assistant

- [ ] In **Chat**, type an initial draft, hold **Hold to talk** with a mouse or touch, speak, and release. On the browser permission prompt, try **Block** once, reset the site's microphone permission, then try **Allow**. If permission completes after you release, hold again. Check the listening and transcribing indicators. Verify the text appends to the draft, can be edited, and appears in the run only after **Send**.
- [ ] Repeat with Alt+Shift+V with the cursor in the draft and with Space and Enter focused on **Hold to talk**. Keep the shortcut held long enough to produce key repeats and verify one transcript. Release a modifier before V. While recording, try Esc, tab or window blur, an empty recording, and a conversation change. Verify canceled audio is discarded. With voice Off or a key missing, check the error and **Voice settings** link.
- [ ] From another page, use **Open assistant** and repeat the microphone, shortcut, draft editing, and **Send** checks in the dock. While recording, try **Close assistant**. Verify the hidden dock does not capture the shortcut and another chat does not receive the old transcript. Use **Expand to Chat** and check that the current draft stays with its conversation.
- [ ] Enable spoken replies. Send a prompt that returns a short plain-text answer and check that playback starts once on completion. Change the voice and speed, then repeat with a long reply. Exercise **Stop playback** during generation and during playback. Test **Play reply** after stopping and after disabling autoplay in browser site settings. Verify no replay when opening conversation history. Turn spoken replies **Off**, then send another prompt. Check canceled or failed replies and Start recording while playback is active. Repeat on the dock.

### Telegram and WhatsApp

- [ ] Enable both channel plugins. Open **Settings → Messaging**. For Telegram, check **Bot token**, the mask toggle, and **Connect bot**. For WhatsApp, check **WhatsApp Cloud API credentials**, the mask toggle, and **Connect business number**. Use the plugin setup instructions to configure the signed WhatsApp callback. Verify a bad credential produces a clear connection error.
- [ ] For each channel, use **Get a pairing code**, select the read-only code field, and try **Get a new code**. Pair with the latest code and verify the **Paired** status. Test **Unpair** and **Disconnect** after the inbound checks.
- [ ] With **Voice-note transcription provider** set to OpenAI Voice and the saved vault key selected, send one short voice note to each paired account. Reopen the app tab if needed, then use **Show conversations** and select the new channel-titled chat. Compare the transcript with the audio and verify it is the user prompt in a single run. Send a second note while a channel turn is running and check that both transcripts appear. In a voice note, say “approve” or “reject” and verify no review decision is recorded.
- [ ] Try an unpaired sender, a forwarded note, a repeated delivery of the same event, and an invalid webhook signature. Verify none adds a new run. Check **Off**, a bad provider key, and an oversized clip. Verify an unusable clip does not start a run and a provider or clip failure appears on the paired channel in Messaging. With a working key, send the note again and check recovery. Confirm existing text and quoted approval workflows with each channel.

## Verification

`npm run gates` passed. Live browser, microphone, playback, credential, and channel flows are pending owner hand-check.
