// Fake speech for testing hold-Space voice input without a microphone. Evaluate this whole file in the
// app page (DevTools, Playwright page.evaluate, or an agent browser tool), then hold Space in the chat box.
// It replaces the page's speech recognizer until reload, so nothing is recorded or sent anywhere.
// Change the next hold with, for example:
//   window.__fakeSpeech.words = 'call the dentist'
//   window.__fakeSpeech.error = 'not-allowed'   // any Web Speech error code; null to speak again
// Needs Settings > Voice > Microphone provider set to "On-device browser speech".
// The Mac desktop app recognizes speech with macOS instead, so this file does nothing there. To test that
// app without a microphone, make a recording with `say -o phrase.wav --data-format=LEI16@16000 "buy oat milk"`
// and start Electron with --use-fake-device-for-media-stream --no-sandbox
// --use-file-for-fake-audio-capture=/full/path/phrase.wav%noloop
(() => {
  window.__fakeSpeech = { words: 'buy oat milk tomorrow morning', wordMs: 250, startMs: 100, error: null };

  class FakeRecognition {
    static available() { return Promise.resolve('available'); }
    static install() { return Promise.resolve(true); }

    processLocally = false;
    onstart = null; onresult = null; onerror = null; onend = null;
    timers = [];
    heard = [];

    start() {
      const { words, wordMs, startMs, error } = window.__fakeSpeech;
      this.timers.push(setTimeout(() => {
        if (error) { this.onerror?.({ error }); this.onend?.(); return; }
        this.onstart?.();
        words.split(/\s+/).filter(Boolean).forEach((word, index) => {
          this.timers.push(setTimeout(() => { this.heard.push(word); this.report(false); }, (index + 1) * wordMs));
        });
      }, startMs));
    }

    report(isFinal) {
      this.onresult?.({ results: [{ isFinal, 0: { transcript: this.heard.join(' ') } }] });
    }

    stop() {
      this.timers.forEach(clearTimeout);
      this.timers = [setTimeout(() => { if (this.heard.length) this.report(true); this.onend?.(); }, 50)];
    }

    abort() { this.timers.forEach(clearTimeout); }
  }

  window.SpeechRecognition = FakeRecognition;
  window.webkitSpeechRecognition = FakeRecognition;
  return 'fake speech installed';
})();
