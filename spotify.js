// Função serverless opcional para Vercel (ou adaptável para Cloudflare Workers / Netlify).
// Permite retornar o link EXATO `https://open.spotify.com/track/{id}` usando a API oficial do Spotify.
//
// Como ativar:
// 1. Configure as variáveis de ambiente no painel da Vercel:
//    - SPOTIFY_CLIENT_ID
//    - SPOTIFY_CLIENT_SECRET
//    (Obs.: desde fev/2026 o Spotify exige conta Premium para apps em Development Mode.)
// 2. Altere "spotifyApi": true em config.json.

let cachedToken = null;
let tokenExpiresAt = 0;

async function getSpotifyToken() {
  const now = Date.now();
  if (cachedToken && now < tokenExpiresAt - 30_000) {
    return cachedToken;
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error('Missing Spotify credentials');
  }

  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: 'grant_type=client_credentials'
  });

  if (!res.ok) {
    throw new Error(`Spotify auth failed: ${res.status}`);
  }

  const data = await res.json();
  cachedToken = data.access_token;
  tokenExpiresAt = now + (data.expires_in || 3600) * 1000;
  return cachedToken;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const title = String(req.query.title || '').trim();
  const artist = String(req.query.artist || '').trim();
  const q = String(req.query.q || [artist, title].filter(Boolean).join(' ')).trim();

  if (!q) {
    return res.status(400).json({ error: 'Missing query parameter' });
  }

  try {
    const token = await getSpotifyToken();
    const searchQuery =
      artist && title ? `track:${title} artist:${artist}` : q;

    const searchRes = await fetch(
      `https://api.spotify.com/v1/search?q=${encodeURIComponent(searchQuery)}&type=track&limit=5&market=BR`,
      {
        headers: { Authorization: `Bearer ${token}` }
      }
    );

    if (!searchRes.ok) {
      return res.status(searchRes.status).json({ error: 'Spotify search failed' });
    }

    const payload = await searchRes.json();
    let track = payload?.tracks?.items?.[0] || null;

    // Fallback to plain search query if strict field filter returned nothing
    if (!track && searchQuery !== q) {
      const retryRes = await fetch(
        `https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=track&limit=5&market=BR`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      if (retryRes.ok) {
        const retryPayload = await retryRes.json();
        track = retryPayload?.tracks?.items?.[0] || null;
      }
    }

    if (!track) {
      return res.status(404).json({ error: 'Track not found' });
    }

    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).json({
      url: track.external_urls?.spotify || null,
      title: track.name,
      artist: (track.artists || []).map((a) => a.name).join(', '),
      album: track.album?.name || '',
      year: track.album?.release_date ? track.album.release_date.slice(0, 4) : '',
      cover: track.album?.images?.[0]?.url || ''
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
}
