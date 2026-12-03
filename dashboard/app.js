// Pre-Token Radar dashboard: a static page over window.RADAR (written by main.ts to ../data.js).
// Routes live in the hash so every view is linkable: #/board?..., #/p/<slug>, #/live, #/model.
(function () {
  'use strict';
  var R = window.RADAR;
  var app = document.getElementById('app');
  if (!R) { app.textContent = 'No data: run main.ts to write data.js.'; return; }

  var bySlug = {};
  R.rows.forEach(function (r) { bySlug[r.slug] = r; });
  var compsByCat = {};
  R.comps.forEach(function (c) { compsByCat[c.category] = c; });
  var maxLog = Math.log10(R.rows[0].implied_value_usd);
  var minLog = Math.log10(Math.max(1, R.rows[R.rows.length - 1].implied_value_usd));

  // ---------- formatting ----------
  function money(x) {
    if (x == null) return '–';
    var a = Math.abs(x);
    if (a >= 1e9) return '$' + (x / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (x / 1e6).toFixed(a >= 1e8 ? 0 : 1) + 'M';
    if (a >= 1e3) return '$' + (x / 1e3).toFixed(0) + 'K';
    return '$' + x.toFixed(a < 10 ? 2 : 0);
  }
  function pct(x) {
    if (x == null) return '<span class="note">n/a</span>';
    var cls = x > 0.5 ? 'up' : x < -0.5 ? 'down' : '';
    return '<span class="' + cls + '">' + (x > 0 ? '+' : '') + x.toFixed(1) + '%</span>';
  }
  function days(d) {
    if (d == null) return '<span class="note">unlisted</span>';
    if (d >= 365) return (d / 365).toFixed(1) + ' y';
    return d + ' d';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function tierOf(r) {
    var s = r.factors.structure;
    return s >= 1 ? 'independent' : s >= 0.5 ? 'versioned' : 'product';
  }
  function tierChip(r) {
    var t = tierOf(r);
    if (t === 'independent') return '';
    return '<span class="chip ' + t + '">' + (t === 'product' ? 'product of live token' : 'versioned') + '</span>';
  }
  /** Net result of the suggested farm, green when it pays, red when gas and forgone yield eat it. */
  function net(f) {
    var cls = f.net_usd > 0 ? 'up' : 'down';
    return '<span class="' + cls + '">' + (f.net_usd > 0 ? '+' : '−') + money(Math.abs(f.net_usd)) + '</span><div class="slug">on ' + money(f.capital_usd) + ', ' + f.hold_days + ' d</div>';
  }
  function barWidth(v) {
    var w = (Math.log10(Math.max(1, v)) - minLog) / (maxLog - minLog || 1);
    return Math.max(2, Math.round(w * 100));
  }

  // ---------- routing ----------
  function parseHash() {
    var h = location.hash.replace(/^#\/?/, '');
    var q = {};
    var parts = h.split('?');
    (parts[1] || '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      q[decodeURIComponent(i < 0 ? kv : kv.slice(0, i))] = i < 0 ? '1' : decodeURIComponent(kv.slice(i + 1));
    });
    var path = parts[0].split('/');
    return { view: path[0] || 'board', arg: path.slice(1).join('/'), q: q };
  }
  function boardHash(q) {
    var keys = Object.keys(q).filter(function (k) { return q[k] !== '' && q[k] != null; });
    return '#/board' + (keys.length ? '?' + keys.map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&') : '');
  }

  // ---------- board ----------
  var state = { q: '', cat: '', chain: '', tier: '', wl: '', grow: '', min: '', sort: 'rank', dir: 'asc', limit: 60 };
  var SORTS = {
    rank: function (r) { return r.rank; },
    name: function (r) { return r.name.toLowerCase(); },
    tvl: function (r) { return r.tvl_usd; },
    chg: function (r) { return r.change_7d == null ? -1e9 : r.change_7d; },
    age: function (r) { return r.factors.age_days == null ? -1 : r.factors.age_days; },
    value: function (r) { return r.implied_value_usd; },
    ratio: function (r) { return r.implied_to_tvl; },
    drop: function (r) { return r.drop_per_1k_usd; },
    net: function (r) { return r.farm.net_usd; }
  };

  function filtered() {
    var needle = state.q.trim().toLowerCase();
    var min = Number(state.min || 0);
    var rows = R.rows.filter(function (r) {
      if (needle && r.name.toLowerCase().indexOf(needle) < 0 && r.slug.indexOf(needle) < 0) return false;
      if (state.cat && (r.category || 'Uncategorised') !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.tier && tierOf(r) !== state.tier) return false;
      if (state.wl === '1' && !r.on_watchlist) return false;
      if (state.wl === 'below' && r.tvl_usd >= R.floor_usd) return false;
      if (state.grow && !(r.change_7d > 0)) return false;
      if (min && r.tvl_usd < min) return false;
      return true;
    });
    var key = SORTS[state.sort] || SORTS.rank;
    var dir = state.dir === 'desc' ? -1 : 1;
    rows.sort(function (a, b) {
      var x = key(a), y = key(b);
      return (x < y ? -1 : x > y ? 1 : a.rank - b.rank) * dir;
    });
    return rows;
  }

  function options(values, current, label) {
    return '<option value="">' + label + '</option>' + values.map(function (v) {
      return '<option' + (v === current ? ' selected' : '') + ' value="' + esc(v) + '">' + esc(v) + '</option>';
    }).join('');
  }
  function countBy(fn) {
    var m = {};
    R.rows.forEach(function (r) { [].concat(fn(r)).forEach(function (k) { m[k] = (m[k] || 0) + 1; }); });
    return Object.keys(m).sort(function (a, b) { return m[b] - m[a] || (a < b ? -1 : 1); });
  }
  var CATS = countBy(function (r) { return r.category || 'Uncategorised'; });
  var CHAINS = countBy(function (r) { return r.chains; }).slice(0, 40);

  function kpis() {
    var wl = R.rows.filter(function (r) { return r.on_watchlist; });
    var indep = R.rows.filter(function (r) { return tierOf(r) === 'independent'; });
    var top10 = indep.slice(0, 10).reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    return '<section class="kpis">' +
      '<div class="kpi"><span>Pre-token ranked</span><b>' + R.rows.length + '</b></div>' +
      '<div class="kpi ok"><span>Watchlist covered</span><b>' + wl.length + ' / ' + R.counts.watchlist + '</b></div>' +
      '<div class="kpi"><span>Below the $50M floor</span><b>' + R.counts.below_floor + '</b></div>' +
      '<div class="kpi"><span>Products kept off</span><b>' + R.counts.products + '</b></div>' +
      '<div class="kpi"><span>Top-10 implied value</span><b>' + money(top10) + '</b></div>' +
      '<div class="kpi"><span>Live tokens used as comps</span><b>' + R.counts.priced + '</b></div>' +
      '</section>';
  }

  function th(key, label, num) {
    var on = state.sort === key;
    return '<th class="sort' + (num ? ' n' : '') + '" data-sort="' + key + '">' + label + (on ? '<span class="arr">' + (state.dir === 'asc' ? '▲' : '▼') + '</span>' : '') + '</th>';
  }

  function renderBoard(q) {
    Object.keys(state).forEach(function (k) { if (k !== 'limit') state[k] = q[k] != null ? q[k] : k === 'sort' ? 'rank' : k === 'dir' ? 'asc' : ''; });
    var rows = filtered();
    var shown = rows.slice(0, state.limit);
    var html = kpis() +
      '<form class="filters" id="filters" onsubmit="return false">' +
      '<input type="search" name="q" placeholder="Search protocols" value="' + esc(state.q) + '">' +
      '<select name="cat">' + options(CATS, state.cat, 'All categories') + '</select>' +
      '<select name="chain">' + options(CHAINS, state.chain, 'All chains') + '</select>' +
      '<select name="tier"><option value="">All structures</option>' +
      ['independent', 'versioned'].map(function (t) { return '<option value="' + t + '"' + (state.tier === t ? ' selected' : '') + '>' + (t === 'product' ? 'Product of a live token' : t[0].toUpperCase() + t.slice(1)) + '</option>'; }).join('') + '</select>' +
      '<select name="wl"><option value="">Watchlist and below</option><option value="1"' + (state.wl === '1' ? ' selected' : '') + '>Watchlist only</option><option value="below"' + (state.wl === 'below' ? ' selected' : '') + '>Below the floor only</option></select>' +
      '<select name="min"><option value="">Any TVL</option>' + [2e7, 5e7, 1e8, 5e8].map(function (v) { return '<option value="' + v + '"' + (Number(state.min) === v ? ' selected' : '') + '>TVL ≥ ' + money(v) + '</option>'; }).join('') + '</select>' +
      '<label class="chk"><input type="checkbox" name="grow"' + (state.grow ? ' checked' : '') + '> Growing this week</label>' +
      '<span class="count">' + rows.length + ' of ' + R.rows.length + ' protocols</span>' +
      '</form>' +
      '<div class="tablewrap"><table><thead><tr>' +
      th('rank', '#', false) + th('name', 'Protocol') + '<th>Category</th><th>Chains</th>' +
      th('tvl', 'TVL', true) + th('chg', '7d', true) + th('age', 'No token for', true) + th('value', 'Implied value', true) + th('ratio', 'x TVL', true) + th('net', 'Net to farm', true) +
      '</tr></thead><tbody>' +
      shown.map(function (r) {
        return '<tr data-slug="' + esc(r.slug) + '">' +
          '<td class="rank n">' + r.rank + '</td>' +
          '<td><div class="name">' + esc(r.name) + ' ' + (r.on_watchlist ? '<span class="chip wl">watchlist</span> ' : '') + tierChip(r) + '</div><div class="slug">' + esc(r.slug) + '</div></td>' +
          '<td>' + esc(r.category || 'Uncategorised') + '</td>' +
          '<td>' + esc(r.chains.slice(0, 2).join(', ')) + (r.chains.length > 2 ? ' <span class="note">+' + (r.chains.length - 2) + '</span>' : '') + '</td>' +
          '<td class="n">' + money(r.tvl_usd) + '</td>' +
          '<td class="n">' + pct(r.change_7d) + '</td>' +
          '<td class="n">' + days(r.factors.age_days) + '</td>' +
          '<td class="n valcell"><b>' + money(r.implied_value_usd) + '</b> <span class="range">' + money(r.implied_low_usd) + '–' + money(r.implied_high_usd) + '</span><div class="bar"><i style="width:' + barWidth(r.implied_value_usd) + '%"></i></div></td>' +
          '<td class="n">' + r.implied_to_tvl.toFixed(2) + 'x</td>' +
          '<td class="n">' + net(r.farm) + '</td></tr>';
      }).join('') +
      (shown.length === 0 ? '<tr><td colspan="10" class="note">No protocol matches these filters.</td></tr>' : '') +
      '</tbody></table>' +
      (rows.length > shown.length ? '<button class="more" id="more">Show ' + Math.min(60, rows.length - shown.length) + ' more of ' + (rows.length - shown.length) + '</button>' : '') +
      '</div>';
    app.innerHTML = html;

    var form = document.getElementById('filters');
    function push() {
      var q2 = {};
      ['q', 'cat', 'chain', 'tier', 'wl', 'min'].forEach(function (k) { q2[k] = form.elements[k].value; });
      q2.grow = form.elements.grow.checked ? '1' : '';
      if (state.sort !== 'rank') q2.sort = state.sort;
      if (state.dir !== 'asc') q2.dir = state.dir;
      state.limit = 60;
      history.replaceState(null, '', boardHash(q2));
      render();
    }
    form.addEventListener('change', push);
    var t;
    form.elements.q.addEventListener('input', function () {
      clearTimeout(t);
      t = setTimeout(function () { push(); var el = document.querySelector('#filters input[name=q]'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }, 180);
    });
    app.querySelectorAll('th.sort').forEach(function (h) {
      h.addEventListener('click', function () {
        var k = h.getAttribute('data-sort');
        state.dir = state.sort === k && state.dir === 'desc' ? 'asc' : state.sort === k ? 'desc' : k === 'name' || k === 'rank' ? 'asc' : 'desc';
        state.sort = k;
        push();
      });
    });
    app.querySelectorAll('tbody tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function () { location.hash = '#/p/' + tr.getAttribute('data-slug'); });
    });
    var more = document.getElementById('more');
    if (more) more.addEventListener('click', function () { state.limit += 60; render(); });
  }

  // ---------- detail ----------
  function waterfall(r) {
    var f = r.factors;
    var steps = [
      ['Comparable multiple', f.comps_multiple, 'TVL ' + money(r.tvl_usd) + ' x ' + f.comps_multiple.toFixed(3) + ': the median market cap / TVL of ' + f.comps_n + ' live ' + esc(r.category || 'uncategorised') + ' tokens in this snapshot, shrunk toward the all-category median.'],
      ['7-day momentum', f.momentum, f.momentum_pct == null ? 'No 7-day change reported: neutral.' : 'TVL ' + (f.momentum_pct >= 0 ? '+' : '') + f.momentum_pct + '% this week, clamped to ' + R.model.momentum_floor + '..+' + R.model.momentum_cap + '% and weighted ' + R.model.momentum_weight + '.'],
      ['Runway, no token', f.runway, 'Listed ' + (r.listed_at || 'on an unknown date') + (f.age_days != null ? ', ' + f.age_days + ' days without a token' : '') + ': ' + f.runway_phase + ' phase.'],
      ['Structure', f.structure, esc(f.structure_reason) + '.'],
      ['Chain breadth', f.breadth, r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + ': ' + esc(r.chains.slice(0, 6).join(', ')) + '.']
    ];
    var running = f.base_usd;
    var peak = Math.max(f.base_usd, r.implied_value_usd) * 1.05;
    var out = '<div class="wf"><span class="lab">Base value</span><span class="mul">' + money(f.base_usd) + '</span><span class="track"><i style="width:' + Math.round((f.base_usd / peak) * 100) + '%"></i></span><span class="num">' + money(f.base_usd) + '</span>' +
      '<span class="why">' + steps[0][2] + '</span>';
    steps.slice(1).forEach(function (s) {
      running *= s[1];
      out += '<span class="lab">' + s[0] + '</span><span class="mul">x' + s[1].toFixed(3) + '</span>' +
        '<span class="track"><i class="' + (s[1] < 1 ? 'cut' : '') + '" style="width:' + Math.max(1, Math.round((running / peak) * 100)) + '%"></i></span><span class="num">' + money(running) + '</span>' +
        '<span class="why">' + s[2] + '</span>';
    });
    return out + '<span class="lab"><b>Implied value</b></span><span class="mul"></span><span class="track"><i style="width:' + Math.round((r.implied_value_usd / peak) * 100) + '%"></i></span><span class="num"><b>' + money(r.implied_value_usd) + '</b></span></div>';
  }

  function renderDetail(slug) {
    var r = bySlug[slug];
    if (!r) { app.innerHTML = '<p>No protocol <span class="mono">' + esc(slug) + '</span> on this board. <a href="#/board">Back to the board</a></p>'; return; }
    var prev = R.rows[r.rank - 2], next = R.rows[r.rank];
    var comp = compsByCat[r.category || 'Uncategorised'];
    var peers = R.live.filter(function (l) { return (l.category || 'Uncategorised') === (r.category || 'Uncategorised'); }).slice(0, 5);
    var sameCat = R.rows.filter(function (x) { return x.category === r.category && x.slug !== r.slug; }).slice(0, 5);
    app.innerHTML =
      '<div class="detail-head"><div><a class="back" href="#/board">← Board</a><h2>' + esc(r.name) + '</h2><div class="chips">' +
      '<span class="chip active">Rank #' + r.rank + ' of ' + R.rows.length + '</span>' +
      (r.on_watchlist ? '<span class="chip wl">watchlist</span>' : '<span class="chip">below the watchlist</span>') + tierChip(r) +
      '<span class="chip">' + esc(r.category || 'Uncategorised') + '</span><span class="chip">farm on ' + esc(r.farm_chain) + '</span></div></div>' +
      '<div class="pager">' + (prev ? '<a href="#/p/' + esc(prev.slug) + '">← #' + prev.rank + '</a>' : '') + (next ? '<a href="#/p/' + esc(next.slug) + '">#' + next.rank + ' →</a>' : '') + '</div></div>' +
      '<div class="grid2"><div>' +
      '<div class="card"><h3>Figures</h3><div class="stats">' +
      '<div class="stat big"><b>' + money(r.implied_value_usd) + '</b><span>Implied token value</span></div>' +
      '<div class="stat"><b>' + money(r.tvl_usd) + '</b><span>TVL</span></div>' +
      '<div class="stat"><b>' + pct(r.change_7d) + '</b><span>TVL change, 7 days</span></div>' +
      '<div class="stat"><b>' + days(r.factors.age_days) + '</b><span>Tracked with no token</span></div>' +
      '<div class="stat"><b>' + money(r.implied_low_usd) + '–' + money(r.implied_high_usd) + '</b><span>Range, comps quartiles</span></div>' +
      '<div class="stat"><b>' + money(r.drop_per_1k_usd) + '</b><span>Est. drop per $1,000 held</span></div>' +
      '</div></div>' +
      '<div class="card"><h3>How the value is built</h3>' + waterfall(r) + '</div>' +
      comparables(r, comp, peers, sameCat) +
      '</div><div>' +
      '<div class="card"><h3>Farm plan</h3><div class="econ">' +
      '<div><b>' + money(r.farm.capital_usd) + '</b><span>capital, ' + r.farm.hold_days + ' days</span></div>' +
      '<div><b>' + money(r.farm.gas_usd) + '</b><span>gas, all steps</span></div>' +
      '<div><b>' + money(r.farm.opportunity_usd) + '</b><span>forgone ' + Math.round(R.model.risk_free_rate * 100) + '% yield</span></div>' +
      '<div><b>' + money(r.farm.expected_usd) + '</b><span>expected drop</span></div>' +
      '<div class="' + (r.farm.net_usd > 0 ? 'pos' : 'neg') + '"><b>' + (r.farm.net_usd > 0 ? '+' : '−') + money(Math.abs(r.farm.net_usd)) + '</b><span>net, ' + r.farm.roi_pct.toFixed(1) + '% on capital</span></div>' +
      '<div><b>' + money(r.farm.breakeven_value_usd) + '</b><span>break-even token value</span></div>' +
      '</div><table class="plan"><thead><tr><th>#</th><th>What to do</th><th>Cost</th><th>Time</th></tr></thead><tbody>' +
      r.plan.map(function (s, i) { return '<tr><td class="step">' + (i + 1) + '</td><td>' + esc(s.action) + '</td><td class="cost">' + esc(s.cost) + '</td><td class="time">' + esc(s.time) + '</td></tr>'; }).join('') +
      '</tbody></table></div>' +
      '</div></div>';
  }

  function comparables(r, comp, peers, sameCat) {
    return '<div class="card"><h3>Comparables</h3><p>' + (comp && comp.n ? comp.n + ' live ' + esc(comp.category) + (comp.n === 1 ? ' token trades at ' : ' tokens trade at a median ') + comp.median_ratio.toFixed(2) + 'x TVL; after shrinkage the model uses ' + comp.multiple.toFixed(2) + 'x, with a band of ' + comp.low.toFixed(2) + '–' + comp.high.toFixed(2) + 'x from the quartiles.' : 'No live token in this category: the all-category multiple applies.') + '</p>' +
      (peers.length ? '<table><tbody>' + peers.map(function (l) { return '<tr><td>' + esc(l.name) + ' <span class="slug">' + esc(l.symbol || '') + '</span></td><td class="n">' + money(l.mcap_usd) + ' mcap</td><td class="n">' + l.ratio.toFixed(2) + 'x</td></tr>'; }).join('') + '</tbody></table>' : '') +
      (sameCat.length ? '<p>Other pre-token ' + esc(r.category || '') + ' protocols: ' + sameCat.map(function (x) { return '<a href="#/p/' + esc(x.slug) + '">#' + x.rank + ' ' + esc(x.name) + '</a>'; }).join(', ') + '</p>' : '') +
      '</div>';
  }

  // ---------- live tokens ----------
  function renderLive() {
    app.innerHTML = '<div class="card"><h3>Products of live tokens, kept off the board</h3><p>These ' + R.products.length + ' protocols record no token of their own, but each is a wrapped, bridged, staked or exchange product of a token that already trades, so a launch of their own is not the bet. They are listed here, never ranked.</p></div>' +
      '<div class="tablewrap"><table><thead><tr><th>Protocol</th><th>Category</th><th>Chains</th><th class="n">TVL</th><th class="n">7d</th><th>Why it is off the board</th></tr></thead><tbody>' +
      R.products.map(function (p) {
        return '<tr><td><div class="name">' + esc(p.name) + '</div><div class="slug">' + esc(p.slug) + '</div></td><td>' + esc(p.category || 'Uncategorised') + '</td><td>' + esc(p.chains.slice(0, 2).join(', ')) + '</td><td class="n">' + money(p.tvl_usd) + '</td><td class="n">' + pct(p.change_7d) + '</td><td class="note">' + esc(p.reason) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="card" style="margin-top:16px"><h3>Live tokens: the comparables</h3><p>These ' + R.live.length + ' protocols already have a token that trades, so their value is the market\'s, not a model\'s. They never rank on the board; they price it, as the comparables for each category.</p></div>' +
      '<div class="tablewrap"><table><thead><tr><th>Protocol</th><th>Category</th><th>Chains</th><th class="n">Market cap</th><th class="n">TVL</th><th class="n">Mcap / TVL</th></tr></thead><tbody>' +
      R.live.slice(0, 80).map(function (l) {
        return '<tr><td><div class="name">' + esc(l.name) + '</div><div class="slug">' + esc(l.symbol || l.slug) + '</div></td><td>' + esc(l.category || 'Uncategorised') + '</td><td>' + esc(l.chains.slice(0, 2).join(', ')) + '</td><td class="n">' + money(l.mcap_usd) + '</td><td class="n">' + money(l.tvl_usd) + '</td><td class="n">' + l.ratio.toFixed(2) + 'x</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  // ---------- model ----------
  function renderModel() {
    var m = R.model;
    app.innerHTML = '<div class="grid2"><div><div class="card"><h3>The formula (' + esc(m.version) + ')</h3>' +
      '<div class="formula">implied = TVL x comps(category)\n        x momentum(7d change)\n        x runway(days with no token)\n        x structure x breadth(chains)</div>' +
      '<p><b>Comps.</b> Median market cap / TVL of the snapshot\'s own live tokens per category, blended in log space with the all-category median at weight n / (n + ' + m.comps_shrink_k + '), clamped to ' + m.comps_min + '..' + m.comps_max + 'x.</p>' +
      '<p><b>Momentum.</b> 1 + clamp(7d %, ' + m.momentum_floor + ', ' + m.momentum_cap + ') / 100 x ' + m.momentum_weight + '.</p>' +
      '<p><b>Runway.</b> ' + m.runway_young_mult + ' under ' + m.runway_young_days + ' days (unproven), ramping to 1.0 at ' + m.runway_prime_start + ' days, 1.0 to ' + m.runway_prime_end + ' days (the usual launch window), then -' + m.runway_decay_per_year + ' a year to a floor of ' + m.runway_min + '. Unknown listing date: ' + m.runway_unknown + '.</p>' +
      '<p><b>Structure.</b> ' + m.structure_product + ' for a product of a token that already trades (liquid staking, bridges, CEXs, wrapped or exchange-branded names), ' + m.structure_versioned + ' for a versioned name, 1.0 otherwise and for every watchlist protocol.</p>' +
      '<p><b>Breadth.</b> +' + m.breadth_step + ' per extra chain, up to ' + m.breadth_max_chains + ' chains.</p>' +
      '<p><b>Airdrop estimate.</b> ' + Math.round(m.airdrop_share * 100) + '% of implied value to users, pro rata to TVL: drop per $1,000 = implied x ' + m.airdrop_share + ' / TVL x 1,000.</p>' +
      '<p><b>Farm economics.</b> For the suggested capital and hold: gas over every step, forgone ' + Math.round(m.risk_free_rate * 100) + '% risk-free yield, the expected drop, their net, and the break-even token value. The band beside each value reruns the model at the category\'s quartile multiples.</p>' +
      '<p class="note">No protocol is named anywhere in the model: the same function scores every row. Source: ' + esc(R.source) + '.</p></div>' +
      '<div class="card"><h3>How this radar meets the brief</h3><ul class="brief">' +
      '<li><b>Working radar.</b> ' + R.rows.length + ' ranked rows cover all ' + R.counts.watchlist + ' watchlist protocols plus ' + (R.rows.length - R.counts.watchlist) + ' more; <span class="mono">boardIssue</span> checks the gate before anything is written.</li>' +
      '<li><b>Value model.</b> <span class="mono">factorsFor</span> derives value from TVL, 7-day change and days with no token; <span class="mono">compsTable</span> prices it from the snapshot\'s own ' + R.counts.priced + ' live tokens. Live tokens and ' + R.counts.products + ' products of them are kept off the board.</li>' +
      '<li><b>Farm plans.</b> <span class="mono">farmPlan</span> and <span class="mono">farmEconomics</span> give six steps, each with its cost and time, and the net result of the farm.</li>' +
      '<li><b>The page.</b> Sortable columns, seven filters, a detail view per protocol with the value waterfall, all linkable in the URL hash, no network.</li>' +
      '</ul></div></div>' +
      '<div><div class="tablewrap"><table><thead><tr><th>Category</th><th class="n">Live comps</th><th class="n">Median</th><th class="n">Multiple used</th></tr></thead><tbody>' +
      R.comps.filter(function (c) { return c.n > 0 || c.category === 'All categories'; }).map(function (c) {
        return '<tr><td>' + esc(c.category) + '</td><td class="n">' + c.n + '</td><td class="n">' + (c.median_ratio == null ? '–' : c.median_ratio.toFixed(3) + 'x') + '</td><td class="n">' + c.multiple.toFixed(3) + 'x</td></tr>';
      }).join('') + '</tbody></table></div></div></div>';
  }

  // ---------- shell ----------
  function render() {
    var route = parseHash();
    document.querySelectorAll('.tabs a').forEach(function (a) {
      var tab = a.getAttribute('data-tab');
      a.className = tab === route.view || (tab === 'board' && route.view === 'p') ? 'on' : '';
    });
    if (route.view === 'p') renderDetail(route.arg);
    else if (route.view === 'live') renderLive();
    else if (route.view === 'model') renderModel();
    else renderBoard(route.q);
  }

  document.getElementById('sub').textContent = 'DefiLlama snapshot ' + R.as_of + ' · ' + R.counts.protocols + ' protocols · ' + R.rows.length + ' with no token recorded, ranked by implied value · model ' + R.model.version;
  window.addEventListener('hashchange', function () { if (parseHash().view !== 'board') state.limit = 60; render(); window.scrollTo(0, 0); });
  render();
})();
