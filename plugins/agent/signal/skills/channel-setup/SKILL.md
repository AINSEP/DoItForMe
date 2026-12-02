---
name: channel-setup
description: Connect a private Signal account through a self-hosted signal-cli REST endpoint.
---

1. Run a current signal-cli-rest-api instance with a dedicated registered account or a linked device. Configure normal or native mode for HTTP polling. Give DIFM exclusive use of receive for that account and turn off any scheduled receive job. Use a loopback HTTP origin on the DIFM machine or an HTTPS origin you control. For a remote endpoint, restrict access to DIFM through your network or a reverse proxy. A proxy that checks bearer auth can use the optional `bearerToken`.
2. Enable Signal in Plugins. Open Settings → Messaging → Connect Signal account. In **Signal API keys**, enter one line of JSON such as `{"baseUrl":"http://127.0.0.1:8080","number":"+15550102030"}`. Set `number` to your linked account's E.164 number or ACI UUID. Enter a bare origin with any required port. Include `"bearerToken":"…"` if the HTTPS proxy expects it. Save and connect through this modal.
3. Get a pairing code. From your personal Signal account, send the displayed command as a private message to the dedicated account within five minutes. Once paired, send a short direct message. DIFM opens a chat and returns the compatible agent's answer to that Signal account. Keep the endpoint and DIFM running.
4. For a separate outbound message, ask the DIFM assistant to send the exact text to Signal. Review the paired recipient and text in the confirmation. The acceptance receipt contains the signal-cli message timestamp. Check the Signal conversation before attempting another send after an unknown outcome. Use Signal's quote reply with `approve` or `reject` for task review messages.

[signal-cli REST API setup and modes](https://github.com/bbernhard/signal-cli-rest-api), [signal-cli REST API operations](https://bbernhard.github.io/signal-cli-rest-api/).
