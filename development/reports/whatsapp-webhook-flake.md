# WhatsApp webhook fixture timing

Baseline commit `35f59a63a0a29c19993b874d6bf510211fccef10` was `origin/main`.

- The unchanged fixture failed 57 of 64 runs with up to 12 workers on four CPUs while CI checks ran. Five failures occurred during webhook calls.
- An in-memory diagnostic recorded only timeout classifications. In eight runs with up to four workers, three hit the 5,000 ms connection deadline. Two stopped at the forged-webhook assertion and one stopped while replying. All five serial diagnostic runs passed.
- The host starts a fresh scoped child per call to isolate credentials and approvals. Competing test processes delayed startup past the connection deadline, before the webhook handler could check the event. The fixture now runs after the parallel desktop batch with the same loader, assertions and production deadlines.
- A runner check verified that each discovered test was scheduled once. A failed desktop batch still scheduled the WhatsApp fixture and returned failure.
- The upstream capability index and table confirmed that the test already exercises the published server and scoped caller.
