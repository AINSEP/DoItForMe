import { frameDocument } from './widget-frame.ts';

function bootstrap(token: string) {
  return `(() => {
    const token = ${JSON.stringify(token)};
    let port;
    let next = 0;
    let ready;
    const connected = new Promise(resolve => { ready = resolve; });
    const pending = new Map();
    window.difmPage = Object.freeze({
      async invoke(command, payload) {
        await connected;
        const number = ++next;
        return new Promise((resolve, reject) => {
          pending.set(number, { resolve, reject });
          port.postMessage({ number, command, payload });
        });
      },
    });
    function connect(message) {
      if (message.source !== parent || message.data?.token !== token || message.ports.length !== 1) return;
      window.removeEventListener('message', connect);
      port = message.ports[0];
      port.onmessage = ({ data }) => {
        const request = pending.get(data?.number);
        if (!request) return;
        pending.delete(data.number);
        if (data.error) request.reject(new Error(data.error)); else request.resolve(data.value);
      };
      ready();
    }
    window.addEventListener('message', connect);
    parent.postMessage({ type: 'difm-page-ready', token }, '*');
  })();`;
}

export const pluginPageDocument = (token: string, script: string) => frameDocument(token, bootstrap(token), script);
