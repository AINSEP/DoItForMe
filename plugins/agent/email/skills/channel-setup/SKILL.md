---
name: channel-setup
description: Connect a dedicated email inbox and pair one authenticated sender for threaded replies.
---

1. Use a dedicated mailbox with password or app-password IMAP and SMTP access. Enable TLS for IMAP and use implicit TLS or required STARTTLS for SMTP. The incoming mail service must add the first `Authentication-Results` header in the inbox, remove forged results at its trust boundary, and report an aligned DMARC pass for legitimate paired mail. Use a sender provider that enforces ownership of the complete From address. DMARC authenticates the domain, so the sender provider's address controls are part of the trust model. Ask your mail administrator for the trusted `authserv-id`.
2. Enable Email in Plugins. Open Settings → Messaging → Connect mailbox. In **Email API keys**, paste this shape as one line and save. Both `port` fields are optional. IMAP defaults to 993. SMTP defaults to 465 for `"tls"` and 587 for `"starttls"`.

   ```json
   {"address":"difm@example.net","imap":{"host":"imap.example.net","port":993,"user":"difm@example.net","password":"…"},"smtp":{"host":"smtp.example.net","port":587,"security":"starttls","user":"difm@example.net","password":"…"},"authservId":"mx.example.net"}
   ```

3. Get a pairing code. Send it as the subject or the plain-text body of a new message from the owner address to the connected mailbox within five minutes. The sender must pass the inbox's authentication check. Keep Do It For Me running and allow the next IMAP poll.
4. Send a short prompt from the paired From address. Do It For Me reads fresh messages in INBOX, opens a chat, and with a compatible agent sends its answer by SMTP using the incoming Message-ID and thread headers. Use Reply in your email client to continue the email thread. Each received message also appears as its own chat in Do It For Me. Use `approve` or `reject` as the reply body to act on a linked review.
5. For a separate outbound message, ask the Do It For Me assistant to send exact text to Email. Review the paired address and message in the approval. A successful result means the SMTP server accepted the mail. For an unknown outcome, check the recipient inbox and mail server before attempting another send.

[RFC 8601 mail authentication trust boundary](https://www.rfc-editor.org/rfc/rfc8601#section-5), [DMARC alignment](https://www.rfc-editor.org/rfc/rfc7489#section-3.1).
