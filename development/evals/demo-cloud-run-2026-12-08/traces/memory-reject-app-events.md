# Trace · demo-script-memory-reject · claude

Times are elapsed from the first prompt. App-wire and CLI records may describe the same tool call.

## Turns and visible routes

```
{
  "turnSeconds": [
    4.4,
    2.4
  ],
  "routes": [
    {
      "hash": "#/memory",
      "at": 1796752927501,
      "actor": "harness"
    }
  ],
  "approvals": []
}
```

## Tool calls

### 1. invoke · +9.37s · 33 ms · App wire

```
{
  "command": "memory.propose",
  "input": {
    "kind": "preference",
    "text": "I prefer demo checklists in three bullets."
  }
}
```

### 2. invoke · +21.29s · 71 ms · App wire

```
{
  "command": "memory.search",
  "input": {
    "query": "demo checklist three bullets"
  }
}
```

## Engine lifecycle

```
[
  {
    "time": "+6.74s",
    "runId": "bf88eee9-b240-42c9-94bc-9566c2e7eb76",
    "event": "start",
    "data": {
      "runId": "bf88eee9-b240-42c9-94bc-9566c2e7eb76",
      "contextRef": "desktop-chat",
      "agentId": "claude"
    }
  },
  {
    "time": "+8.64s",
    "runId": "bf88eee9-b240-42c9-94bc-9566c2e7eb76",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "starting_model",
      "model": "cloud-demo-fixture"
    }
  },
  {
    "time": "+9.07s",
    "runId": "bf88eee9-b240-42c9-94bc-9566c2e7eb76",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "initializing",
      "sessionId": "f910af81-e738-45ed-b3c7-d4ee025680c6",
      "childPid": 21412
    }
  },
  {
    "time": "+9.48s",
    "runId": "bf88eee9-b240-42c9-94bc-9566c2e7eb76",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "model",
      "model": "cloud-demo-fixture",
      "childPid": 21412
    }
  },
  {
    "time": "+9.58s",
    "runId": "bf88eee9-b240-42c9-94bc-9566c2e7eb76",
    "event": "end",
    "data": {
      "status": "succeeded"
    }
  },
  {
    "time": "+20.42s",
    "runId": "3e3ced25-1263-4a9e-8a0f-c3a2f623cfc3",
    "event": "start",
    "data": {
      "runId": "3e3ced25-1263-4a9e-8a0f-c3a2f623cfc3",
      "contextRef": "desktop-chat",
      "agentId": "claude"
    }
  },
  {
    "time": "+20.58s",
    "runId": "3e3ced25-1263-4a9e-8a0f-c3a2f623cfc3",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "starting_model",
      "model": "cloud-demo-fixture"
    }
  },
  {
    "time": "+20.93s",
    "runId": "3e3ced25-1263-4a9e-8a0f-c3a2f623cfc3",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "initializing",
      "sessionId": "7f790997-b0b7-4a6f-9ed3-6d8048cb097f",
      "childPid": 21618
    }
  },
  {
    "time": "+21.52s",
    "runId": "3e3ced25-1263-4a9e-8a0f-c3a2f623cfc3",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "model",
      "model": "cloud-demo-fixture",
      "childPid": 21618
    }
  },
  {
    "time": "+21.78s",
    "runId": "3e3ced25-1263-4a9e-8a0f-c3a2f623cfc3",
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
    "at": "2026-12-08T18:02:13.299Z",
    "tool": "memory.propose",
    "source": "command",
    "approval": "not-required",
    "outcome": "completed",
    "duration_ms": 76
  },
  {
    "at": "2026-12-08T18:02:25.211Z",
    "tool": "memory.search",
    "source": "command",
    "approval": "not-required",
    "outcome": "completed",
    "duration_ms": 159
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
