(() => {
  const miruroOrigin = 'https://www.miruro.cx';
  const playerOrigin = 'https://strm.cx';
  const embedded = location.origin === playerOrigin;
  if (embedded && (window.parent === window || location.ancestorOrigins[0] !== miruroOrigin)) return;

  function episodeAtLocation() {
    return location.pathname.startsWith('/watch/') ?
      location.pathname + '?' + (new URLSearchParams(location.search).get('ep') ?? '1') : null;
  }

  function embeddedFrame() {
    return document.querySelector('strmcx-embed')?.shadowRoot?.querySelector('iframe');
  }

  const tools = document.createElement('div');
  tools.className = 'cozy-miruro-tools';
  const open = document.createElement('button');
  open.type = 'button';
  open.textContent = 'Load Japanese subtitles';
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.textContent = 'Remove';
  remove.hidden = true;
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.srt,.vtt';
  file.hidden = true;
  const offsetLabel = document.createElement('label');
  offsetLabel.textContent = 'Delay (s)';
  offsetLabel.hidden = true;
  const offset = document.createElement('input');
  offset.type = 'number';
  offset.step = '0.1';
  offset.value = '0';
  offsetLabel.append(offset);
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  tools.append(open, remove, file, offsetLabel, status);

  const overlay = document.createElement('div');
  overlay.className = 'cozy-dual-captions';
  const line = document.createElement('div');
  line.lang = 'ja';
  overlay.append(line);

  let episode;
  let player;
  let video;
  let cues = [];
  let loadId = 0;
  let delay = 0;
  let lastSent;

  if (embedded) {
    window.addEventListener('message', event => {
      if (event.origin !== miruroOrigin || event.source !== window.parent || event.data?.type !== 'cozy-miruro-captions') return;
      ({ episode, cues, delay } = event.data);
      refresh();
    });
    window.parent.postMessage({ type: 'cozy-miruro-ready' }, miruroOrigin);
  } else {
    window.addEventListener('message', event => {
      if (event.origin !== playerOrigin || event.source !== embeddedFrame()?.contentWindow || event.data?.type !== 'cozy-miruro-ready') return;
      lastSent = undefined;
      refresh();
    });
  }

  function parseTime(time) {
    return time.replace(',', '.').split(':').reduce((total, part) => total * 60 + Number(part), 0);
  }

  function parseSubtitles(source) {
    const timestamp = '(?:\\d+:)?[0-5]\\d:[0-5]\\d[.,]\\d{3}';
    const timing = new RegExp('^(' + timestamp + ')\\s+-->\\s+(' + timestamp + ')(?:\\s|$)');
    return source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/).flatMap(block => {
      if (/^(?:WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(block.trimStart())) return [];
      const lines = block.split('\n');
      const index = lines.findIndex(value => timing.test(value.trim()));
      if (index < 0) return [];
      const [, from, to] = timing.exec(lines[index].trim());
      const start = parseTime(from);
      const end = parseTime(to);
      const text = lines.slice(index + 1).join('\n')
        .replace(/<\/?[a-z][^>\n]*>/gi, '')
        .replace(/&(amp|lt|gt|nbsp);/g, (_, entity) => ({ amp: '&', lt: '<', gt: '>', nbsp: ' ' })[entity])
        .trim();
      return end > start && text ? [{ start, end, text }] : [];
    });
  }

  function clear() {
    loadId++;
    cues = [];
    offset.value = '0';
    offsetLabel.hidden = remove.hidden = true;
    status.textContent = '';
    line.textContent = '';
  }

  function refresh() {
    if (!embedded) {
      const id = episodeAtLocation();
      if (episode !== id) {
        episode = id;
        clear();
      }
      delay = offset.valueAsNumber || 0;
      const frame = embeddedFrame()?.contentWindow;
      if (frame !== lastSent?.frame || episode !== lastSent?.episode || cues !== lastSent?.cues || delay !== lastSent?.delay) {
        frame?.postMessage({ type: 'cozy-miruro-captions', episode, cues, delay }, playerOrigin);
        lastSent = { frame, episode, cues, delay };
      }

      const container = episode ? document.getElementById('player-container') : null;
      if (container && tools.previousElementSibling !== container) container.after(tools);
      if (!container) tools.remove();
    }
    video = episode ? document.querySelector('.plyr video, [data-media-player] video, video') : null;
    const nextPlayer = video?.closest('.plyr, [data-media-player], .art-video-player, .video-js') ?? video?.parentElement;
    if (player !== nextPlayer) {
      player?.classList.remove('cozy-miruro-player', 'cozy-miruro-positioned');
      overlay.remove();
      player = nextPlayer;
      if (!player) return;
      if (getComputedStyle(player).position === 'static') player.classList.add('cozy-miruro-positioned');
      player.classList.add('cozy-miruro-player');
      player.append(overlay);
    }
    if (!video) return;
    const time = video.currentTime - delay;
    const text = cues.filter(cue => cue.start <= time && time < cue.end).map(cue => cue.text).join('\n');
    if (line.textContent !== text) {
      line.textContent = text;
      line.dispatchEvent(new Event('cozy-japanese-caption', { bubbles: true }));
    }
  }

  for (const type of ['click', 'keydown', 'keyup']) {
    tools.addEventListener(type, event => event.stopPropagation());
  }
  open.addEventListener('click', () => file.click());
  remove.addEventListener('click', clear);
  offset.addEventListener('input', refresh);
  file.addEventListener('change', async () => {
    const selected = file.files[0];
    file.value = '';
    if (!selected) return;
    const id = ++loadId;
    try {
      const imported = parseSubtitles(await selected.text());
      refresh();
      if (id !== loadId) return;
      if (!imported.length) throw new Error('No timed subtitles');
      cues = imported;
      offset.value = '0';
      offsetLabel.hidden = remove.hidden = false;
      status.textContent = '';
      refresh();
    } catch {
      if (id === loadId) status.textContent = 'Could not read this SRT or VTT file.';
    }
  });

  setInterval(refresh, 100);
  refresh();
})();
