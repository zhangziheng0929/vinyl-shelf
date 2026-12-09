'use strict';

/**
 * GET /api/playlist?id=123456
 * GET /api/playlist?code=abc123   （163cn.tv 短链）
 *
 * 返回：
 * {
 *   "name": "歌单名",
 *   "cover": "https://...",
 *   "count": 50,
 *   "tracks": [{ id, name, artist, album, year, duration, cover }]
 * }
 *
 * 说明：这里只读取公开歌单的元数据，不涉及播放地址，也不需要用户登录态。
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
  const m = loc.match(/[?&]id=(\d+)/) || loc.match(/playlist\/(\d+)/);
  if (m) return m[1];

  // 少数短链会先跳到一个中转页，再跟随一次拿最终地址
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

async function fetchPlaylistData(id) {
  // v6 接口会返回完整 trackIds（即使 tracks 只有前 10 首）
  const data = await getJson(MUSIC_BASE + '/api/v6/playlist/detail?id=' + id);
  const pl = data.playlist || data.result;

  if (!pl) throw new Error('NOT_FOUND');

  // 歌单详情接口通常只返回前 10 首，完整曲目要按 trackIds 再批量查一次
  let rawTracks = pl.tracks || [];
  const ids = (pl.trackIds || [])
    .map((t) => t.id)
    .filter(Boolean)
    .slice(0, 200);

  if (ids.length > rawTracks.length) {
    try {
      const detail = await getJson(
        MUSIC_BASE + '/api/song/detail?ids=' + encodeURIComponent(JSON.stringify(ids))
      );
      const songs = (detail && detail.songs) || [];
      if (songs.length) {
        const byId = new Map(songs.map((s) => [s.id, s]));
        // 按歌单原顺序还原
        const ordered = ids.map((sid) => byId.get(sid)).filter(Boolean);
        if (ordered.length > rawTracks.length) rawTracks = ordered;
      }
    } catch (err) {
      // 批量查询被限流时，退回旧接口再试一次（部分歌单旧接口会返回全量）
      try {
        const legacy = await getJson(MUSIC_BASE + '/api/playlist/detail?id=' + id);
        const lpl = legacy.result || legacy.playlist;
        if (lpl && Array.isArray(lpl.tracks) && lpl.tracks.length > rawTracks.length) {
          rawTracks = lpl.tracks;
        }
      } catch (err2) {
        // 两个都失败就保留 v6 返回的前 10 首
      }
    }
  }

  const tracks = rawTracks
    .map(normalizeTrack)
    .filter((t) => t.id)
    .slice(0, 200);

  return {
    name: pl.name || '网易云歌单',
    cover: pl.coverImgUrl || '',
    count: pl.trackCount || tracks.length,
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
      res.status(400).json({ error: 'missing or invalid playlist id' });
      return;
    }

    const payload = await fetchPlaylistData(id);
    res.status(200).json(payload);
  } catch (err) {
    if (err && err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'playlist not found' });
      return;
    }
    res.status(502).json({
      error: 'upstream failed',
      detail: String((err && err.message) || err)
    });
  }
};

module.exports = handler;
module.exports.fetchPlaylistData = fetchPlaylistData;
