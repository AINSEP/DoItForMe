# Trace · demo-script-todo-main · claude

Times are elapsed from the first prompt. App-wire and CLI records may describe the same tool call.

## Turns and visible routes

```
{
  "turnSeconds": [
    2.8,
    1.6,
    1.6
  ],
  "routes": [
    {
      "hash": "#/chat",
      "at": 1796752822077,
      "actor": "harness"
    },
    {
      "hash": "#/tasks?task=40703363-3c07-4b78-a572-e4d521135897",
      "at": 1796752831902,
      "actor": "assistant"
    }
  ],
  "approvals": []
}
```

## Tool calls

### 1. invoke · +5.12s · 42 ms · App wire

```
{
  "command": "task.create",
  "input": {
    "typeId": "to-do",
    "title": "Bring the demo adapter",
    "fields": {
      "priority": "high",
      "due-date": "2026-12-09"
    }
  }
}
```

### 2. invoke · +7.70s · 22 ms · App wire

```
{
  "command": "task.update",
  "input": {
    "id": "40703363-3c07-4b78-a572-e4d521135897",
    "status": "done"
  }
}
```

### 3. invoke · +9.61s · 37 ms · App wire

```
{
  "command": "task.open",
  "input": {
    "id": "40703363-3c07-4b78-a572-e4d521135897"
  }
}
```

## Engine lifecycle

```
[
  {
    "time": "+4.01s",
    "runId": "fff775c3-c6e3-4579-93c9-115bb1acfb5c",
    "event": "start",
    "data": {
      "runId": "fff775c3-c6e3-4579-93c9-115bb1acfb5c",
      "contextRef": "desktop-chat",
      "agentId": "claude"
    }
  },
  {
    "time": "+4.67s",
    "runId": "fff775c3-c6e3-4579-93c9-115bb1acfb5c",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "starting_model",
      "model": "cloud-demo-fixture"
    }
  },
  {
    "time": "+4.85s",
    "runId": "fff775c3-c6e3-4579-93c9-115bb1acfb5c",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "initializing",
      "sessionId": "a4206602-442f-46bc-828d-66bb25d16bdf",
      "childPid": 7732
    }
  },
  {
    "time": "+5.20s",
    "runId": "fff775c3-c6e3-4579-93c9-115bb1acfb5c",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "model",
      "model": "cloud-demo-fixture",
      "childPid": 7732
    }
  },
  {
    "time": "+5.24s",
    "runId": "fff775c3-c6e3-4579-93c9-115bb1acfb5c",
    "event": "end",
    "data": {
      "status": "succeeded"
    }
  },
  {
    "time": "+7.08s",
    "runId": "fad1c16f-5b08-4dc2-b560-bfd8bbfe0254",
    "event": "start",
    "data": {
      "runId": "fad1c16f-5b08-4dc2-b560-bfd8bbfe0254",
      "contextRef": "desktop-chat",
      "agentId": "claude"
    }
  },
  {
    "time": "+7.37s",
    "runId": "fad1c16f-5b08-4dc2-b560-bfd8bbfe0254",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "starting_model",
      "model": "cloud-demo-fixture"
    }
  },
  {
    "time": "+7.56s",
    "runId": "fad1c16f-5b08-4dc2-b560-bfd8bbfe0254",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "initializing",
      "sessionId": "a4206602-442f-46bc-828d-66bb25d16bdf",
      "childPid": 7767
    }
  },
  {
    "time": "+7.75s",
    "runId": "fad1c16f-5b08-4dc2-b560-bfd8bbfe0254",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "model",
      "model": "cloud-demo-fixture",
      "childPid": 7767
    }
  },
  {
    "time": "+7.82s",
    "runId": "fad1c16f-5b08-4dc2-b560-bfd8bbfe0254",
    "event": "end",
    "data": {
      "status": "succeeded"
    }
  },
  {
    "time": "+9.21s",
    "runId": "c81b4dee-518b-4785-8402-dfae07a80e49",
    "event": "start",
    "data": {
      "runId": "c81b4dee-518b-4785-8402-dfae07a80e49",
      "contextRef": "desktop-chat",
      "agentId": "claude"
    }
  },
  {
    "time": "+9.28s",
    "runId": "c81b4dee-518b-4785-8402-dfae07a80e49",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "starting_model",
      "model": "cloud-demo-fixture"
    }
  },
  {
    "time": "+9.53s",
    "runId": "c81b4dee-518b-4785-8402-dfae07a80e49",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "initializing",
      "sessionId": "a4206602-442f-46bc-828d-66bb25d16bdf",
      "childPid": 7784
    }
  },
  {
    "time": "+9.67s",
    "runId": "c81b4dee-518b-4785-8402-dfae07a80e49",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "model",
      "model": "cloud-demo-fixture",
      "childPid": 7784
    }
  },
  {
    "time": "+9.78s",
    "runId": "c81b4dee-518b-4785-8402-dfae07a80e49",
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
    "at": "2026-12-08T18:00:27.124Z",
    "tool": "task.create",
    "source": "command",
    "approval": "not-required",
    "outcome": "completed",
    "duration_ms": 73
  },
  {
    "at": "2026-12-08T18:00:29.705Z",
    "tool": "task.update",
    "source": "command",
    "approval": "not-required",
    "outcome": "completed",
    "duration_ms": 42
  },
  {
    "at": "2026-12-08T18:00:31.626Z",
    "tool": "task.open",
    "source": "command",
    "approval": "not-required",
    "outcome": "completed",
    "duration_ms": 47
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

### Turn 3

```
Scripted fixture actions only. This is not an AI result.
```

## Gap analysis

No failures or repeated calls were detected.
