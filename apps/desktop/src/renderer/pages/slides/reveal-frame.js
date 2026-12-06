/* Starts reveal.js inside the sandboxed presentation frame. The parent drives it with reveal's postMessage API. */
(function start() {
  var root = document.querySelector('.reveal');
  var first = Number(root && root.getAttribute('data-start')) || 0;
  window.Reveal.initialize({
    width: 960, height: 540, margin: 0, minScale: 0.05, maxScale: 6, center: false, hash: false, history: false,
    controls: true, progress: true, slideNumber: 'c/t', keyboard: true, overview: true, help: false, transition: 'fade',
    transitionSpeed: 'fast', backgroundTransition: 'none', postMessage: true, postMessageEvents: true, embedded: false,
  }).then(function () { window.Reveal.slide(first); });
})();
