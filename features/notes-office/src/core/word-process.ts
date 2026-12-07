type WordChild = {
  once(event: 'spawn' | 'exit', listener: () => void): unknown;
  once(event: 'message', listener: (result: { text?: string; error?: string }) => void): unknown;
  postMessage(bytes: Uint8Array): void;
  kill(): unknown;
};
export interface WordProcess {
  fork(file: string, args: string[], options: { env: Record<string, string>; stdio: 'ignore'; execArgv: string[]; serviceName: string }): WordChild;
}
