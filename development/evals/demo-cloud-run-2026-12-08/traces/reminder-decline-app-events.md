# Trace · demo-script-reminder-decline · claude

Times are elapsed from the first prompt. App-wire and CLI records may describe the same tool call.

## Turns and visible routes

```
{
  "turnSeconds": [],
  "routes": [
    {
      "hash": "#/schedules",
      "at": 1796752957291,
      "actor": "harness"
    }
  ],
  "approvals": []
}
```

## Tool calls

### 1. invoke · +9.47s · 2928 ms · App wire

```
{
  "command": "schedule.create",
  "input": {
    "text": "Bring the demo adapter",
    "at": "2026-12-09T09:00:00-08:00"
  }
}
```

**Error**

```
Tool execution cancelled.
```

## Engine lifecycle

```
[
  {
    "time": "+7.17s",
    "runId": "4d93b12e-dbd8-4c3f-b2e7-b7231059ec98",
    "event": "start",
    "data": {
      "runId": "4d93b12e-dbd8-4c3f-b2e7-b7231059ec98",
      "contextRef": "desktop-chat",
      "agentId": "claude"
    }
  },
  {
    "time": "+8.60s",
    "runId": "4d93b12e-dbd8-4c3f-b2e7-b7231059ec98",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "starting_model",
      "model": "cloud-demo-fixture"
    }
  },
  {
    "time": "+8.99s",
    "runId": "4d93b12e-dbd8-4c3f-b2e7-b7231059ec98",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "initializing",
      "sessionId": "3abff691-541f-48bf-9c5b-0aea44358e31",
      "childPid": 18270
    }
  },
  {
    "time": "+12.68s",
    "runId": "4d93b12e-dbd8-4c3f-b2e7-b7231059ec98",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "model",
      "model": "cloud-demo-fixture",
      "childPid": 18270
    }
  },
  {
    "time": "+12.78s",
    "runId": "4d93b12e-dbd8-4c3f-b2e7-b7231059ec98",
    "event": "end",
    "data": {
      "status": "canceled"
    }
  }
]
```

## App command activity

```
[
  {
    "at": "2026-12-08T18:02:42.216Z",
    "tool": "schedule.create",
    "source": "command",
    "approval": "abandoned",
    "outcome": "cancelled",
    "duration_ms": 3030
  }
]
```

## Engine reasoning made visible

The engine exposed no reasoning summary or thinking block for this run.

## Assistant responses

### Turn 1

```
Scripted fixture actions only. This is not an AI result.
```

## Gap analysis

- **(e) Guidance gap.** #1 invoke: "Tool execution cancelled." Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(f) Engine or harness problem.** Consent preconditions failed: sql:schedule.create started (1 rows; first = -1). No consent was sent. Proposed fix: Inspect the renderer, engine and bridge timeline and correct the failing integration.
