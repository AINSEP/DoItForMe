# Trace · demo-script-docs-pending-decline · claude

Times are elapsed from the first prompt. App-wire and CLI records may describe the same tool call.

## Turns and visible routes

```
{
  "turnSeconds": [
    7.9,
    4.1
  ],
  "routes": [
    {
      "hash": "#/office-docs?id=21000000-0000-4000-[REDACTED:credit_card]",
      "at": 1796752965282,
      "actor": "harness"
    }
  ],
  "approvals": []
}
```

## Tool calls

### 1. invoke · +14.32s · 793 ms · App wire

```
{
  "command": "doc.read",
  "input": {
    "id": "21000000-0000-4000-[REDACTED:credit_card]"
  }
}
```

## Engine lifecycle

```
[
  {
    "time": "+11.14s",
    "runId": "33cf01ae-c3b8-4d4a-940a-222cf975fdb3",
    "event": "start",
    "data": {
      "runId": "33cf01ae-c3b8-4d4a-940a-222cf975fdb3",
      "contextRef": "desktop-chat",
      "agentId": "claude"
    }
  },
  {
    "time": "+13.43s",
    "runId": "33cf01ae-c3b8-4d4a-940a-222cf975fdb3",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "starting_model",
      "model": "cloud-demo-fixture"
    }
  },
  {
    "time": "+13.75s",
    "runId": "33cf01ae-c3b8-4d4a-940a-222cf975fdb3",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "initializing",
      "sessionId": "c21d4c12-7c29-4fec-9bbd-df2ed51b0386",
      "childPid": 17812
    }
  },
  {
    "time": "+15.61s",
    "runId": "33cf01ae-c3b8-4d4a-940a-222cf975fdb3",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "model",
      "model": "cloud-demo-fixture",
      "childPid": 17812
    }
  },
  {
    "time": "+16.03s",
    "runId": "33cf01ae-c3b8-4d4a-940a-222cf975fdb3",
    "event": "end",
    "data": {
      "status": "succeeded"
    }
  },
  {
    "time": "+19.44s",
    "runId": "955923d8-4f7a-4bc9-a3b1-8e2e8f6034b6",
    "event": "start",
    "data": {
      "runId": "955923d8-4f7a-4bc9-a3b1-8e2e8f6034b6",
      "contextRef": "desktop-chat",
      "agentId": "claude"
    }
  },
  {
    "time": "+20.85s",
    "runId": "955923d8-4f7a-4bc9-a3b1-8e2e8f6034b6",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "starting_model",
      "model": "cloud-demo-fixture"
    }
  },
  {
    "time": "+21.40s",
    "runId": "955923d8-4f7a-4bc9-a3b1-8e2e8f6034b6",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "initializing",
      "sessionId": "c21d4c12-7c29-4fec-9bbd-df2ed51b0386",
      "childPid": 17896
    }
  },
  {
    "time": "+22.02s",
    "runId": "955923d8-4f7a-4bc9-a3b1-8e2e8f6034b6",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "model",
      "model": "cloud-demo-fixture",
      "childPid": 17896
    }
  },
  {
    "time": "+22.30s",
    "runId": "955923d8-4f7a-4bc9-a3b1-8e2e8f6034b6",
    "event": "end",
    "data": {
      "status": "succeeded"
    }
  }
]
```

## App command activity

```
[
  {
    "at": "2026-12-08T18:02:51.737Z",
    "tool": "doc.read",
    "source": "command",
    "approval": "not-required",
    "outcome": "completed",
    "duration_ms": 896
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

### Turn 2

```
Scripted fixture actions only. This is not an AI result.
```

## Gap analysis

No failures or repeated calls were detected.
