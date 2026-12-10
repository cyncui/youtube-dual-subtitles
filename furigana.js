(() => {
  const selector = ':is(#movie_player, .cozy-miruro-player) .cozy-dual-captions > [lang="ja"]';
  const kanji = /[\p{Script=Han}々]/u;
  let tokenizer;
  let captionFonts;

  async function loadFont(style, weight) {
    const url = chrome.runtime.getURL('fonts/ZenMaruGothic-' + style + '.ttf');
    const response = await fetch(url);
    if (!response.ok) return;
    const face = new FontFace('Zen Maru Gothic', await response.arrayBuffer(), { weight });
    document.fonts.add(await face.load());
  }

  function loadCaptionFonts() {
    captionFonts ??= Promise.allSettled([loadFont('Medium', '500'), loadFont('Bold', '700')]);
  }

  function getTokenizer() {
    tokenizer ??= new Promise((resolve, reject) => {
      const dicPath = chrome.runtime.getURL('vendor/kuromoji/dict/');
      kuromoji.builder({ dicPath }).build((error, instance) => {
        if (error) reject(error);
        else resolve(instance);
      });
    });
    return tokenizer;
  }

  async function addReadings(line) {
    const text = line.textContent;
    if (!kanji.test(text)) return;

    try {
      const analyzer = await getTokenizer();
      if (!line.isConnected || line.textContent !== text) return;
      const tokens = analyzer.tokenize(text);
      if (tokens.map(token => token.surface_form).join('') !== text) return;

      const words = tokens.map(({ surface_form: word, reading }) => {
        if (!reading || !kanji.test(word)) return document.createTextNode(word);
        const span = document.createElement('span');
        span.className = 'cozy-furigana';
        span.dataset.reading = reading.replace(/[ァ-ヶ]/g, kana => String.fromCharCode(kana.charCodeAt(0) - 0x60));
        span.tabIndex = 0;
        span.setAttribute('aria-label', word + '、' + span.dataset.reading);
        span.textContent = word;
        return span;
      });
      line.replaceChildren(...words);
    } catch {
      // The caption remains readable if the local dictionary fails to load.
    }
  }

  document.addEventListener('cozy-japanese-caption', event => {
    if (event.target instanceof Element && event.target.matches(selector)) {
      loadCaptionFonts();
      void addReadings(event.target);
    }
  });

  const currentLine = document.querySelector(selector);
  if (currentLine) {
    loadCaptionFonts();
    void addReadings(currentLine);
  }
})();
