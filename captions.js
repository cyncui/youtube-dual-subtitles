(() => {
  const tracksFor = (player, videoId) => {
    const response = player.getPlayerResponse?.() ?? window.ytInitialPlayerResponse;
    if (response?.videoDetails?.videoId !== videoId || response.videoDetails.isLive) return [];
    return response.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  };

  function findTrack(tracks, language) {
    const matches = tracks.filter(track => track.languageCode?.split('-')[0] === language);
    return matches.find(track => track.kind !== 'asr') ?? matches[0];
  }

  function playerCaptionContext(videoId) {
    for (const entry of performance.getEntriesByType('resource').reverse()) {
      const url = new URL(entry.name);
      if (url.origin === location.origin && url.pathname === '/api/timedtext'
        && url.searchParams.get('v') === videoId && url.searchParams.has('pot')) {
        return url.searchParams;
      }
    }
  }

  function trackURL(track, context) {
    const url = new URL(track.baseUrl, location.origin);
    if (url.origin !== location.origin || url.pathname !== '/api/timedtext') {
      throw new Error('Unexpected caption URL');
    }
    // YouTube can require the playback context that its CC request adds to the signed track URL.
    for (const key of ['pot', 'potc', 'c', 'cver', 'cplayer', 'cplatform', 'cbrand', 'cbr', 'cbrver', 'cos', 'cosver', 'xorb', 'xobt', 'xovt']) {
      const value = context?.get(key);
      if (value !== null && value !== undefined && !url.searchParams.has(key)) {
        url.searchParams.set(key, value);
      }
    }
    url.searchParams.set('fmt', 'json3');
    return url;
  }

  async function fetchCues(url, signal) {
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Caption request failed');
    const body = (await response.text()).trim();
    const splitTimedCues = url.searchParams.get('lang')?.split('-')[0] === 'ja' && !url.searchParams.has('tlang');
    const cues = body.startsWith('<') ? parseXmlCues(body, splitTimedCues) : parseJsonCues(body, splitTimedCues);
    if (!cues.length) throw new Error('Empty caption track');
    return cues.sort((a, b) => a.start - b.start);
  }

  function parseXmlCues(body, splitTimedCues) {
    const xml = new DOMParser().parseFromString(body, 'text/xml');
    return Array.from(xml.querySelectorAll('transcript > text, timedtext body > p')).flatMap(node => {
      const seconds = node.tagName === 'text';
      const scale = seconds ? 1000 : 1;
      const start = Number(node.getAttribute(seconds ? 'start' : 't')) * scale;
      const end = start + Number(node.getAttribute(seconds ? 'dur' : 'd')) * scale;
      const segments = !seconds && splitTimedCues ? Array.from(node.childNodes, child => ({
        text: child.textContent,
        offset: child.nodeName === 's' && child.hasAttribute('t') ? Number(child.getAttribute('t')) : undefined,
      })) : [];
      return captionChunks(start, end, node.textContent, segments);
    });
  }

  function parseJsonCues(body, splitTimedCues) {
    const { events } = JSON.parse(body);
    return (events ?? []).flatMap(event => {
      const text = event.segs?.map(segment => segment.utf8).join('') ?? '';
      const start = event.tStartMs;
      const end = start + event.dDurationMs;
      const segments = splitTimedCues ? (event.segs ?? []).map(segment => ({
        text: segment.utf8 ?? '', offset: segment.tOffsetMs,
      })) : [];
      return captionChunks(start, end, text, segments);
    });
  }

  function captionChunks(start, end, text, segments) {
    if (!text.trim() || !Number.isFinite(start) || end <= start || !Number.isFinite(end)) return [];
    const cues = [];
    let chunk = '';
    let chunkStart = start;
    let lastOffset = 0;
    for (const segment of segments) {
      const { offset } = segment;
      if (segment.text.trim() && Number.isFinite(offset) && offset > lastOffset && start + offset < end) {
        lastOffset = offset;
        const line = chunk.trim();
        if (line && (line.length + segment.text.trim().length > 34 || /[。！？][」』）]*$/u.test(line))) {
          cues.push({ start: chunkStart, end: start + offset, text: line });
          chunk = '';
          chunkStart = start + offset;
        } else if (!line) {
          chunkStart = start + offset;
        }
      }
      chunk += segment.text;
    }
    if (cues.length) {
      if (chunk.trim()) cues.push({ start: chunkStart, end, text: chunk.trim() });
      return cues;
    }
    return [{ start, end, text: text.trim() }];
  }

  function nativeCaptionURL(entry, id, track) {
    const url = new URL(entry.name);
    const params = url.searchParams;
    if (url.origin === location.origin && url.pathname === '/api/timedtext'
      && params.get('v') === id && params.get('lang') === track.languageCode
      && !params.has('tlang') && (params.get('kind') ?? '') === (track.kind ?? '')) return url;
  }

  function requestNativeCaptionURL(player, id, track, signal) {
    return new Promise((resolve, reject) => {
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(4500)]);
      const finish = (url, error) => {
        observer.disconnect();
        deadline.removeEventListener('abort', onAbort);
        if (error) reject(error);
        else resolve(url);
      };
      const onAbort = () => finish(undefined, deadline.reason);
      const observer = new PerformanceObserver(list => {
        const url = list.getEntries().map(entry => nativeCaptionURL(entry, id, track)).find(Boolean);
        if (url) finish(url);
      });
      observer.observe({ type: 'resource' });
      deadline.addEventListener('abort', onAbort, { once: true });
      try {
        player.setOption('captions', 'track', { languageCode: track.languageCode, ...(track.kind && { kind: track.kind }) });
        player.setOption('captions', 'reload', true);
      } catch (error) {
        finish(undefined, error);
      }
    });
  }

  async function loadFromPlayer(player, id, tracks, signal) {
    const original = player.getOption?.('captions', 'track');
    if (!original?.languageCode || typeof player.setOption !== 'function') {
      throw new Error('Native captions are unavailable');
    }
    try {
      const loaded = { urls: [], cues: [] };
      for (const track of tracks) {
        signal.throwIfAborted();
        let url = performance.getEntriesByType('resource').reverse()
          .map(entry => nativeCaptionURL(entry, id, track)).find(Boolean);
        let cues = url && await fetchCues(url, signal).catch(() => signal.throwIfAborted());
        if (!cues) {
          url = await requestNativeCaptionURL(player, id, track, signal);
          cues = await fetchCues(url, signal);
        }
        loaded.urls.push(url);
        loaded.cues.push(cues);
      }
      return loaded;
    } finally {
      if (!signal.aborted) player.setOption('captions', 'track', original);
    }
  }

  async function loadTracks(player, videoId, tracks, signal) {
    const context = playerCaptionContext(videoId);
    const urls = [];
    const results = await Promise.allSettled(tracks.map(async (track, index) => {
      urls[index] = trackURL(track, context);
      return fetchCues(urls[index], signal);
    }));
    signal.throwIfAborted();
    return results.every(result => result.status === 'fulfilled')
      ? { urls, cues: results.map(result => result.value) }
      : loadFromPlayer(player, videoId, tracks, signal);
  }

  // Uploaded English tracks are sometimes out of step with the Japanese one. YouTube's
  // translation of the Japanese track shares its timing, so cozyAlignEnglish matches the
  // uploaded lines against it, or shows the translation when they can't be lined up.
  async function loadCaptions(player, videoId, tracks, signal) {
    const { urls: [japaneseURL], cues: [japanese, english] } = await loadTracks(player, videoId, tracks, signal);
    const translatedURL = new URL(japaneseURL);
    translatedURL.searchParams.set('tlang', 'en');
    const translated = await fetchCues(translatedURL, signal).catch(() => signal.throwIfAborted());
    const aligned = cozyAlignEnglish(english, translated);
    return { cues: [japanese, aligned.cues], englishSource: aligned.source };
  }

  function captionAt(cues, time) {
    let low = 0;
    let high = cues.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (cues[mid].start <= time) low = mid + 1;
      else high = mid;
    }
    const cue = cues[low - 1];
    return cue && time < cue.end ? cue.text : '';
  }

  const ENGLISH_SOURCE_TITLES = {
    realigned: 'English and Japanese subtitles. The English track was out of step, so its lines were moved to match the Japanese.',
    translated: 'English and Japanese subtitles. The English track could not be matched to the Japanese, so the English is YouTube\'s auto-translation.',
  };

  const button = document.createElement('button');
  button.className = 'ytp-button cozy-dual-toggle';
  button.type = 'button';
  const buttonLabel = document.createElement('span');
  buttonLabel.textContent = 'EN/JA';
  button.append(buttonLabel);
  button.setAttribute('aria-label', 'English and Japanese subtitles');
  button.setAttribute('aria-pressed', 'false');

  const overlay = document.createElement('div');
  overlay.className = 'cozy-dual-captions';
  const status = document.createElement('div');
  status.className = 'cozy-dual-status';
  status.setAttribute('role', 'status');
  const lines = ['ja', 'en'].map(language => {
    const line = document.createElement('div');
    line.lang = language;
    overlay.append(line);
    return line;
  });

  let player;
  let video;
  let videoId;
  let request;
  let captions;
  let englishSource;
  let available;
  let failed = false;

  function reset() {
    request?.abort();
    request = captions = englishSource = undefined;
    failed = false;
    button.setAttribute('aria-pressed', 'false');
    player?.classList.remove('cozy-dual-active');
    overlay.remove();
    status.remove();
  }

  function render() {
    const showing = Boolean(captions && video && !player.classList.contains('ad-showing'));
    player?.classList.toggle('cozy-dual-active', showing);
    overlay.hidden = !showing;
    if (!showing) return;
    lines.forEach((line, index) => {
      const text = captionAt(captions[index], video.currentTime * 1000);
      if (line.textContent === text) return;
      line.textContent = text;
      if (line.lang === 'ja') line.dispatchEvent(new Event('cozy-japanese-caption', { bubbles: true }));
    });
  }

  function refresh() {
    const id = location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null;
    const nextPlayer = id ? document.getElementById('movie_player') : null;
    const nextVideo = nextPlayer?.querySelector('video.html5-main-video') ?? null;
    if (id !== videoId || nextPlayer !== player) {
      reset();
      available = undefined;
      videoId = id;
      player = nextPlayer;
    }
    video = nextVideo;
    if (!player) {
      button.remove();
      return;
    }
    const tracks = tracksFor(player, videoId);
    const japanese = findTrack(tracks, 'ja');
    const english = findTrack(tracks, 'en');
    if (japanese && english) available = [japanese, english];
    const controls = player.querySelector('.ytp-right-controls');
    if (available && controls) {
      if (button.parentNode !== controls) controls.prepend(button);
      const disabled = Boolean(request) || !video;
      if (button.disabled !== disabled) button.disabled = disabled;
      const title = failed ? 'Could not load both tracks. Turn on YouTube CC, then try EN/JA again.'
        : request ? 'Loading both tracks…' : ENGLISH_SOURCE_TITLES[englishSource] ?? 'English and Japanese subtitles';
      if (button.title !== title) button.title = title;
    } else {
      button.remove();
    }
    if (captions && overlay.parentNode !== player) {
      player.append(overlay);
      lines[0].dispatchEvent(new Event('cozy-japanese-caption', { bubbles: true }));
    }
    render();
  }

  button.addEventListener('click', async event => {
    event.stopPropagation();
    refresh();
    if (captions) {
      reset();
      return;
    }
    if (!available || !player || !video || request) return;
    const controller = new AbortController();
    request = controller;
    failed = false;
    status.remove();
    refresh();
    try {
      const loaded = await loadCaptions(player, videoId, available, controller.signal);
      refresh();
      if (request !== controller) return;
      ({ cues: captions, englishSource } = loaded);
      button.setAttribute('aria-pressed', 'true');
    } catch {
      if (request === controller) {
        failed = true;
        player.append(status);
        status.textContent = 'Could not load both subtitle tracks.';
      }
    } finally {
      controller.abort();
      if (request === controller) {
        request = undefined;
        refresh();
      }
    }
  });

  document.addEventListener('yt-navigate-finish', refresh);
  setInterval(refresh, 100);
  refresh();
})();
