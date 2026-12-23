/* CloudClutch shared script: config, animated background, helpers. */
(function () {
  'use strict';

  var CC = window.CC = {
    channelId: 'UCRYiIzEE-CB5zGWK7RyY04Q',
    youtube: 'https://www.youtube.com/@CloudClutch1',
    subscribe: 'https://www.youtube.com/@CloudClutch1?sub_confirmation=1',
    twitch: 'https://twitch.tv/cloudclutchttv',
    discordCode: 'donutsmpkingdom',
    discord: 'https://discord.gg/donutsmpkingdom',
    data: 'https://raw.githubusercontent.com/fallerflyYT/cloudclutch.net/data/'
  };

  /* ---------- links: any element with data-link="youtube" etc. ---------- */
  document.querySelectorAll('[data-link]').forEach(function (a) {
    var url = CC[a.getAttribute('data-link')];
    if (url) { a.href = url; a.target = '_blank'; a.rel = 'noopener'; }
  });
  var yr = document.getElementById('yr');
  if (yr) { yr.textContent = new Date().getFullYear(); }

  /* ---------- number helpers ---------- */
  CC.short = function (n) {
    if (n == null || isNaN(n)) { return '-'; }
    var a = Math.abs(n);
    var units = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
    for (var i = 0; i < units.length; i++) {
      if (a >= units[i][0]) {
        var v = n / units[i][0];
        return (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2)).replace(/\.0+$|(\.\d*[1-9])0+$/, '$1') + units[i][1];
      }
    }
    return (a >= 100 ? Math.round(n) : Math.round(n * 100) / 100).toLocaleString('en-US');
  };
  CC.json = function (path) {
    return fetch(CC.data + path + '?t=' + Math.floor(Date.now() / 60000), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) { throw new Error(r.status); } return r.json(); });
  };

  /* keep the profile picture current (the Action stores YouTube's latest one) */
  if (document.querySelector('[data-avatar]')) {
    CC.json('videos.json').then(function (d) {
      var src = d.channel && d.channel.avatar;
      if (src && /^https:\/\//.test(src)) { document.querySelectorAll('[data-avatar]').forEach(function (img) { img.src = src; }); }
    }).catch(function () {});
  }

  /* ---------- rolling odometer ---------- */
  CC.odometer = function (el) {
    var shown = '';
    return function set(n) {
      var s = Math.round(n).toLocaleString('en-US');
      if (s === shown) { return; }
      if (s.length !== shown.length) {
        el.innerHTML = '';
        s.split('').forEach(function (ch) {
          if (/\d/.test(ch)) {
            var d = document.createElement('span'); d.className = 'd';
            var col = document.createElement('span');
            for (var k = 0; k < 10; k++) { var b = document.createElement('b'); b.textContent = k; col.appendChild(b); }
            d.appendChild(col); el.appendChild(d);
          } else {
            var c = document.createElement('span'); c.className = 'c'; c.textContent = ch; el.appendChild(c);
          }
        });
        el.offsetHeight; // let the browser lay out the new digits before rolling them
      }
      var cols = el.querySelectorAll('.d > span'), j = 0;
      s.replace(/\D/g, '').split('').forEach(function (ch) {
        cols[j++].style.transform = 'translateY(-' + Number(ch) + 'em)';
      });
      shown = s;
    };
  };

  /* ---------- live YouTube stats ----------
     YouTube only shows a rounded number, so live counter sites are tried in
     order; each returns [subs, views, videos]. */
  var SOURCES = [
    ['https://livecounts.xyz/api/youtube-live-subscriber-count/live/' + CC.channelId,
      function (d) { return d.counts && [d.counts[0], d.counts[1], d.counts[2]]; }],
    ['https://backend.mixerno.space/api/youtube/estv3/' + CC.channelId,
      function (d) { var s = d.items && d.items[0] && d.items[0].statistics; return s && [s.subscriberCount, s.viewCount, s.videoCount]; }],
    ['https://api.socialcounts.org/youtube-live-subscriber-count/' + CC.channelId,
      function (d) { var s = d.counters && (d.counters.estimation || d.counters.api); return s && [s.subscriberCount, s.viewCount, s.videoCount]; }]
  ];
  CC.ytStats = function (i) {
    i = i || 0;
    if (i >= SOURCES.length) { return Promise.reject(new Error('no source')); }
    return fetch(SOURCES[i][0], { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var v = SOURCES[i][1](d);
        if (!v || !(Number(v[0]) > 0)) { throw new Error('bad'); }
        return { subs: Number(v[0]), views: Number(v[1]), videos: Number(v[2]) };
      })
      .catch(function () { return CC.ytStats(i + 1); });
  };

  /* ---------- reveal on scroll ---------- */
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: .1 });
    CC.reveal = function (root) { (root || document).querySelectorAll('.reveal:not(.in)').forEach(function (el) { io.observe(el); }); };
  } else {
    CC.reveal = function (root) { (root || document).querySelectorAll('.reveal').forEach(function (el) { el.classList.add('in'); }); };
  }
  CC.reveal();

  /* ---------- animated background: amethyst cave ----------
     A blocky amethyst tunnel drawn in fake 3D on one canvas. It drifts
     forward slowly on its own, and scrolling the page flies you deeper,
     toward a glowing geode at the end. Paused when the tab is hidden. */
  var cv = document.getElementById('bg');
  /* If a real cave video exists (assets/bg/cave.mp4, e.g. a Flashback
     recording), it replaces the drawn cave: scrolling scrubs through it. */
  var VIDEO = '/assets/bg/cave.mp4';
  if (cv && window.fetch) {
    fetch(VIDEO, { method: 'HEAD' }).then(function (r) {
      if (!r.ok || !/video/.test(r.headers.get('content-type') || '')) { return; }
      var v = document.createElement('video');
      v.id = 'bgVideo'; v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
      v.preload = 'auto'; v.poster = '/assets/bg/cave.jpg'; v.src = VIDEO; v.setAttribute('aria-hidden', 'true');
      v.addEventListener('loadeddata', function () {
        cv.parentNode.insertBefore(v, cv); cv.style.display = 'none'; CC.caveOff = true; document.body.classList.add('has-video');
        /* Like fallerfly.com: the camera always drifts on its own (idle), and
           scrolling pushes it further through the cave, forward when you scroll
           down and back when you scroll up. The clip plays back and forth so
           it never jumps at the end. A slow breathing zoom adds life on top. */
        var D = Math.max(.5, v.duration - .05), IDLE = .22, PX_PER_SEC = 260;
        var reduce = still, shown = 0, busy = false, idle = 0, last = 0, lastY = window.scrollY, push = 0;
        var pingpong = function (t) { var m = t % (2 * D); if (m < 0) { m += 2 * D; } return m <= D ? m : 2 * D - m; };
        v.addEventListener('seeked', function () { busy = false; });
        var tick = function (now) {
          var dt = Math.min(.1, (now - (last || now)) / 1000); last = now;
          if (!document.hidden) {
            if (!reduce) { idle += dt * IDLE; }
            var y = window.scrollY; push += (y - lastY) / PX_PER_SEC; lastY = y;
            var want = idle + push;
            shown += (want - shown) * Math.min(1, dt * 6);
            var tt = pingpong(shown);
            if (!busy && Math.abs(v.currentTime - tt) > .015) { busy = true; v.currentTime = tt; }
            var z = reduce ? 1.04 : 1.06 + Math.sin(now / 4200) * .025;
            var vel = Math.max(-1, Math.min(1, (want - shown) * 2));
            v.style.transform = 'scale(' + (z + Math.abs(vel) * .04).toFixed(4) + ') translate3d(' + (Math.sin(now / 6100) * .8).toFixed(3) + '%,' + (Math.cos(now / 5300) * .6 - vel * 1.2).toFixed(3) + '%,0)';
          }
          requestAnimationFrame(tick);
        };
        v.pause(); v.currentTime = 0; requestAnimationFrame(tick);
      }, { once: true });
      v.load();
    }).catch(function () {});
  }
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (cv && cv.getContext) {
    var shade = document.createElement('div'); shade.id = 'bgShade'; cv.parentNode.insertBefore(shade, cv.nextSibling);
    var ctx = cv.getContext('2d'), W = 0, H = 0, F = 0;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var R = 4, N = 8, DEPTH = 34, TRAVEL = 70;           // tunnel half-size, cells per side, view distance, blocks flown over a full scroll
    var FOG = [14, 7, 26];
    var PAL = [[104, 52, 158], [134, 76, 190], [88, 40, 140], [160, 104, 214], [70, 34, 110], [46, 36, 58], [58, 44, 72]];
    var hash = function (a, b, c) {
      var x = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c || 0, 2147483647);
      x = Math.imul(x ^ (x >>> 13), 1274126177); x ^= x >>> 16;
      return (x >>> 0) / 4294967296;
    };
    var parts = [];
    var fit = function () {
      W = window.innerWidth; H = window.innerHeight; F = Math.max(W, H) * 0.62;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var want = Math.round(Math.min(70, W * H / 20000));
      while (parts.length < want) { parts.push({ x: Math.random(), y: Math.random(), s: 1 + Math.random() * 2.5, v: .1 + Math.random() * .4, w: Math.random() * 6.3, a: .3 + Math.random() * .6 }); }
      parts.length = want;
    };
    var rgb = function (c, k, f) {       // colour c lit by k, then fogged by f
      return 'rgb(' + Math.round((c[0] * k) * (1 - f) + FOG[0] * f) + ',' + Math.round((c[1] * k) * (1 - f) + FOG[1] * f) + ',' + Math.round((c[2] * k) * (1 - f) + FOG[2] * f) + ')';
    };
    var camZ = 0, camX = 0, camY = 0, drift = 0, prog = 0;
    var P = function (x, y, z) { var d = z - camZ; return [W / 2 + (x - camX) * F / d, H / 2 + (y - camY) * F / d]; };
    var quad = function (a, b, c, d) { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.fill(); };
    // a point on the tunnel wall: side 0 ceiling, 1 right, 2 floor, 3 left; u runs 0..N along the side; inset pushes into the tunnel
    var wall = function (side, u, inset) {
      var t = -R + u * (2 * R / N), e = R - inset;
      if (side === 0) { return [t, -e]; } if (side === 1) { return [e, t]; } if (side === 2) { return [-t, e]; } return [-e, -t];
    };
    var draw = function () {
      ctx.fillStyle = 'rgb(' + FOG.join(',') + ')'; ctx.fillRect(0, 0, W, H);
      // light at the end of the cave, brighter the further you scroll
      var gr = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * (.18 + .35 * prog));
      gr.addColorStop(0, 'rgba(236,200,255,' + (.35 + .55 * prog) + ')'); gr.addColorStop(.35, 'rgba(168,85,247,' + (.25 + .3 * prog) + ')'); gr.addColorStop(1, 'rgba(168,85,247,0)');
      ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
      var k0 = Math.floor(camZ), crystals = [];
      for (var k = k0 + DEPTH; k >= k0; k--) {
        var z0 = Math.max(k, camZ + .25), z1 = k + 1;
        if (z1 <= z0) { continue; }
        var f = Math.min(1, Math.max(0, (k - camZ) / DEPTH)); f = f * f * (3 - 2 * f);
        for (var side = 0; side < 4; side++) {
          var lit = side === 0 ? .7 : side === 2 ? .55 : .85;
          for (var u = 0; u < N; u++) {
            var cell = side * N + u, r = hash(k, cell, 1);
            var inset = r < .55 ? 0 : r < .85 ? .5 : 1;
            var a = wall(side, u, inset), b = wall(side, u + 1, inset);
            ctx.fillStyle = rgb(PAL[Math.floor(hash(k, cell, 2) * PAL.length)], lit, f);
            quad(P(a[0], a[1], z0), P(b[0], b[1], z0), P(b[0], b[1], z1), P(a[0], a[1], z1));
            if (hash(k, cell, 3) < .07) { crystals.push([side, u, inset, k, f]); }
          }
        }
        // crystals in this slice, drawn over its walls
        for (var i = 0; i < crystals.length; i++) {
          var cr = crystals[i]; if (cr[3] !== k) { continue; }
          var m = wall(cr[0], cr[1] + .5, cr[2]), tip = wall(cr[0], cr[1] + .5 + (hash(k, cr[1], 4) - .5), cr[2] + .7 + hash(k, cr[1], 5) * .8);
          var zm = k + .5; if (zm - camZ < 1.5) { continue; }
          var l = wall(cr[0], cr[1] + .1, cr[2]), rr = wall(cr[0], cr[1] + .9, cr[2]);
          var pl = P(l[0], l[1], zm), pr = P(rr[0], rr[1], zm), pt = P(tip[0], tip[1], zm), pm = P(m[0], m[1], zm);
          ctx.fillStyle = rgb([222, 170, 255], 1, cr[4] * .8);
          ctx.beginPath(); ctx.moveTo(pl[0], pl[1]); ctx.lineTo(pt[0], pt[1]); ctx.lineTo(pm[0], pm[1]); ctx.closePath(); ctx.fill();
          ctx.fillStyle = rgb([170, 110, 235], 1, cr[4] * .8);
          ctx.beginPath(); ctx.moveTo(pm[0], pm[1]); ctx.lineTo(pt[0], pt[1]); ctx.lineTo(pr[0], pr[1]); ctx.closePath(); ctx.fill();
        }
      }
      // floating amethyst dust
      parts.forEach(function (p) {
        var x = p.x * W + Math.sin(p.w) * 14, y = p.y * H;
        ctx.globalAlpha = p.a * (.6 + .4 * Math.sin(p.w * 2));
        ctx.fillStyle = '#e9d5ff'; ctx.fillRect(Math.round(x), Math.round(y), p.s, p.s);
      });
      ctx.globalAlpha = 1;
    };
    var target = function () {
      var max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      return Math.min(1, Math.max(0, window.scrollY / max));
    };
    var t0 = 0, running = false;
    var frame = function (t) {
      var dt = Math.min(50, t - (t0 || t)); t0 = t;
      drift += dt * .00035;                               // slow idle flight
      prog += (target() - prog) * Math.min(1, dt * .004);  // ease toward scroll position
      camZ = drift + prog * TRAVEL;
      camX = Math.sin(t * .00023) * .6; camY = Math.sin(t * .00017) * .4;
      parts.forEach(function (p) { p.y -= p.v * dt / 16 / H; p.w += .02 * dt / 16; if (p.y < -.02) { p.y = 1.02; p.x = Math.random(); } });
      draw();
      if (CC.caveOff) { running = false; return; }
      if (!still && !document.hidden) { requestAnimationFrame(frame); } else { running = false; }
    };
    var start = function () { if (!running) { running = true; t0 = 0; requestAnimationFrame(frame); } };
    fit();
    window.addEventListener('resize', function () { fit(); if (still) { draw(); } });
    if (still) {
      prog = target(); camZ = prog * TRAVEL; draw();
      window.addEventListener('scroll', function () { prog = target(); camZ = prog * TRAVEL; draw(); }, { passive: true });
    } else {
      document.addEventListener('visibilitychange', function () { if (!document.hidden) { start(); } });
      start();
    }
  }
})();
