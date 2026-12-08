export function browserDevAddress(raw: string | undefined) {
  const port = raw && /^[0-9]+$/u.test(raw) ? Number(raw) : NaN;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Set DIFM_DEV_PORT to a decimal port from 1 to 65535 to start browser mode.');
  }
  return { port, url: `http://localhost:${port}/` };
}
