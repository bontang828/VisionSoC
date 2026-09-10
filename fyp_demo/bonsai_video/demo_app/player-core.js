/* Pure playback decisions, shared with the automated tests. */
(function (root) {
  'use strict';
  function formatTime(value, precise = false) {
    const millis = Math.round(Math.max(0, Number(value) || 0) * 1000);
    const seconds = precise ? Math.floor(millis / 1000) : Math.floor(Math.max(0, value));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}${precise ? '.' + String(millis % 1000).padStart(3, '0') : ''}`;
  }
  function parseTime(text) {
    const value = String(text).trim();
    if (/^\d+(\.\d{1,3})?$/.test(value)) return Number(value);
    const match = /^(\d+):([0-5]\d)(\.\d{1,3})?$/.exec(value);
    return match ? Number(match[1]) * 60 + Number(match[2]) + Number(match[3] || 0) : NaN;
  }
  function validClip(clip, duration) {
    return clip && typeof clip.id === 'string' && clip.id.startsWith('c-') &&
      typeof clip.title === 'string' && clip.title.trim().length > 0 && clip.title.length <= 80 &&
      Number.isFinite(clip.start) && Number.isFinite(clip.end) && clip.start >= 0 &&
      clip.end <= duration + 0.000001 && clip.end - clip.start >= 0.25;
  }
  function nextId(queue, current, repeat) {
    const index = queue.indexOf(current);
    if (!queue.length) return null;
    if (index < 0) return queue[0];
    if (index + 1 < queue.length) return queue[index + 1];
    return repeat ? queue[0] : null;
  }
  function selectionStart(queue, current, order, includeCurrent = true) {
    if (includeCurrent && queue.includes(current)) return current;
    const position = order.indexOf(current);
    return queue.find(id => order.indexOf(id) > position) || queue[0] || null;
  }
  const api = { formatTime, parseTime, validClip, nextId, selectionStart };
  if (typeof module !== 'undefined') module.exports = api;
  root.BonsaiCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
