# @difm/notifications

Records one inbox event and an independent delivery per channel. The service owns notification
preferences, quiet hours and channel eligibility. The published Jini worker owns delivery fencing
and backoff. An ambiguous send stays uncertain and is never retried without evidence.

The host opens the profile database and runs `migrateNotifications` before starting the service.
The migration adopts the old inbox and copies legacy deliveries into Jini's fenced SQL schema.
The profile connection inserts new events and their delivery intents synchronously so a task or
schedule result can commit or roll back with its notification. Jini's worker uses a second
connection on its own thread. Keep the worker off the synchronous profile connection so it can
finish an async write transaction even while the main thread is blocked waiting on SQLite.
