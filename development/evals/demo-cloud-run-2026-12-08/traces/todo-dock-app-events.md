# Trace · demo-script-todo-dock · claude

Times are elapsed from the first prompt. App-wire and CLI records may describe the same tool call.

## Turns and visible routes

```
{
  "turnSeconds": [
    7.1,
    3.8,
    1.8
  ],
  "routes": [
    {
      "hash": "#/tasks",
      "at": 1796752872606,
      "actor": "harness"
    },
    {
      "hash": "#/tasks?task=b90c347c-41c2-4ff3-80ab-8c920e2815bb",
      "at": 1796752889877,
      "actor": "assistant"
    }
  ],
  "approvals": []
}
```

## Tool calls

### 1. invoke · +12.57s · 49 ms · App wire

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

### 2. invoke · +18.95s · 99 ms · App wire

```
{
  "command": "task.update",
  "input": {
    "id": "b90c347c-41c2-4ff3-80ab-8c920e2815bb",
    "status": "done"
  }
}
```

### 3. invoke · +23.04s · 11 ms · App wire

```
{
  "command": "task.open",
  "input": {
    "id": "b90c347c-41c2-4ff3-80ab-8c920e2815bb"
  }
}
```

## Engine lifecycle

```
[
  {
    "time": "+9.47s",
    "runId": "2f5c133d-3d94-4aa7-b86c-d19fadef72aa",
    "event": "start",
    "data": {
      "runId": "2f5c133d-3d94-4aa7-b86c-d19fadef72aa",
      "contextRef": "desktop-chat",
      "agentId": "claude"
    }
  },
  {
    "time": "+11.28s",
    "runId": "2f5c133d-3d94-4aa7-b86c-d19fadef72aa",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "starting_model",
      "model": "cloud-demo-fixture"
    }
  },
  {
    "time": "+11.85s",
    "runId": "2f5c133d-3d94-4aa7-b86c-d19fadef72aa",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "initializing",
      "sessionId": "1b44df67-c8be-4e74-91e8-c413922d6b43",
      "childPid": 9910
    }
  },
  {
    "time": "+12.74s",
    "runId": "2f5c133d-3d94-4aa7-b86c-d19fadef72aa",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "model",
      "model": "cloud-demo-fixture",
      "childPid": 9910
    }
  },
  {
    "time": "+12.89s",
    "runId": "2f5c133d-3d94-4aa7-b86c-d19fadef72aa",
    "event": "end",
    "data": {
      "status": "succeeded"
    }
  },
  {
    "time": "+17.13s",
    "runId": "b134e4ae-f4df-48dd-b46f-6c9cc899060a",
    "event": "start",
    "data": {
      "runId": "b134e4ae-f4df-48dd-b46f-6c9cc899060a",
      "contextRef": "desktop-chat",
      "agentId": "claude"
    }
  },
  {
    "time": "+17.68s",
    "runId": "b134e4ae-f4df-48dd-b46f-6c9cc899060a",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "starting_model",
      "model": "cloud-demo-fixture"
    }
  },
  {
    "time": "+18.25s",
    "runId": "b134e4ae-f4df-48dd-b46f-6c9cc899060a",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "initializing",
      "sessionId": "1b44df67-c8be-4e74-91e8-c413922d6b43",
      "childPid": 10046
    }
  },
  {
    "time": "+19.12s",
    "runId": "b134e4ae-f4df-48dd-b46f-6c9cc899060a",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "model",
      "model": "cloud-demo-fixture",
      "childPid": 10046
    }
  },
  {
    "time": "+19.30s",
    "runId": "b134e4ae-f4df-48dd-b46f-6c9cc899060a",
    "event": "end",
    "data": {
      "status": "succeeded"
    }
  },
  {
    "time": "+22.55s",
    "runId": "0077417a-856f-4aec-80b2-cd042f8ce973",
    "event": "start",
    "data": {
      "runId": "0077417a-856f-4aec-80b2-cd042f8ce973",
      "contextRef": "desktop-chat",
      "agentId": "claude"
    }
  },
  {
    "time": "+22.72s",
    "runId": "0077417a-856f-4aec-80b2-cd042f8ce973",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "starting_model",
      "model": "cloud-demo-fixture"
    }
  },
  {
    "time": "+22.96s",
    "runId": "0077417a-856f-4aec-80b2-cd042f8ce973",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "initializing",
      "sessionId": "1b44df67-c8be-4e74-91e8-c413922d6b43",
      "childPid": 10101
    }
  },
  {
    "time": "+23.09s",
    "runId": "0077417a-856f-4aec-80b2-cd042f8ce973",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "model",
      "model": "cloud-demo-fixture",
      "childPid": 10101
    }
  },
  {
    "time": "+23.27s",
    "runId": "0077417a-856f-4aec-80b2-cd042f8ce973",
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
    "at": "2026-12-08T18:01:19.046Z",
    "tool": "task.create",
    "source": "command",
    "approval": "not-required",
    "outcome": "completed",
    "duration_ms": 138
  },
  {
    "at": "2026-12-08T18:01:25.428Z",
    "tool": "task.update",
    "source": "command",
    "approval": "not-required",
    "outcome": "completed",
    "duration_ms": 178
  },
  {
    "at": "2026-12-08T18:01:29.539Z",
    "tool": "task.open",
    "source": "command",
    "approval": "not-required",
    "outcome": "completed",
    "duration_ms": 30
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
