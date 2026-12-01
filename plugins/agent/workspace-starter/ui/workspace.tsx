import { useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';

type CommandClient = {
  invoke(id: 'page.session', payload: null): Promise<string>;
  invoke(id: 'effect.simulate', payload: { destination: string; message: string; response: string }): Promise<string>;
};

const app = (window as Window & { difmPage: CommandClient }).difmPage;
const descriptions: Record<string, string> = {
  unknown: 'Outcome unknown. Check the receipt before considering another delivery.',
  applied: 'The simulated provider acknowledged the delivery.',
  declined: 'The action was declined.',
  closed: 'Review closed.',
};

const css = `
  :root { color-scheme: light dark; font: 15px system-ui; }
  body { margin: 0; padding: 1rem; }
  main { max-width: 42rem; }
  h2 { margin-top: 0; }
  form, label { display: grid; gap: .45rem; }
  form { gap: 1rem; }
  input, textarea, select, button { font: inherit; padding: .4rem .65rem; }
  button { width: fit-content; cursor: pointer; }
  fieldset { display: grid; gap: 1rem; border: 1px solid color-mix(in srgb,currentColor 25%,transparent); border-radius: .6rem; }
`;

function Workspace() {
  const [title, setTitle] = useState('');
  const [status, report] = useState('');
  const [busy, setBusy] = useState(false);
  const failure = (problem: unknown) => report(problem instanceof Error ? problem.message : 'Could not run the command.');
  const refresh = () => { void app.invoke('page.session', null).then(setTitle).catch(failure); };
  const submit = (event: MouseEvent<HTMLButtonElement>) => {
    const form = event.currentTarget.form;
    if (!form?.reportValidity()) return;
    const fields = new FormData(form);
    const field = (name: string) => String(fields.get(name) ?? '');
    setBusy(true);
    report('');
    void app.invoke('effect.simulate', { destination: field('destination'), message: field('message'), response: field('response') })
      .then((status) => report(descriptions[status] ?? status)).catch(failure).finally(() => setBusy(false));
  };
  return <main>
    <style>{css}</style>
    <h2>Delivery simulator</h2>
    <p>Review the exact request, then try a delivery to a simulated destination.</p>
    <p><button type="button" onClick={refresh}>Check page connection</button> {title && <output>Connected · {title}</output>}</p>
    <form onSubmit={(event) => event.preventDefault()}>
      <fieldset disabled={busy}>
        <legend>Simulated delivery</legend>
        <label>Destination <input name="destination" required maxLength={100} /></label>
        <label>Message <textarea name="message" required maxLength={240} rows={3} /></label>
        <label>Provider response <select name="response">
          <option value="acknowledged">Acknowledge delivery</option>
          <option value="lost">Lose acknowledgement after accepting</option>
        </select></label>
        <button type="button" onClick={submit}>Review delivery</button>
      </fieldset>
    </form>
    {status && <p role="status">{status}</p>}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Workspace />);
