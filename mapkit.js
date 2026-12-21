/*
 * Map helpers for Tortuga Scan. Distances, the healthy filter, hours, spot notes,
 * and the order helper. Nothing here invents a place, a menu, or a score.
 * Works in the browser (window.TortugaMap) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TortugaMap = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6 };
  var DAY_WORD = 'sunday|monday|tuesday|wednesday|thursday|friday|saturday|thurs|thur|tues|sun|mon|tue|wed|thu|fri|sat';
  var DAY_RE = '(?:' + DAY_WORD + ')';
  var EARTH_MI = 3958.8;

  function rad(n) { return n * Math.PI / 180; }

  function milesBetween(a, b) {
    if (!a || !b || typeof a.lat !== 'number' || typeof a.lng !== 'number' || typeof b.lat !== 'number' || typeof b.lng !== 'number') return null;
    var dLat = rad(b.lat - a.lat);
    var dLng = rad(b.lng - a.lng);
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * EARTH_MI * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  function formatMiles(miles) {
    if (miles == null || miles !== miles) return '';
    if (miles < 0.1) return 'under 0.1 mi';
    return (Math.round(miles * 10) / 10).toFixed(1) + ' mi';
  }

  function sortByDistance(places, here) {
    return (places || []).map(function (place, index) {
      return { place: place, index: index, miles: milesBetween(here, place) };
    }).sort(function (a, b) {
      if (a.miles == null && b.miles == null) return a.index - b.index;
      if (a.miles == null) return 1;
      if (b.miles == null) return -1;
      if (a.miles !== b.miles) return a.miles - b.miles;
      return a.index - b.index;
    });
  }

  // Healthy only uses evidence already on the grade. Unrated places stay out.
  function isHealthy(grade) {
    if (!grade) return false;
    if (grade.approved) return true;
    return grade.score != null && grade.score >= 6;
  }

  function healthyWhy(grade) {
    if (!isHealthy(grade)) return '';
    if (grade.approved && grade.score == null) return 'Tortuga approved, with no place score yet';
    if (grade.approved) return 'Tortuga approved, place score ' + grade.score;
    return 'Place score ' + grade.score + ', which is 6.0 or higher';
  }

  function unclear(reason) {
    return { status: 'unclear', reason: reason, windows: null };
  }

  function dayIndex(word) {
    var key = String(word || '').toLowerCase().replace(/\./g, '');
    return Object.prototype.hasOwnProperty.call(DAY, key) ? DAY[key] : null;
  }

  function expandDays(spec) {
    var text = String(spec || '').toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
    if (!text) return null;
    if (/^(daily|every day|7 days(?: a week)?|seven days(?: a week)?|monday\s*(?:-|–|to)\s*sunday|mon\s*(?:-|–|to)\s*sun)$/.test(text)) {
      return [0, 1, 2, 3, 4, 5, 6];
    }
    var days = [];
    var parts = text.split(/\s*(?:,\s*and|,|and)\s*/).filter(Boolean);
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      var range = part.match(new RegExp('^(' + DAY_RE + ')\\s*(?:-|–|to)\\s*(' + DAY_RE + ')$'));
      if (range) {
        var a = dayIndex(range[1]);
        var b = dayIndex(range[2]);
        if (a == null || b == null) return null;
        var d = a;
        days.push(d);
        while (d !== b) {
          d = (d + 1) % 7;
          days.push(d);
          if (days.length > 8) return null;
        }
        continue;
      }
      var one = dayIndex(part);
      if (one == null) return null;
      days.push(one);
    }
    return days.length ? days : null;
  }

  function parseClock(raw) {
    var text = String(raw || '').toLowerCase().replace(/\./g, '').replace(/\s+/g, '');
    if (text === 'noon' || text === '12noon') return { minutes: 12 * 60, mer: 'pm' };
    if (text === 'midnight') return { minutes: 0, mer: 'am', midnight: true };
    var m = text.match(/^(\d{1,2})(?::(\d{2}))?(am|pm)?$/);
    if (!m) return null;
    var hour = Number(m[1]);
    var minute = m[2] ? Number(m[2]) : 0;
    var mer = m[3] || '';
    if (hour > 23 || minute > 59) return null;
    if (!mer) {
      if (hour === 24) return { minutes: 24 * 60, mer: '' };
      if (hour > 12) return { minutes: hour * 60 + minute, hour: hour, minute: minute, mer: '' };
      return { minutes: null, hour: hour, minute: minute, mer: '' };
    }
    if (hour === 12) hour = mer === 'am' ? 0 : 12;
    else if (mer === 'pm') hour += 12;
    else if (hour > 12) return null;
    return { minutes: hour * 60 + minute, mer: mer };
  }

  function resolveRange(startRaw, endRaw) {
    var end = parseClock(endRaw);
    var start = parseClock(startRaw);
    if (!start || !end) return null;
    var startMin = start.minutes;
    var endMin = end.minutes;
    if (startMin == null && start.hour != null && end.mer) {
      var guess = parseClock(String(start.hour) + (start.minute ? ':' + String(start.minute).padStart(2, '0') : '') + end.mer);
      if (!guess || guess.minutes == null) return null;
      startMin = guess.minutes;
    }
    if (startMin == null && start.hour != null && end.hour != null && !end.mer && end.hour > 12) {
      startMin = start.hour * 60 + start.minute;
    }
    if (endMin == null && end.hour != null && end.hour > 12) endMin = end.hour * 60 + end.minute;
    if (startMin == null || endMin == null) return null;
    if (end.midnight) endMin = 24 * 60;
    return { start: startMin, end: endMin };
  }

  function addWindow(week, days, range) {
    if (!days || !range) return false;
    days.forEach(function (d) {
      week[d].open = true;
      week[d].closed = false;
      week[d].windows.push(range);
    });
    return true;
  }

  function markClosed(week, days) {
    if (!days) return false;
    days.forEach(function (d) {
      if (!week[d].open) week[d].closed = true;
    });
    return true;
  }

  function scheduleText(note) {
    var text = String(note || '');
    var cut = text.search(/:\s*/);
    if (cut >= 0 && cut < 180) text = text.slice(cut + 1);
    return text.replace(/\u2013|\u2014/g, '-').replace(/\s+/g, ' ').trim();
  }

  function parseHours(note) {
    var raw = String(note || '').trim();
    if (!raw) return unclear('No hours are saved for this place.');
    if (/for the week of|around November|different hours|not treated as a fixed|did not show a closing|opens at \d|live status|lounge on the same page lists longer|hours-of-operation block also lists|does not print (?:opening|hours|which days|Sunday)|did not include opening|did not print a weekly|does not print a weekly/i.test(raw)) {
      return unclear('The saved hours text is not a full weekly schedule.');
    }
    var text = scheduleText(raw);
    var week = [0, 1, 2, 3, 4, 5, 6].map(function () { return { open: false, closed: false, windows: [] }; });
    var closedRe = new RegExp('\\b(' + DAY_RE + '(?:\\s*(?:-|–|to)\\s*' + DAY_RE + ')?(?:\\s*(?:,\\s*and|,|and)\\s*' + DAY_RE + ')*)\\s+closed\\b|\\bclosed\\s+(' + DAY_RE + '(?:\\s*(?:-|–|to|and)\\s*' + DAY_RE + ')*)\\b|\\b(' + DAY_RE + ')s\\s+closed\\b', 'gi');
    var m;
    while ((m = closedRe.exec(text))) {
      if (!markClosed(week, expandDays(m[1] || m[2] || m[3]))) return unclear('A closed day could not be read.');
    }
    var allDay = text.match(new RegExp('\\b(' + DAY_RE + '\\s*(?:-|to)\\s*' + DAY_RE + '|daily|every day)\\s+open 24 hours\\b', 'i'));
    if (allDay) addWindow(week, expandDays(allDay[1]), { start: 0, end: 24 * 60, allDay: true });
    else if (/\bopen 24 hours\b/i.test(text)) return unclear('A 24-hour line did not say which days.');

    var daySpec = '(?:daily|every day|7 days(?: a week)?|seven days(?: a week)?|' + DAY_RE + '(?:\\s*(?:-|–|to)\\s*' + DAY_RE + ')?(?:\\s*(?:,\\s*and|,|and)\\s*' + DAY_RE + '(?:\\s*(?:-|–|to)\\s*' + DAY_RE + ')?)*)';
    var time = '(?:noon|midnight|\\d{1,2}(?::\\d{2})?\\s*(?:a\\.?m\\.?|p\\.?m\\.?)?)';
    var openSpan = text.match(new RegExp('\\bopen\\s+(' + daySpec + ')', 'i'));
    var windowRe = new RegExp('(?:(' + daySpec + ')\\s*,?\\s*)?(?:(breakfast|lunch|dinner|brunch|happy hour)\\s+)?(?:(breakfast|lunch|dinner|brunch|happy hour)\\s+)?(?:open\\s+)?(?:from\\s+)?(' + time + ')\\s*(?:-|–|to|until)\\s*(' + time + ')', 'gi');
    var found = 0;
    while ((m = windowRe.exec(text))) {
      var label = ((m[2] || '') + ' ' + (m[3] || '')).toLowerCase();
      if (label.indexOf('happy hour') >= 0) continue;
      var days = m[1] ? expandDays(m[1]) : null;
      if (!days && openSpan) days = expandDays(openSpan[1]);
      if (!days && /\b(?:daily|every day|seven days|7 days)\b/i.test(text) && !m[1]) days = [0, 1, 2, 3, 4, 5, 6];
      if (!days) continue;
      var range = resolveRange(m[4], m[5]);
      if (!range) return unclear('A time range could not be read.');
      addWindow(week, days, range);
      found++;
    }
    var until = text.match(/\buntil noon on (sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i);
    if (until) {
      var sat = dayIndex(until[1]);
      var morning = week[sat].windows.filter(function (w) { return w.start < 12 * 60; })[0];
      if (morning) morning.end = Math.max(morning.end, 12 * 60);
    }
    if (!found && !week.some(function (d) { return d.closed; })) return unclear('No opening and closing times could be read.');
    for (var d = 0; d < 7; d++) {
      if (week[d].closed && week[d].windows.length) return unclear('A day is listed as both open and closed.');
      if (!week[d].closed && !week[d].windows.length) return unclear('At least one day has no hours on file.');
    }
    return { status: 'parsed', reason: '', windows: week };
  }

  function pacificNow(date) {
    var parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      weekday: 'short',
      hour: 'numeric',
      minute: 'numeric',
      hourCycle: 'h23'
    }).formatToParts(date || new Date());
    var map = {};
    parts.forEach(function (p) { map[p.type] = p.value; });
    var weekday = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[map.weekday];
    return { day: weekday, minutes: Number(map.hour) * 60 + Number(map.minute) };
  }

  function openState(note, date) {
    var parsed = parseHours(note);
    if (parsed.status !== 'parsed') return { state: 'unclear', label: 'Hours unclear / check site', reason: parsed.reason };
    var now = pacificNow(date);
    var today = parsed.windows[now.day];
    var yesterday = parsed.windows[(now.day + 6) % 7];
    function covers(windows, minutes, overnightOnly) {
      return (windows || []).some(function (w) {
        if (w.allDay) return !overnightOnly;
        if (w.end > w.start) return !overnightOnly && minutes >= w.start && minutes < w.end;
        if (overnightOnly) return minutes < w.end;
        return minutes >= w.start;
      });
    }
    if (covers(today.windows, now.minutes, false) || covers(yesterday.windows, now.minutes, true)) {
      return { state: 'open', label: 'Open now', reason: '' };
    }
    return { state: 'closed', label: 'Closed now', reason: '' };
  }

  function hoursCoverage(places) {
    var parsed = 0;
    var unclearCount = 0;
    (places || []).forEach(function (place) {
      if (parseHours(place && place.hoursNote).status === 'parsed') parsed++;
      else unclearCount++;
    });
    return { total: (places || []).length, parsed: parsed, unclear: unclearCount };
  }

  function clean(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function addSpot(list, draft) {
    var name = clean(draft && draft.name);
    var where = clean(draft && draft.where);
    if (!name || !where) return { spots: (list || []).slice(), status: 'missing' };
    var spot = {
      id: 'spot-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
      name: name,
      where: where,
      website: clean(draft && draft.website),
      note: clean(draft && draft.note)
    };
    return { spots: [spot].concat(list || []), status: 'saved' };
  }

  function removeSpot(list, id) {
    return (list || []).filter(function (spot) { return spot && spot.id !== id; });
  }

  function spotsText(list) {
    var spots = list || [];
    if (!spots.length) return 'Spot suggestions for Scout\n(nothing saved on this phone yet)';
    var lines = ['Spot suggestions for Scout', 'Saved on this phone. Not added to the map.'];
    spots.forEach(function (spot, i) {
      lines.push('');
      lines.push((i + 1) + '. ' + spot.name);
      lines.push('Where: ' + spot.where);
      if (spot.website) lines.push('Website: ' + spot.website);
      if (spot.note) lines.push('Note: ' + spot.note);
    });
    return lines.join('\n');
  }

  function orderHelper(place) {
    place = place || {};
    var offerings = (place.offerings || []).filter(function (item) { return item && item.name; });
    var notes = (place.sourcedNotes || []).filter(function (note) { return note && note.text; });
    return {
      picks: offerings.filter(function (item) { return item.suggest === 'get'; }),
      skips: offerings.filter(function (item) { return item.suggest === 'skip'; }),
      listed: offerings.filter(function (item) { return item.suggest !== 'get' && item.suggest !== 'skip'; }),
      notes: notes,
      empty: offerings.length === 0,
      website: place.website || '',
      orderUrl: place.orderUrl || '',
      sources: place.sources || []
    };
  }

  return {
    milesBetween: milesBetween,
    formatMiles: formatMiles,
    sortByDistance: sortByDistance,
    isHealthy: isHealthy,
    healthyWhy: healthyWhy,
    parseHours: parseHours,
    openState: openState,
    hoursCoverage: hoursCoverage,
    addSpot: addSpot,
    removeSpot: removeSpot,
    spotsText: spotsText,
    orderHelper: orderHelper
  };
});
