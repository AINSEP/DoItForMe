# Trace · demo-script-plate-dock · claude

Times are elapsed from the first prompt. App-wire and CLI records may describe the same tool call.

## Turns and visible routes

```
{
  "turnSeconds": [
    2.3,
    2.6
  ],
  "routes": [
    {
      "hash": "#/dashboard",
      "at": 1796752828152,
      "actor": "harness"
    },
    {
      "hash": "#/office-docs?id=7dda4733-59ba-4f49-be89-f6670a5e1445",
      "at": 1796752843698,
      "actor": "assistant"
    }
  ],
  "approvals": []
}
```

## Tool calls

### 1. invoke · +3.30s · 31 ms · App wire

```
{
  "command": "dashboard.open",
  "input": {}
}
```

### 2. invoke · +17.80s · 13 ms · App wire

```
{
  "command": "dashboard.get",
  "input": {}
}
```

### 3. invoke · +17.83s · 14 ms · App wire

```
{
  "command": "calendar.today",
  "input": {}
}
```

### 4. invoke · +17.87s · 15 ms · App wire

```
{
  "command": "task.list",
  "input": {}
}
```

### 5. invoke · +17.90s · 27 ms · App wire

```
{
  "command": "doc.create",
  "input": {
    "title": "Today at Moonpool",
    "markdown": "- 9 AM: Moonpool desk opening.\n- 3 PM: Moonpool gate handoff.\n- Confirm accessible entry for Moonpool pilot."
  }
}
```

### 6. invoke · +17.95s · 914 ms · App wire

```
{
  "command": "doc.open",
  "input": {
    "id": "7dda4733-59ba-4f49-be89-f6670a5e1445"
  }
}
```

## Engine lifecycle

```
[
  {
    "time": "+2.88s",
    "runId": "a1c0d8b5-1bc4-4e98-9dcf-6f319009eafb",
    "event": "start",
    "data": {
      "runId": "a1c0d8b5-1bc4-4e98-9dcf-6f319009eafb",
      "contextRef": "desktop-chat",
      "agentId": "claude"
    }
  },
  {
    "time": "+3.12s",
    "runId": "a1c0d8b5-1bc4-4e98-9dcf-6f319009eafb",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "starting_model",
      "model": "cloud-demo-fixture"
    }
  },
  {
    "time": "+3.21s",
    "runId": "a1c0d8b5-1bc4-4e98-9dcf-6f319009eafb",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "initializing",
      "sessionId": "d8540b11-6517-4f46-b42c-e2844c54a709",
      "childPid": 29437
    }
  },
  {
    "time": "+3.38s",
    "runId": "a1c0d8b5-1bc4-4e98-9dcf-6f319009eafb",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "model",
      "model": "cloud-demo-fixture",
      "childPid": 29437
    }
  },
  {
    "time": "+3.46s",
    "runId": "a1c0d8b5-1bc4-4e98-9dcf-6f319009eafb",
    "event": "end",
    "data": {
      "status": "succeeded"
    }
  },
  {
    "time": "+17.52s",
    "runId": "1904d97f-6d9c-483b-988d-c5b55f540a45",
    "event": "start",
    "data": {
      "runId": "1904d97f-6d9c-483b-988d-c5b55f540a45",
      "contextRef": "desktop-chat",
      "agentId": "claude"
    }
  },
  {
    "time": "+17.66s",
    "runId": "1904d97f-6d9c-483b-988d-c5b55f540a45",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "starting_model",
      "model": "cloud-demo-fixture"
    }
  },
  {
    "time": "+17.73s",
    "runId": "1904d97f-6d9c-483b-988d-c5b55f540a45",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "initializing",
      "sessionId": "d8540b11-6517-4f46-b42c-e2844c54a709",
      "childPid": 29525
    }
  },
  {
    "time": "+18.89s",
    "runId": "1904d97f-6d9c-483b-988d-c5b55f540a45",
    "event": "agent",
    "data": {
      "type": "status",
      "label": "model",
      "model": "cloud-demo-fixture",
      "childPid": 29525
    }
  },
  {
    "time": "+18.93s",
    "runId": "1904d97f-6d9c-483b-988d-c5b55f540a45",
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
    "at": "2026-12-08T18:00:29.000Z",
    "tool": "dashboard.open",
    "source": "command",
    "approval": "not-required",
    "outcome": "completed",
    "duration_ms": 51
  },
  {
    "at": "2026-12-08T18:00:43.493Z",
    "tool": "dashboard.get",
    "source": "command",
    "approval": "not-required",
    "outcome": "completed",
    "duration_ms": 26
  },
  {
    "at": "2026-12-08T18:00:43.527Z",
    "tool": "calendar.today",
    "source": "command",
    "approval": "not-required",
    "outcome": "completed",
    "duration_ms": 25
  },
  {
    "at": "2026-12-08T18:00:43.567Z",
    "tool": "task.list",
    "source": "command",
    "approval": "not-required",
    "outcome": "completed",
    "duration_ms": 25
  },
  {
    "at": "2026-12-08T18:00:43.600Z",
    "tool": "doc.create",
    "source": "command",
    "approval": "not-required",
    "outcome": "completed",
    "duration_ms": 37
  },
  {
    "at": "2026-12-08T18:00:43.652Z",
    "tool": "doc.open",
    "source": "command",
    "approval": "not-required",
    "outcome": "completed",
    "duration_ms": 926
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
