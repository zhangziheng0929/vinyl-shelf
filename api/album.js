'use strict';

/**
 * GET /api/album?id=123456
 * GET /api/album?code=abc123   （163cn.tv 短链）
 *
 * 返回结构同 /api/playlist：
 * { "name": "专辑名", "cover": "https://...", "count": 12,
 *   "tracks": [{ id, name, artist, album, year, duration, cover }] }
 */

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 ' +
  '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const MUSIC_BASE = 'https://music.163.com';

async function getJson(url, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || 8000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': UA,
        Referer: MUSIC_BASE + '/',
        Accept: 'application/json, text/plain, */*'
      }
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function resolveShortCode(code) {
  const url = 'https://163cn.tv/' + encodeURIComponent(code);

  const res = await fetch(url, {
    redirect: 'manual',
    headers: { 'User-Agent': UA }
  });
  const loc = res.headers.get('location') || '';
  const m = loc.match(/[?&]id=(\d+)/) || loc.match(/album\/(\d+)/);
  if (m) return m[1];

  const res2 = await fetch(url, { headers: { 'User-Agent': UA } });
  const m2 = (res2.url || '').match(/[?&]id=(\d+)/);
  return m2 ? m2[1] : '';
}

function normalizeTrack(t) {
  const artists = t.ar || t.artists || [];
  const album = t.al || t.album || {};
  const ms = t.dt || t.duration || 0;

  let cover = album.picUrl || album.blurPicUrl || '';
  if (cover && cover.indexOf('?') === -1) cover += '?param=500y500';

  return {
    id: t.id || 0,
    name: t.name || '',
    artist: artists
      .map((a) => (a && a.name ? a.name : ''))
      .filter(Boolean)
      .join(' / '),
    album: album.name || '',
    year: album.publishTime ? new Date(album.publishTime).getFullYear() : '',
    duration: Math.round(ms / 1000),
    cover
  };
}

async function fetchAlbumData(id) {
  const data = await getJson(MUSIC_BASE + '/api/album/' + id);
  if (!data || data.code !== 200) {
    const err = new Error('UPSTREAM_CODE');
    err.detail = 'code=' + (data && data.code);
    throw err;
  }

  const album = data.album || {};
  const songs = album.songs || data.songs || [];
  const tracks = songs
    .map(normalizeTrack)
    .filter((t) => t.id)
    .slice(0, 200);

  if (!tracks.length) throw new Error('EMPTY');

  return {
    name: album.name || '网易云专辑',
    cover: album.picUrl || '',
    count: tracks.length,
    tracks
  };
}

const handler = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const query = req.query || {};
  const url = new URL(req.url || '/', 'http://localhost');
  let id = String(query.id || url.searchParams.get('id') || '').trim();
  const code = String(query.code || url.searchParams.get('code') || '').trim();

  try {
    if (!id && code) id = await resolveShortCode(code);
    if (!/^\d{5,}$/.test(id)) {
      res.status(400).json({ error: 'missing or invalid album id' });
      return;
    }

    const payload = await fetchAlbumData(id);
    res.status(200).json(payload);
  } catch (err) {
    res.status(502).json({
      error: 'upstream failed',
      detail: String((err && err.message) || err) + (err && err.detail ? ' ' + err.detail : '')
    });
  }
};

module.exports = handler;
module.exports.fetchAlbumData = fetchAlbumData;
