/* A video of the site's own inside an article (src/lib/post-video.mjs prints it; only such an article loads this file).
   It plays in Plyr, the player of the films and shorts on the home page (/vendor/plyr/, the same files), without Plyr's own
   storage: nothing is kept in the browser. If Plyr's files do not arrive, the browser's own controls stay and the video plays. */
(function () {
  'use strict';
  var doc = document;
  var vids = [].slice.call(doc.querySelectorAll('.wu-video video'));
  if (!vids.length) return;
  var v = '?v=3.8.5', css = doc.createElement('link'), js = doc.createElement('script');
  var cssDone = false, jsDone = false;
  var go = function () {
    if (!cssDone || !jsDone || !window.Plyr) return;
    vids.forEach(function (el) {
      // a video the reader has already started keeps the browser's controls: wrapping it now would interrupt it
      if (!el.paused || (el.closest && el.closest('.plyr'))) return;
      try {
        new window.Plyr(el, {
          storage: { enabled: false }, iconUrl: '/vendor/plyr/plyr.svg' + v, blankVideo: '', resetOnEnd: true,
          controls: ['play-large', 'play', 'progress', 'current-time', 'duration', 'mute', 'volume', 'captions', 'settings', 'pip', 'fullscreen'],
          settings: ['captions', 'speed'], captions: { active: false, update: true }, fullscreen: { iosNative: true },
          tooltips: { controls: false, seek: true }
        });
      } catch (e) { /* the browser's own controls stay */ }
    });
  };
  css.rel = 'stylesheet'; css.href = '/vendor/plyr/plyr.css' + v;
  css.onload = css.onerror = function () { cssDone = true; go(); };
  js.src = '/vendor/plyr/plyr.min.js' + v; js.async = true;
  js.onload = function () { jsDone = true; go(); };
  doc.head.appendChild(css); doc.head.appendChild(js);
})();
