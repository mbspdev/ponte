const HISTORY_KEY = 'ponte.history.v1';
const MODE_KEY = 'ponte.mode.v1';
const MAX_HISTORY = 12;

const state = {
  config: { spotifyApi: false, spotifyEndpoint: '' },
  mode: loadSavedMode(),
  current: null,
  candidates: [],
  installPrompt: null,
  toastTimer: null
};

const el = {
  form: document.getElementById('convert-form'),
  urlInput: document.getElementById('yt-url-input'),
  pasteBtn: document.getElementById('paste-btn'),
  clearBtn: document.getElementById('clear-btn'),
  convertBtn: document.getElementById('convert-btn'),
  examplesRow: document.getElementById('examples-row'),
  installBtn: document.getElementById('install-btn'),
  modeButtons: Array.from(document.querySelectorAll('.mode-option')),
  modeSpotifyBtn: document.getElementById('mode-spotify'),
  errorBanner: document.getElementById('error-banner'),
  errorText: document.getElementById('error-text'),
  resultPanel: document.getElementById('result-panel'),
  trackCover: document.getElementById('track-cover'),
  trackTitle: document.getElementById('track-title'),
  trackArtist: document.getElementById('track-artist'),
  trackAlbum: document.getElementById('track-album'),
  matchStatus: document.getElementById('match-status'),
  toggleEditBtn: document.getElementById('toggle-edit-btn'),
  editDrawer: document.getElementById('edit-drawer'),
  editArtistInput: document.getElementById('edit-artist-input'),
  editTitleInput: document.getElementById('edit-title-input'),
  rematchBtn: document.getElementById('rematch-btn'),
  altMatches: document.getElementById('alt-matches'),
  altMatchesList: document.getElementById('alt-matches-list'),
  outputModeLabel: document.getElementById('output-mode-label'),
  outputUrl: document.getElementById('output-url'),
  shareBtn: document.getElementById('share-btn'),
  copyBtn: document.getElementById('copy-btn'),
  copyBtnLabel: document.getElementById('copy-btn-label'),
  openSpotifyLink: document.getElementById('open-spotify-link'),
  openSonglinkLink: document.getElementById('open-songlink-link'),
  openYtLink: document.getElementById('open-yt-link'),
  historyPanel: document.getElementById('history-panel'),
  historyList: document.getElementById('history-list'),
  clearHistoryBtn: document.getElementById('clear-history-btn'),
  toast: document.getElementById('toast')
};

/* ---------- Initialization ---------- */

async function init() {
  bindEvents();
  await loadConfig();
  applyModeUI();
  renderHistory();
  registerServiceWorker();
  handleIncomingShare();
}

async function loadConfig() {
  try {
    const res = await fetch('./config.json', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      state.config = { ...state.config, ...data };
    }
  } catch {
    // Keep default client-side-only mode
  }

  if (state.config.spotifyApi && state.config.spotifyEndpoint) {
    el.modeSpotifyBtn.hidden = false;
    if (!localStorage.getItem(MODE_KEY)) {
      state.mode = 'spotify';
    }
  } else {
    el.modeSpotifyBtn.hidden = true;
    if (state.mode === 'spotify') {
      state.mode = 'search';
    }
  }
}

function loadSavedMode() {
  const saved = localStorage.getItem(MODE_KEY);
  return ['search', 'spotify', 'songlink'].includes(saved) ? saved : 'search';
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Service worker registration is optional during non-HTTPS preview
    });
  }
}

function bindEvents() {
  el.form.addEventListener('submit', (e) => {
    e.preventDefault();
    processInput(el.urlInput.value);
  });

  el.urlInput.addEventListener('input', syncInputButtons);

  el.pasteBtn.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        el.urlInput.value = text.trim();
        syncInputButtons();
        showToast('Link colado');
        if (extractYouTubeVideoId(text)) {
          processInput(text);
        }
      } else {
        showToast('Área de transferência vazia');
      }
    } catch {
      el.urlInput.focus();
      showToast('Cole o link manualmente no campo');
    }
  });

  el.clearBtn.addEventListener('click', () => {
    el.urlInput.value = '';
    syncInputButtons();
    el.urlInput.focus();
    hideError();
  });

  el.modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.mode;
      if (next === state.mode) return;
      state.mode = next;
      localStorage.setItem(MODE_KEY, next);
      applyModeUI();
      if (state.current) {
        updateOutputUI(state.current);
      }
    });
  });

  el.examplesRow.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const url = chip.dataset.url;
      el.urlInput.value = url;
      syncInputButtons();
      processInput(url);
    });
  });

  el.toggleEditBtn.addEventListener('click', () => {
    const isHidden = el.editDrawer.hidden;
    el.editDrawer.hidden = !isHidden;
    el.toggleEditBtn.textContent = isHidden ? 'Fechar' : 'Ajustar';
  });

  el.rematchBtn.addEventListener('click', async () => {
    if (!state.current) return;
    const artist = el.editArtistInput.value.trim();
    const title = el.editTitleInput.value.trim();
    if (!title) {
      showToast('Digite pelo menos o nome da música');
      return;
    }
    setLoading(true);
    try {
      const updated = await resolveMatches({
        videoId: state.current.videoId,
        ytUrl: state.current.ytUrl,
        ytThumbnail: state.current.ytThumbnail,
        artist,
        title
      });
      state.current = updated.track;
      state.candidates = updated.candidates;
      renderResult(state.current, state.candidates);
      saveHistory(state.current);
      showToast('Correspondência atualizada');
    } finally {
      setLoading(false);
    }
  });

  el.shareBtn.addEventListener('click', shareCurrent);
  el.copyBtn.addEventListener('click', copyCurrent);

  el.clearHistoryBtn.addEventListener('click', () => {
    localStorage.removeItem(HISTORY_KEY);
    renderHistory();
    showToast('Histórico limpo');
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.installPrompt = e;
    el.installBtn.hidden = false;
  });

  el.installBtn.addEventListener('click', async () => {
    if (!state.installPrompt) return;
    state.installPrompt.prompt();
    const choice = await state.installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      el.installBtn.hidden = true;
    }
    state.installPrompt = null;
  });
}

function syncInputButtons() {
  const hasValue = Boolean(el.urlInput.value.trim());
  el.clearBtn.hidden = !hasValue;
  el.pasteBtn.hidden = hasValue;
}

function applyModeUI() {
  el.modeButtons.forEach((btn) => {
    btn.setAttribute('aria-checked', String(btn.dataset.mode === state.mode));
  });
}

/* ---------- Web Share Target ---------- */

function handleIncomingShare() {
  const params = new URLSearchParams(window.location.search);
  const sharedUrl = params.get('url') || '';
  const sharedText = params.get('text') || '';
  const sharedTitle = params.get('title') || '';

  const combined = [sharedUrl, sharedText, sharedTitle].filter(Boolean).join(' ').trim();
  if (!combined) return;

  const videoId = extractYouTubeVideoId(combined);
  if (videoId) {
    const cleanUrl = `https://music.youtube.com/watch?v=${videoId}`;
    el.urlInput.value = cleanUrl;
    syncInputButtons();
    processInput(combined, { titleHint: sharedTitle, textHint: sharedText });
  } else {
    el.urlInput.value = sharedUrl || sharedText;
    syncInputButtons();
    showError('O link compartilhado não parece ser do YouTube ou YouTube Music.');
  }

  // Clean query parameters from address bar without reloading
  window.history.replaceState({}, document.title, window.location.pathname);
}

/* ---------- Core Flow ---------- */

async function processInput(rawInput, hints = {}) {
  hideError();
  const text = (rawInput || '').trim();
  if (!text) {
    showError('Cole um link do YouTube Music para converter.');
    el.urlInput.focus();
    return;
  }

  const videoId = extractYouTubeVideoId(text);
  if (!videoId) {
    showError('Não encontrei um ID válido do YouTube ou YouTube Music nesse link. Tente copiar o link direto da música.');
    return;
  }

  setLoading(true);
  try {
    const meta = await fetchYouTubeMetadata(videoId, hints);
    const parsed = parseTrackInfo(meta.title, meta.authorName);

    const { track, candidates } = await resolveMatches({
      videoId,
      ytUrl: `https://music.youtube.com/watch?v=${videoId}`,
      ytThumbnail: meta.thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      artist: parsed.artist,
      title: parsed.title
    });

    state.current = track;
    state.candidates = candidates;
    el.editDrawer.hidden = true;
    el.toggleEditBtn.textContent = 'Ajustar';
    renderResult(track, candidates);
    saveHistory(track);
  } catch (err) {
    console.error(err);
    showError('Não foi possível consultar os dados desta música agora. Verifique sua conexão e tente novamente.');
  } finally {
    setLoading(false);
  }
}

export function extractYouTubeVideoId(input) {
  if (!input) return null;
  const trimmed = String(input).trim();

  // Direct 11-char ID fallback
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  // Extract first URL from Android share text if mixed with prose
  const urlMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  const candidate = urlMatch ? urlMatch[0] : trimmed;

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return isValidVideoId(id) ? id : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = parsed.searchParams.get('v');
      if (isValidVideoId(vParam)) return vParam;

      const parts = parsed.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => ['shorts', 'embed', 'live', 'v'].includes(p));
      if (markerIdx !== -1 && isValidVideoId(parts[markerIdx + 1])) {
        return parts[markerIdx + 1];
      }
    }
  } catch {
    // Regex fallback for URLs missing protocol
    const fallback = trimmed.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([a-zA-Z0-9_-]{11})/);
    if (fallback && isValidVideoId(fallback[1])) return fallback[1];
  }

  return null;
}

function isValidVideoId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(id);
}

async function fetchYouTubeMetadata(videoId, hints = {}) {
  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;

  // 1. Official YouTube oEmbed (supports CORS)
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`
    );
    if (res.ok) {
      const data = await res.json();
      return {
        title: data.title || hints.titleHint || '',
        authorName: data.author_name || '',
        thumbnailUrl: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
      };
    }
  } catch {
    // Try noembed fallback next
  }

  // 2. noembed.com fallback (CORS *)
  try {
    const res = await fetch(
      `https://noembed.com/embed?url=${encodeURIComponent(canonicalUrl)}`
    );
    if (res.ok) {
      const data = await res.json();
      if (!data.error) {
        return {
          title: data.title || hints.titleHint || '',
          authorName: data.author_name || '',
          thumbnailUrl: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
        };
      }
    }
  } catch {
    // Fall through to share hint
  }

  // 3. Fallback from Android share title/text
  const fallbackTitle = (hints.titleHint || '').replace(/\s*-\s*YouTube Music$/i, '').trim();
  if (fallbackTitle) {
    return {
      title: fallbackTitle,
      authorName: '',
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    };
  }

  throw new Error('Metadata lookup failed');
}

export function parseTrackInfo(rawTitle = '', rawAuthor = '') {
  let title = rawTitle.replace(/\s+/g, ' ').trim();
  let author = rawAuthor
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\s*Official(\s+Channel)?$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip common YouTube noise tags while preserving meaningful modifiers like "(Ao Vivo)" or "Remix"
  const junkPatterns = [
    /\s*[\(\[]\s*(official|oficial)?\s*(music\s*)?(video|clipe|vídeo|audio|áudio|lyric|lyrics|letra|visualizer|hd|4k|8k|remaster|remastered|hq|mv|m\/v|dvd|web\s*clip|full\s*song|complete|video\s*oficial|clipe\s*oficial|áudio\s*oficial|audio\s*oficial|vídeo\s*oficial|letra\s*oficial|video\s*clipe|videoclipe)[^\)\]]*[\)\]]/gi,
    /\s*[\(\[]\s*(4k|hd|remaster(ed)?|explicit|clean|prod\.?\s+[^\)\]]+)\s*[\)\]]/gi,
    /\s*\|\s*(official|oficial|video|clipe|vídeo|audio|áudio|lyric|lyrics|letra|visualizer|4k|hd|dvd|show).*$/gi,
    /\s+#[\p{L}\p{N}_]+/gu
  ];

  junkPatterns.forEach((pattern) => {
    title = title.replace(pattern, '');
  });

  // Remove "ft. ..." / "feat. ..." credits safely (never matching inside words like "Daft Punk")
  const featRegex = /(?:^|[\s\(\[])(?:ft\.|feat\.|ft|feat|featuring)(?=\s)\s+[^\)\]|–—-]+[\)\]]?/gi;
  title = title.replace(featRegex, ' ').trim();

  // Split "Artist - Title" (supports hyphen, en-dash, em-dash)
  let artist = author;
  const dashSplit = title.match(/^(.+?)\s+[–—-]\s+(.+)$/);
  if (dashSplit) {
    const left = dashSplit[1].trim();
    const right = dashSplit[2].trim();
    if (left.length >= 2 && right.length >= 2) {
      artist = left;
      title = right;
    }
  }

  // Final tidy pass
  title = title.replace(/^["'“”]+|["'“”]+$/g, '').replace(/\s+/g, ' ').trim();
  artist = artist.replace(/^["'“”]+|["'“”]+$/g, '').replace(/\s+/g, ' ').trim();

  return { artist, title: title || rawTitle.trim() };
}

async function resolveMatches({ videoId, ytUrl, ytThumbnail, artist, title }) {
  const query = [artist, title].filter(Boolean).join(' ').trim();
  const [itunesResults, spotifyTrack] = await Promise.all([
    searchItunes(query, artist, title),
    state.config.spotifyApi && state.config.spotifyEndpoint
      ? searchSpotifyBackend(query, artist, title)
      : Promise.resolve(null)
  ]);

  const best = itunesResults[0] || null;
  const finalTitle = spotifyTrack?.title || best?.title || title;
  const finalArtist = spotifyTrack?.artist || best?.artist || artist;
  const finalAlbum = spotifyTrack?.album || best?.album || '';
  const finalYear = spotifyTrack?.year || best?.year || '';
  const finalCover = spotifyTrack?.cover || best?.cover || ytThumbnail;

  const searchQuery = [finalArtist, finalTitle].filter(Boolean).join(' ').trim();

  const track = {
    videoId,
    ytUrl,
    ytThumbnail,
    title: finalTitle,
    artist: finalArtist,
    album: finalAlbum,
    year: finalYear,
    cover: finalCover,
    verified: Boolean(spotifyTrack || best),
    verifiedSource: spotifyTrack ? 'Spotify' : best ? 'Catálogo' : 'YouTube',
    spotifyUrl: spotifyTrack?.url || null,
    songlinkUrl: `https://song.link/y/${videoId}`,
    spotifySearchUrl: `https://open.spotify.com/search/${encodeURIComponent(searchQuery)}`
  };

  return {
    track,
    candidates: itunesResults.slice(0, 4)
  };
}

async function searchItunes(query, targetArtist, targetTitle) {
  if (!query) return [];
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=6&country=BR`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    const results = Array.isArray(data.results) ? data.results : [];

    const scored = results
      .map((item) => {
        const cand = {
          title: item.trackName || '',
          artist: item.artistName || '',
          album: item.collectionName || '',
          year: item.releaseDate ? item.releaseDate.slice(0, 4) : '',
          cover: (item.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
          score: scoreCandidate(item.trackName, item.artistName, targetTitle, targetArtist)
        };
        return cand;
      })
      .filter((c) => c.title && c.score > 0.15)
      .sort((a, b) => b.score - a.score);

    return scored;
  } catch {
    return [];
  }
}

async function searchSpotifyBackend(query, artist, title) {
  if (!state.config.spotifyEndpoint) return null;
  try {
    const params = new URLSearchParams({ q: query, artist, title });
    const res = await fetch(`${state.config.spotifyEndpoint}?${params.toString()}`);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !data.url) return null;
    return data;
  } catch {
    return null;
  }
}

function normalizeText(value = '') {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenOverlap(a, b) {
  const tokensA = new Set(normalizeText(a).split(' ').filter(Boolean));
  const tokensB = new Set(normalizeText(b).split(' ').filter(Boolean));
  if (!tokensA.size || !tokensB.size) return 0;
  let hits = 0;
  tokensA.forEach((t) => {
    if (tokensB.has(t)) hits += 1;
  });
  return hits / Math.max(tokensA.size, tokensB.size);
}

function scoreCandidate(candTitle, candArtist, targetTitle, targetArtist) {
  const normCT = normalizeText(candTitle);
  const normTT = normalizeText(targetTitle);
  const normCA = normalizeText(candArtist);
  const normTA = normalizeText(targetArtist);

  let titleScore = tokenOverlap(candTitle, targetTitle);
  if (normCT === normTT) titleScore = 1;
  else if (normCT.includes(normTT) || normTT.includes(normCT)) {
    titleScore = Math.max(titleScore, 0.78);
  }

  let artistScore = normTA ? tokenOverlap(candArtist, targetArtist) : 0.5;
  if (normTA && normCA === normTA) artistScore = 1;
  else if (normTA && (normCA.includes(normTA) || normTA.includes(normCA))) {
    artistScore = Math.max(artistScore, 0.8);
  }

  return titleScore * 0.62 + artistScore * 0.38;
}

/* ---------- Rendering ---------- */

function getActiveOutput(track) {
  if (state.mode === 'spotify' && track.spotifyUrl && state.config.spotifyApi) {
    return {
      url: track.spotifyUrl,
      label: 'Link direto da faixa no Spotify'
    };
  }
  if (state.mode === 'songlink' && track.songlinkUrl) {
    return {
      url: track.songlinkUrl,
      label: 'Link universal (song.link)'
    };
  }
  return {
    url: track.spotifySearchUrl,
    label: 'Busca direta no app do Spotify'
  };
}

function renderResult(track, candidates = []) {
  el.resultPanel.hidden = false;

  el.trackCover.src = track.cover || track.ytThumbnail || './icon-192.png';
  el.trackCover.onerror = () => {
    el.trackCover.src = track.ytThumbnail || './icon-192.png';
  };
  el.trackTitle.textContent = track.title;
  el.trackArtist.textContent = track.artist || 'Artista desconhecido';
  el.trackAlbum.textContent = [track.album, track.year].filter(Boolean).join(' • ');

  if (track.verified) {
    el.matchStatus.textContent = `Confirmada (${track.verifiedSource})`;
    el.matchStatus.classList.remove('is-fallback');
  } else {
    el.matchStatus.textContent = 'Metadados do YouTube';
    el.matchStatus.classList.add('is-fallback');
  }

  el.editArtistInput.value = track.artist;
  el.editTitleInput.value = track.title;

  renderAlternatives(candidates);
  updateOutputUI(track);

  el.resultPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function renderAlternatives(candidates) {
  const unique = candidates.filter((c, idx, arr) => {
    const key = `${normalizeText(c.title)}|${normalizeText(c.artist)}`;
    return arr.findIndex((o) => `${normalizeText(o.title)}|${normalizeText(o.artist)}` === key) === idx;
  });

  if (unique.length <= 1) {
    el.altMatches.hidden = true;
    el.altMatchesList.innerHTML = '';
    return;
  }

  el.altMatches.hidden = false;
  el.altMatchesList.innerHTML = '';

  unique.forEach((cand) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'alt-item';

    const img = document.createElement('img');
    img.src = cand.cover || './icon-192.png';
    img.alt = '';
    img.loading = 'lazy';

    const meta = document.createElement('div');
    meta.className = 'alt-item-meta';

    const title = document.createElement('span');
    title.className = 'alt-item-title';
    title.textContent = cand.title;

    const sub = document.createElement('span');
    sub.className = 'alt-item-sub';
    sub.textContent = [cand.artist, cand.album, cand.year].filter(Boolean).join(' • ');

    meta.append(title, sub);
    btn.append(img, meta);

    btn.addEventListener('click', async () => {
      const searchQuery = [cand.artist, cand.title].filter(Boolean).join(' ').trim();
      state.current = {
        ...state.current,
        title: cand.title,
        artist: cand.artist,
        album: cand.album,
        year: cand.year,
        cover: cand.cover || state.current.ytThumbnail,
        verified: true,
        verifiedSource: 'Catálogo',
        spotifySearchUrl: `https://open.spotify.com/search/${encodeURIComponent(searchQuery)}`
      };

      if (state.config.spotifyApi && state.config.spotifyEndpoint) {
        const sp = await searchSpotifyBackend(searchQuery, cand.artist, cand.title);
        if (sp?.url) {
          state.current.spotifyUrl = sp.url;
          state.current.verifiedSource = 'Spotify';
        }
      }

      renderResult(state.current, state.candidates);
      saveHistory(state.current);
      showToast('Versão selecionada');
    });

    el.altMatchesList.appendChild(btn);
  });
}

function updateOutputUI(track) {
  const output = getActiveOutput(track);
  el.outputModeLabel.textContent = output.label;
  el.outputUrl.textContent = output.url;

  el.openSpotifyLink.href = track.spotifyUrl || track.spotifySearchUrl;
  el.openSonglinkLink.href = track.songlinkUrl;
  el.openYtLink.href = track.ytUrl;
}

/* ---------- Sharing & Clipboard ---------- */

async function shareCurrent() {
  if (!state.current) return;
  const { url } = getActiveOutput(state.current);
  const label = [state.current.title, state.current.artist].filter(Boolean).join(' — ');

  if (navigator.share) {
    try {
      await navigator.share({
        title: label,
        text: `${label}`,
        url
      });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  await copyText(url, 'Link copiado para compartilhar!');
}

async function copyCurrent() {
  if (!state.current) return;
  const { url } = getActiveOutput(state.current);
  const ok = await copyText(url, 'Link copiado!');
  if (ok) {
    el.copyBtnLabel.textContent = 'Copiado!';
    setTimeout(() => {
      el.copyBtnLabel.textContent = 'Copiar';
    }, 1800);
  }
}

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
      if (ok) showToast(successMsg);
    } catch {
      showToast('Não foi possível copiar automaticamente');
    }
    area.remove();
    return ok;
  }
}

/* ---------- History ---------- */

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistory(track) {
  const existing = loadHistory().filter((item) => item.videoId !== track.videoId);
  const entry = {
    videoId: track.videoId,
    ytUrl: track.ytUrl,
    ytThumbnail: track.ytThumbnail,
    title: track.title,
    artist: track.artist,
    album: track.album,
    year: track.year,
    cover: track.cover,
    verified: track.verified,
    verifiedSource: track.verifiedSource,
    spotifyUrl: track.spotifyUrl,
    songlinkUrl: track.songlinkUrl,
    spotifySearchUrl: track.spotifySearchUrl,
    savedAt: Date.now()
  };
  const next = [entry, ...existing].slice(0, MAX_HISTORY);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  renderHistory();
}

function renderHistory() {
  const items = loadHistory();
  if (!items.length) {
    el.historyPanel.hidden = true;
    el.historyList.innerHTML = '';
    return;
  }

  el.historyPanel.hidden = false;
  el.historyList.innerHTML = '';

  items.forEach((item) => {
    const li = document.createElement('li');
    li.className = 'history-item';

    const mainBtn = document.createElement('button');
    mainBtn.type = 'button';
    mainBtn.className = 'history-main';

    const img = document.createElement('img');
    img.src = item.cover || item.ytThumbnail || './icon-192.png';
    img.alt = '';
    img.className = 'history-thumb';
    img.loading = 'lazy';

    const meta = document.createElement('div');
    meta.className = 'history-meta';

    const title = document.createElement('span');
    title.className = 'history-title';
    title.textContent = item.title;

    const sub = document.createElement('span');
    sub.className = 'history-sub';
    sub.textContent = item.artist || 'YouTube Music';

    meta.append(title, sub);
    mainBtn.append(img, meta);

    mainBtn.addEventListener('click', () => {
      state.current = item;
      state.candidates = [];
      el.urlInput.value = item.ytUrl;
      syncInputButtons();
      renderResult(item, []);
    });

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'history-copy';
    copyBtn.title = 'Copiar link';
    copyBtn.setAttribute('aria-label', `Copiar link de ${item.title}`);
    copyBtn.innerHTML = `
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect width="14" height="14" x="8" y="8" rx="2" ry="2"></rect>
        <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"></path>
      </svg>
    `;
    copyBtn.addEventListener('click', () => {
      const { url } = getActiveOutput(item);
      copyText(url, 'Link copiado!');
    });

    li.append(mainBtn, copyBtn);
    el.historyList.appendChild(li);
  });
}

/* ---------- Feedback Helpers ---------- */

function setLoading(isLoading) {
  el.convertBtn.disabled = isLoading;
  el.convertBtn.classList.toggle('is-loading', isLoading);
  el.convertBtn.querySelector('.btn-label').textContent = isLoading
    ? 'Buscando música...'
    : 'Converter para Spotify';
}

function showError(message) {
  el.errorText.textContent = message;
  el.errorBanner.hidden = false;
}

function hideError() {
  el.errorBanner.hidden = true;
}

function showToast(message) {
  clearTimeout(state.toastTimer);
  el.toast.textContent = message;
  el.toast.hidden = false;
  state.toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, 2400);
}

init();
```[cite: 8, 9, 10, 11]

Lembre-se de manter o `config.json` com `"spotifyApi": false` e `"spotifyEndpoint": ""` para não tentar chamar `/api/spotify` no GitHub Pages[cite: 5, 7, 8, 9].
