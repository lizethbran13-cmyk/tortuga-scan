/* Luna app. Static, on-device, dark mode only. */
(function () {
  'use strict';

  var R = window.ScoutRules;
  var Core = window.LunaCore;
  var Chat = window.LunaChat;
  var OFF = 'https://world.openfoodfacts.org/api/v2/product/';
  var FIELDS = 'code,product_name,product_name_en,brands,image_front_url,ingredients_text,ingredients_text_en,nova_group,nutriments,labels,labels_tags,quantity';

  var $ = function (id) { return document.getElementById(id); };
  var foods = [], household = [], products = [], news = [];
  var prefs = Core.defaultPrefs();
  var goals = Core.defaultGoals();
  var chat = Chat.fresh();
  var shelfItems = [];
  var scanner = null, scanning = false;
  var current = 'home';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function asFood(p) {
    return {
      barcode: p.barcode, code: p.barcode, name: p.name, brand: p.brand || '', image: p.image || '',
      ingredients: p.ingredients || '', kind: 'food', nova: p.nova, nutriments: p.nutriments || {},
      labels: p.labels || '', labelsTags: p.labelsTags || [], added: p.added || '',
      listing: p.listing || '', storePick: !!p.storePick, badges: p.badges || [],
      sourceName: p.sourceName || '', sourceUrl: p.sourceUrl || '', offUrl: p.offUrl || '',
      category: ''
    };
  }
  function asHome(p) {
    return {
      barcode: p.barcode, code: p.barcode, name: p.name, brand: p.brand || '', image: p.image || '',
      ingredients: p.ingredients || '', kind: 'household', category: p.category || 'Household',
      labels: p.labels || '', labelsTags: p.labelsTags || [], added: p.added || '',
      listing: p.listing || '', storePick: !!p.storePick, sourceName: p.sourceName || '',
      sourceUrl: p.sourceUrl || ''
    };
  }

  function show(name) {
    current = name;
    document.querySelectorAll('.view').forEach(function (el) { el.classList.toggle('on', el.id === 'view-' + name); });
    document.querySelectorAll('.tabbar button').forEach(function (btn) {
      var tab = name === 'news' || name === 'approved' || name === 'avoid' || name === 'goals' || name === 'finds' || name === 'product' ? 'more' : name;
      if (name === 'home' || name === 'scan' || name === 'shelf' || name === 'chat') tab = name;
      if (name === 'finds') tab = 'more';
      btn.setAttribute('aria-current', btn.dataset.go === tab ? 'page' : 'false');
    });
    if (name !== 'scan') stopScan();
    if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
    if (name === 'news') renderNews();
    if (name === 'finds') renderFinds();
    if (name === 'approved') renderApproved();
    if (name === 'avoid') renderAvoid();
    if (name === 'goals') renderGoals();
    if (name === 'chat') renderChat();
    if (name === 'home') renderHome();
  }

  function productButton(p) {
    var flags = Core.flagProduct(p, prefs);
    var g = flags.grade;
    var band = (g.band && g.band.id) || '';
    return '<button type="button" class="item" data-code="' + esc(p.barcode) + '">' +
      (p.image ? '<img src="' + esc(p.image) + '" alt="">' : '<span class="thumb"></span>') +
      '<span><strong>' + esc(p.name) + '</strong><br><span class="muted">' + esc(p.brand || '') + '</span>' +
      (flags.flagged ? '<div class="pills"><span class="pill flag">Flagged for you</span></div>' : '') +
      '</span><span class="score pill ' + esc(band) + '">' + (g.score == null ? '—' : g.score) + '</span></button>';
  }

  function renderHome() {
    var report = news[0];
    $('homeNews').textContent = report ? (report.title + ' — ' + (report.dek || '')) : 'No news is saved on this phone yet.';
  }

  function renderNews() {
    $('newsList').innerHTML = news.map(function (report) {
      return '<article class="card"><h2>' + esc(report.title) + '</h2><p>' + esc(report.dek || '') + '</p>' +
        (report.items || []).map(function (item) {
          return '<p><strong>' + esc(item.headline) + '</strong><br>' + esc(item.summary) +
            '<br><a href="' + esc(item.sourceUrl) + '" target="_blank" rel="noopener">' + esc(item.sourceName || 'Source') + '</a></p>';
        }).join('') + '</article>';
    }).join('') || '<article class="card"><p>No news is saved on this phone.</p></article>';
  }

  function renderFinds() {
    $('findsList').innerHTML = Core.newFinds(products, 16).map(productButton).join('') || '<p class="help">No catalog items loaded.</p>';
  }

  function renderApproved() {
    var groups = Core.approvedByCategory(products);
    $('approvedList').innerHTML = groups.map(function (g) {
      return '<article class="card"><h2>' + esc(g.category) + '</h2>' + g.items.map(productButton).join('') + '</article>';
    }).join('') || '<article class="card"><p>No verified store picks are in the catalog.</p></article>';
  }

  function chipRow(el, items, selected) {
    el.innerHTML = items.map(function (item) {
      var on = selected.indexOf(item.id) >= 0;
      return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-id="' + esc(item.id) + '">' + esc(item.label) + '</button>';
    }).join('');
  }
  function selectedChips(el) {
    return Array.prototype.map.call(el.querySelectorAll('.chip.on'), function (c) { return c.dataset.id; });
  }
  function bindChips(el) {
    el.addEventListener('click', function (e) {
      var chip = e.target.closest('.chip');
      if (chip) chip.classList.toggle('on');
    });
  }

  function renderAvoid() {
    chipRow($('avoidAllergens'), Core.ALLERGENS, prefs.allergens || []);
    chipRow($('avoidThings'), Core.AVOID, prefs.avoid || []);
  }

  function renderGoals() {
    var today = Core.todayISO();
    $('goalList').innerHTML = (goals.items || []).map(function (g) {
      var done = (g.doneDates || []).indexOf(today) >= 0;
      return '<li><label><input type="checkbox" data-goal="' + esc(g.id) + '"' + (done ? ' checked' : '') + '> ' + esc(g.title) + '</label></li>';
    }).join('');
  }

  function renderChat() {
    $('chatLog').innerHTML = (chat.messages || []).map(function (m) {
      var links = (m.links || []).map(function (l) {
        var href = l.href || '#';
        var extra = /^https?:/.test(href) ? ' target="_blank" rel="noopener"' : '';
        return '<div><a href="' + esc(href) + '"' + extra + '>' + esc(l.label) + '</a></div>';
      }).join('');
      return '<div class="bubble ' + (m.role === 'user' ? 'user' : 'luna') + '">' + esc(m.text) + links + '</div>';
    }).join('');
  }

  function renderProduct(p) {
    var flags = Core.flagProduct(p, prefs);
    var g = flags.grade;
    var band = g.band || {};
    var source = p.sourceUrl || p.offUrl;
    var swaps = Core.alternativesFor(p, foods, household);
    $('productCard').innerHTML = '<article class="card">' +
      (p.image ? '<img class="photo" src="' + esc(p.image) + '" alt="">' : '') +
      '<h2>' + esc(p.name) + '</h2><p class="muted">' + esc(p.brand || '') + '</p>' +
      '<p class="pills"><span class="pill ' + esc(band.id || '') + '">' + esc(band.label || band) + '</span>' +
      '<span class="pill">' + (g.score == null ? 'No score' : g.score) + '</span>' +
      (Core.isApproved(p) ? '<span class="pill eat">Tortuga verified pick</span>' : '') + '</p>' +
      (flags.flagged ? '<p class="pill flag">Flagged: ' + esc(flags.allergens.concat(flags.avoids).map(function (h) { return h.label + ' (' + h.match + ')'; }).join(', ')) + '</p>' : '<p class="help">No match on your allergen or avoid list from this ingredient list.</p>') +
      '<p>' + esc(p.ingredients || 'No ingredient list on file.') + '</p>' +
      (source ? '<p><a href="' + esc(source) + '" target="_blank" rel="noopener">Source</a></p>' : '') +
      '<p class="help">Tortuga score from rules.js. Not an official third-party certification.</p></article>' +
      '<article class="card"><h2>Alternatives</h2>' +
      (swaps.items.length ? swaps.items.map(function (it) {
        return '<button type="button" class="item" data-code="' + esc(it.code) + '"><span>' + esc(it.name) + '</span><span class="score">' + it.score + '</span></button>';
      }).join('') : '<p class="help">' + esc(swaps.note || 'No swap on file.') + '</p>') + '</article>';
    show('product');
    rememberScan(p, flags);
  }

  function rememberScan(p, flags) {
    var scans = load(Core.SCANS_KEY, []);
    scans.unshift({ code: p.barcode, name: p.name, score: flags.grade.score, at: Core.todayISO() });
    save(Core.SCANS_KEY, scans.slice(0, 40));
    goals = Core.markGoal(goals, 'scan-today');
    if (flags.grade.score >= 60 && !flags.flagged) goals = Core.markGoal(goals, 'eat-pick');
    save(Core.GOALS_KEY, goals);
  }

  function openCode(raw) {
    var hit = Core.findByCode(products, raw);
    if (hit) { renderProduct(hit); return; }
    var candidates = R.barcodeCandidates(raw);
    if (!candidates.length) return;
    $('scanResult').innerHTML = '<article class="card"><p>Looking up ' + esc(candidates[0]) + '…</p></article>';
    var i = 0;
    (function next() {
      if (i >= candidates.length) {
        $('scanResult').innerHTML = '<article class="card"><p>I don’t know this barcode. It isn’t in the catalog, and Open Food Facts had no match. I won’t invent a product.</p></article>';
        return;
      }
      var code = candidates[i++];
      fetch(OFF + encodeURIComponent(code) + '.json?fields=' + FIELDS).then(function (res) { return res.json(); }).then(function (data) {
        if (!data || data.status !== 1 || !data.product) return next();
        var p = data.product;
        renderProduct({
          barcode: p.code || code, name: p.product_name || p.product_name_en || 'Unnamed product',
          brand: (p.brands || '').split(',')[0], image: p.image_front_url || '',
          ingredients: p.ingredients_text_en || p.ingredients_text || '', kind: 'food',
          nova: p.nova_group, nutriments: { sugars100g: p.nutriments && p.nutriments.sugars_100g },
          labels: p.labels || '', labelsTags: p.labels_tags || [], offUrl: 'https://world.openfoodfacts.org/product/' + code
        });
      }).catch(function () {
        $('scanResult').innerHTML = '<article class="card"><p>Couldn’t reach Open Food Facts. Try again or type ingredients in Tortuga Scan.</p></article>';
      });
    })();
  }

  function startScan() {
    if (scanning) return;
    if (!window.Html5Qrcode) { $('scanHint').textContent = 'Scanner library didn’t load.'; return; }
    var F = window.Html5QrcodeSupportedFormats;
    scanner = scanner || new window.Html5Qrcode('reader', {
      formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E],
      verbose: false
    });
    scanning = true;
    var last = '', n = 0;
    scanner.start({ facingMode: 'environment' }, { fps: 12, qrbox: { width: 240, height: 120 } }, function (text) {
      var code = String(text).replace(/\D/g, '');
      if (!Core.validGtin(code)) return;
      if (code === last) n++; else { last = code; n = 1; }
      if (n < 2) return;
      stopScan().then(function () { openCode(code); });
    }, function () {}).then(function () {
      $('scanHint').textContent = 'Line up the barcode. Hold steady.';
      var v = document.querySelector('#reader video');
      if (v) { v.setAttribute('playsinline', ''); v.muted = true; }
    }).catch(function (err) {
      scanning = false;
      $('scanHint').textContent = 'Camera didn’t start (' + String(err && err.message || err).slice(0, 80) + '). Type the barcode instead.';
    });
  }
  function stopScan() {
    if (!scanner || !scanning) { scanning = false; return Promise.resolve(); }
    scanning = false;
    return scanner.stop().then(function () { try { scanner.clear(); } catch (e) {} }).catch(function () {});
  }

  function renderShelf() {
    var ranked = Core.rankShelf(shelfItems, prefs);
    if (!shelfItems.length) { $('shelfRank').innerHTML = ''; return; }
    $('shelfRank').innerHTML = '<article class="card"><h2>Best on this shelf</h2><p class="help">' + esc(ranked.note) + '</p>' +
      ranked.rows.map(function (row, i) {
        var p = row.product;
        return '<div class="' + (ranked.best && ranked.best.product.barcode === p.barcode ? 'best card' : '') + '">' +
          productButton(p) + (i === 0 && ranked.best ? '<p class="help">Highlighted as the best pick Luna can grade from this shelf.</p>' : '') + '</div>';
      }).join('') + '</article>';
  }

  function addShelfProduct(p) {
    if (!p) return;
    if (!shelfItems.some(function (x) { return x.barcode === p.barcode; })) shelfItems.push(p);
    renderShelf();
  }

  function readShelfPhoto(file) {
    if (!file) return;
    var url = URL.createObjectURL(file);
    $('shelfPhoto').src = url;
    $('shelfPhoto').classList.remove('hidden');
    $('shelfHint').textContent = 'Looking for barcodes on the photo…';
    var img = new Image();
    img.onload = function () {
      var found = [];
      var done = function () {
        found.forEach(function (code) {
          var hit = Core.findByCode(products, code);
          if (hit) addShelfProduct(hit);
        });
        $('shelfHint').textContent = found.length
          ? ('Read ' + found.length + ' barcode' + (found.length === 1 ? '' : 's') + '. Add any other items you can see.')
          : 'No barcode was readable on this photo. Add the items you can see, or type a barcode. Luna will rank those with Tortuga’s score.';
      };
      if (window.BarcodeDetector) {
        var detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
        detector.detect(img).then(function (codes) {
          (codes || []).forEach(function (c) {
            var raw = String(c.rawValue || '').replace(/\D/g, '');
            if (Core.validGtin(raw) && found.indexOf(raw) < 0) found.push(raw);
          });
          done();
        }).catch(done);
      } else if (window.Html5Qrcode) {
        var once = new window.Html5Qrcode('shelfReader');
        once.scanFile(file, false).then(function (text) {
          var raw = String(text).replace(/\D/g, '');
          if (Core.validGtin(raw)) found.push(raw);
          try { once.clear(); } catch (e) {}
          done();
        }).catch(function () { done(); });
      } else done();
    };
    img.src = url;
  }

  function bootOnboard() {
    chipRow($('onboardAllergens'), Core.ALLERGENS, prefs.allergens || []);
    chipRow($('onboardAvoid'), Core.AVOID, prefs.avoid || []);
    $('onboard').classList.toggle('hidden', !!prefs.onboarded);
  }

  function bind() {
    document.body.addEventListener('click', function (e) {
      var go = e.target.closest('[data-go]');
      if (go) show(go.dataset.go);
      var item = e.target.closest('[data-code]');
      if (item) openCode(item.dataset.code);
    });
    $('scanBtn').addEventListener('click', startScan);
    $('stopBtn').addEventListener('click', function () { stopScan(); });
    $('manualForm').addEventListener('submit', function (e) {
      e.preventDefault();
      openCode($('manualCode').value);
    });
    $('shelfCam').addEventListener('change', function () { readShelfPhoto(this.files[0]); });
    $('shelfFile').addEventListener('change', function () { readShelfPhoto(this.files[0]); });
    $('shelfQuery').addEventListener('input', function () {
      var q = this.value.trim();
      if (Core.validGtin(q.replace(/\D/g, ''))) {
        $('shelfSuggest').innerHTML = '<button type="button" class="btn" id="shelfAddCode">Add barcode ' + esc(q) + '</button>';
        return;
      }
      $('shelfSuggest').innerHTML = Core.searchProducts(products, q).map(productButton).join('');
    });
    $('shelfSuggest').addEventListener('click', function (e) {
      if (e.target.id === 'shelfAddCode') {
        var hit = Core.findByCode(products, $('shelfQuery').value);
        if (hit) addShelfProduct(hit);
        else $('shelfHint').textContent = 'That barcode isn’t in the saved catalog. Scan it on the Scan tab to look it up.';
        return;
      }
      var item = e.target.closest('[data-code]');
      if (!item) return;
      e.stopPropagation();
      addShelfProduct(Core.findByCode(products, item.dataset.code));
      $('shelfQuery').value = '';
      $('shelfSuggest').innerHTML = '';
      if ($('shelfRank').scrollIntoView) $('shelfRank').scrollIntoView({ block: 'start' });
    });
    $('altQuery').addEventListener('input', function () {
      var hits = Core.searchProducts(products, this.value);
      if (!hits.length) { $('altResult').innerHTML = this.value ? '<p class="help">I don’t know that product from the saved catalog.</p>' : ''; return; }
      var swaps = Core.alternativesFor(hits[0], foods, household);
      $('altResult').innerHTML = '<p>' + esc(hits[0].name) + '</p>' +
        (swaps.items.length ? swaps.items.map(function (it) {
          return '<button type="button" class="item" data-code="' + esc(it.code) + '"><span>' + esc(it.name) + '</span><span class="score">' + it.score + '</span></button>';
        }).join('') : '<p class="help">' + esc(swaps.note) + '</p>');
    });
    $('chatForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var text = $('chatInput').value;
      $('chatInput').value = '';
      chat = Chat.respond(chat, text, {
        products: products, foods: foods, household: household, news: news, prefs: prefs, goals: goals
      }).session;
      save(Core.CHAT_KEY, chat);
      renderChat();
    });
    $('goalForm').addEventListener('submit', function (e) {
      e.preventDefault();
      goals = Core.addGoal(goals, $('goalTitle').value);
      $('goalTitle').value = '';
      save(Core.GOALS_KEY, goals);
      renderGoals();
    });
    $('goalList').addEventListener('change', function (e) {
      var id = e.target.dataset.goal;
      if (!id) return;
      if (e.target.checked) goals = Core.markGoal(goals, id);
      else {
        var today = Core.todayISO();
        (goals.items || []).forEach(function (g) {
          if (g.id === id) g.doneDates = (g.doneDates || []).filter(function (d) { return d !== today; });
        });
      }
      save(Core.GOALS_KEY, goals);
    });
    $('avoidSave').addEventListener('click', function () {
      prefs.allergens = selectedChips($('avoidAllergens'));
      prefs.avoid = selectedChips($('avoidThings'));
      prefs.onboarded = true;
      save(Core.PREFS_KEY, prefs);
      show('home');
    });
    function finishOnboard() {
      prefs.name = $('onboardName').value.trim();
      prefs.allergens = selectedChips($('onboardAllergens'));
      prefs.avoid = selectedChips($('onboardAvoid'));
      prefs.onboarded = true;
      save(Core.PREFS_KEY, prefs);
      $('onboard').classList.add('hidden');
    }
    $('onboardSave').addEventListener('click', finishOnboard);
    $('onboardSaveTop').addEventListener('click', finishOnboard);
    bindChips($('onboardAllergens'));
    bindChips($('onboardAvoid'));
    bindChips($('avoidAllergens'));
    bindChips($('avoidThings'));
    window.addEventListener('hashchange', function () {
      var hash = (location.hash || '#home').slice(1) || 'home';
      if (hash !== current) show(hash);
    });
  }

  function loadJson(path) {
    return fetch(path).then(function (r) { return r.json(); });
  }

  prefs = Object.assign(Core.defaultPrefs(), load(Core.PREFS_KEY, {}));
  goals = load(Core.GOALS_KEY, Core.defaultGoals());
  chat = load(Core.CHAT_KEY, Chat.fresh());
  bind();
  bootOnboard();

  Promise.all([
    loadJson('../data/catalog.json'),
    loadJson('../data/household.json'),
    loadJson('../data/news.json')
  ]).then(function (all) {
    foods = ((all[0] && all[0].products) || []).map(asFood);
    household = ((all[1] && all[1].products) || []).map(asHome);
    products = foods.concat(household);
    news = (all[2] && all[2].reports) || [];
    var hash = (location.hash || '#home').slice(1) || 'home';
    show(hash);
  }).catch(function () {
    $('homeNews').textContent = 'Couldn’t load the catalog. Open Luna from the Tortuga Scan site so the shared data files can load.';
  });

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () {});
    });
  }
})();
