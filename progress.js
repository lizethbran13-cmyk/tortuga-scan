/*
 * Scan history, weekly score, badges, and Torty's growth.
 * Scores come from scans already saved. Nothing here is uploaded.
 * Works in the browser (window.TortugaProgress) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TortugaProgress = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var RECENT_CAP = 60;
  var LOG_CAP = 200;

  function laDate(date) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Los_Angeles',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(d);
    } catch (e) {
      function pad(n) { return (n < 10 ? '0' : '') + n; }
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }
  }

  function parseDay(iso) {
    var parts = String(iso || '').slice(0, 10).split('-');
    if (parts.length < 3) return null;
    return new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  }

  function formatDay(utc) {
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return utc.getUTCFullYear() + '-' + pad(utc.getUTCMonth() + 1) + '-' + pad(utc.getUTCDate());
  }

  function addDays(iso, n) {
    var utc = parseDay(iso);
    if (!utc) return '';
    utc.setUTCDate(utc.getUTCDate() + n);
    return formatDay(utc);
  }

  // Monday–Sunday. iso is a calendar date, not a moment.
  function weekStart(iso) {
    var utc = parseDay(iso);
    if (!utc) return '';
    var day = utc.getUTCDay();
    var delta = day === 0 ? 6 : day - 1;
    utc.setUTCDate(utc.getUTCDate() - delta);
    return formatDay(utc);
  }

  function pushRecent(list, item, cap) {
    var code = String(item && item.code || '');
    var next = (list || []).filter(function (row) { return String(row.code || '') !== code; });
    next.unshift(item);
    return next.slice(0, cap || RECENT_CAP);
  }

  function pushLog(list, item, cap) {
    return [item].concat(list || []).slice(0, cap || LOG_CAP);
  }

  function dayOf(scan) {
    if (scan && scan.day) return String(scan.day).slice(0, 10);
    if (scan && scan.at) return laDate(scan.at);
    return '';
  }

  function weekly(log, today) {
    var start = weekStart(today);
    var end = addDays(start, 7);
    var rows = (log || []).filter(function (scan) {
      var day = dayOf(scan);
      return day && start && day >= start && day < end && scan.score != null && scan.score === scan.score;
    });
    if (!rows.length) return { score: null, count: 0, weekStart: start, weekEnd: addDays(start, 6) };
    var sum = rows.reduce(function (n, scan) { return n + Number(scan.score); }, 0);
    return { score: Math.round(sum / rows.length), count: rows.length, weekStart: start, weekEnd: addDays(start, 6) };
  }

  function streak(log) {
    var rows = (log || []).slice().sort(function (a, b) {
      return String(b.at || b.day || '').localeCompare(String(a.at || a.day || ''));
    });
    var n = 0;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].score != null && rows[i].score >= 60) n += 1;
      else break;
    }
    return n;
  }

  function stage(count) {
    if (count >= 40) return { id: 'desert', label: 'Desert Torty', line: 'I’ve been at this a while.' };
    if (count >= 15) return { id: 'sturdy', label: 'Sturdy Torty', line: 'The shell’s filling in.' };
    if (count >= 5) return { id: 'growing', label: 'Growing Torty', line: 'Still growing. Keep scanning.' };
    if (count >= 1) return { id: 'little', label: 'Little Torty', line: 'First steps out of the shell.' };
    return { id: 'hatchling', label: 'Hatchling', line: 'Scan something and I’ll start growing.' };
  }

  function badges(log, extras) {
    extras = extras || {};
    var count = (log || []).length;
    var out = [];
    if (count >= 1) out.push({ id: 'first-scan', label: 'First scan' });
    if (count >= 10) out.push({ id: 'ten-scans', label: '10 scans' });
    if (count >= 25) out.push({ id: 'twenty-five', label: '25 scans' });
    if (streak(log) >= 3) out.push({ id: 'clean-streak', label: 'Clean streak' });
    if ((extras.swaps || 0) >= 1) out.push({ id: 'first-swap', label: 'First swap' });
    var week = weekly(log, extras.today || laDate(new Date()));
    if (week.count >= 3 && week.score != null && week.score >= 60) out.push({ id: 'clean-week', label: 'Clean week' });
    if ((extras.pantry || 0) >= 1) out.push({ id: 'pantry', label: 'Pantry check' });
    return out;
  }

  return {
    RECENT_CAP: RECENT_CAP,
    LOG_CAP: LOG_CAP,
    laDate: laDate,
    weekStart: weekStart,
    addDays: addDays,
    pushRecent: pushRecent,
    pushLog: pushLog,
    weekly: weekly,
    streak: streak,
    stage: stage,
    badges: badges
  };
});
