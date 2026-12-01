/**
 * YouTube id parsing and oEmbed verification (Phase 12). oEmbed needs no key: 200 = the video exists
 * and can be embedded, 401 = embedding disabled, 404/400 = removed, private or a bad id.
 */
export const ID_RE = /^[A-Za-z0-9_-]{11}$/;

/** youtu.be/ID, youtube.com/watch?v=ID, /embed/ID, /shorts/ID, /live/ID, or a bare id -> id, else null. */
export function parseYoutubeId(input) {
  const s = String(input || '').trim();
  if (ID_RE.test(s)) return s;
  let u;
  try { u = new URL(s.startsWith('http') ? s : `https://${s}`); } catch { return null; }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/) || [])[1] || null;
  }
  return id && ID_RE.test(id) ? id : null;
}

/** { ok, title, channel } or { ok: false, reason }. */
export async function verifyOembed(youtubeId) {
  const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${youtubeId}`)}&format=json`;
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  } catch {
    return { ok: false, status: 0, reason: 'Could not reach YouTube to verify the video' };
  }
  if (res.status === 401) return { ok: false, status: 401, reason: 'This video does not allow embedding' };
  if (!res.ok) return { ok: false, status: res.status, reason: `YouTube says this video is unavailable (${res.status})` };
  const j = await res.json().catch(() => null);
  if (!j?.title || !j?.author_name) return { ok: false, status: res.status, reason: 'YouTube returned no title' };
  return { ok: true, status: 200, title: j.title, channel: j.author_name };
}
