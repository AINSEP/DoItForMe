type WordChild<Request, Response> = {
  once(event: 'spawn' | 'exit', listener: () => void): unknown;
  once(event: 'message', listener: (result: Response) => void): unknown;
  postMessage(input: Request): void;
  kill(): unknown;
};
export interface WordProcess {
  fork<Request = Uint8Array, Response = { text?: string; error?: string }>(file: string, args: string[], options: { env: Record<string, string>; stdio: 'ignore'; execArgv: string[]; serviceName: string }): WordChild<Request, Response>;
}
