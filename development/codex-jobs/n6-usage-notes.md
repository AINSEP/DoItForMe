# Registry usage notes

The backlog counted 214 placeholders. The desktop conformance fixture exposed 240 commands with nonempty examples, which triggered the old fallback. Both the default chat and Files context exposed 464 commands, including 258 with examples. The guard checks every supplied note and requires one for every example, including empty objects used for human steps.

The five command surface unit tests passed. The synthetic command conformance test passed in both contexts with zero invalid notes, invalid examples or quarantined commands. The web host built and the changed-file lint and type checks passed.

No full suite, live engine, external account or individual tool execution sweep was run.
