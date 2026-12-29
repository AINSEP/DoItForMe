/**
 * AST scan for the hook-injection rule (owner HARD rule 2026-11-16): a React component must receive every
 * custom hook as a prop (defaulted to the real hook, or required and supplied by the host), `function X({ useFooHook = useFoo }) { useFooHook(); }`.
 * React built-ins are exempt. Uses the TypeScript compiler API, never regex, to find component bodies.
 */
import { scanHookSource } from '@jini-ai/devops/host-checks/ast';
import { nonproduction, readSource, rendererSource } from './guard-source.mjs';

export function scanHooks(root, files) {
  const composition = /^apps\/desktop\/src\/renderer\/(?:App\.tsx$|composition\/)/u;
  return files.filter((file) => rendererSource.test(file) && /\.[jt]sx$/u.test(file) &&
    !nonproduction.test(file) && !composition.test(file)).flatMap((file) =>
    scanHookSource(file, readSource(root, file)));
}
