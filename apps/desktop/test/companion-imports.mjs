import { registerHooks } from 'node:module';

// The browser companion build copies these two modules next to its entry points.
const shared = new URL('../../../plugins/agent/browser-tab/', import.meta.url);
const extension = new URL('../../chrome-extension/background.mjs', import.meta.url);
const host = new URL('../../chrome-native-host/host.mjs', import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if ((context.parentURL === extension.href && specifier === './protocol.mjs') ||
        (context.parentURL === host.href && specifier === './framing.mjs')) {
      return next(new URL(specifier, shared).href, context);
    }
    return next(specifier, context);
  },
});
