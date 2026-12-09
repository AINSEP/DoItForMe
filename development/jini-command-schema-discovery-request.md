# Jini request: nested command schemas at the first call

The December 8 Mac rerun shows both engines calling the generic invoke tool before describe_command. The wire schema for invoke describes the envelope, but its input object cannot tell an engine what the selected command requires. DIFM now accepts common navigation shorthand and provides a worked retry result for these workspace commands. No Jini changes are included.

Could Jini expose a command's canonical input schema and validated example alongside the selected command ID before a generic invoke/get call, or validate nested input against that schema and return structured field corrections? It should keep the existing lazy catalog and startup schema budget. Please also distinguish an invalid outer invoke envelope from rejected command arguments in the event trace. That would let us tell why a valid inner input like {"page":"memory"} was recorded as invalid.
