export type CodexStartupPhase = 'turn_received' | 'chat_preparation' | 'host_turn' | 'run_created' | 'executor_enter'
  | 'launch_resolve_start' | 'launch_resolve_end' | 'model_resolve_start' | 'model_resolve_end'
  | 'capabilities_start' | 'capabilities_end' | 'starting_model' | 'http_prepare_start' | 'http_prepare_end'
  | 'bridge_config_start' | 'bridge_config_end' | 'home_stage_start' | 'home_stage_end'
  | 'spawn_start' | 'spawn_end' | 'bridge_catalog_start' | 'bridge_catalog_end'
  | 'child_spawned' | 'first_child_stdout' | 'first_child_stderr'
  | 'first_stdout' | 'adapter_initialized' | 'first_output' | 'first_text' | 'run_end';

export type ObserveRunStartup = (input: { runId: string; event: string; data: unknown }) => void;
