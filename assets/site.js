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

  /* ---------- animated background ----------
     Purple pixel "embers" drifting up, like particles in Minecraft, with a
     few slow blocky clouds. Drawn on one canvas, paused when the tab is hidden. */
  var cv = document.getElementById('bg');
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (cv && cv.getContext) {
    var ctx = cv.getContext('2d'), W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
    var parts = [], clouds = [];
    var COLORS = ['#a855f7', '#c084fc', '#d8b4fe', '#7c3aed', '#f0abfc', '#8b5cf6'];
    var fit = function () {
      W = window.innerWidth; H = window.innerHeight;
      cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var want = Math.round(Math.min(110, W * H / 14000));
      while (parts.length < want) { parts.push(spawn(true)); }
      parts.length = want;
      if (!clouds.length) { for (var i = 0; i < 5; i++) { clouds.push(cloud(true)); } }
    };
    var spawn = function (anywhere) {
      return {
        x: Math.random() * W, y: anywhere ? Math.random() * H : H + 10,
        s: 2 + Math.floor(Math.random() * 4), v: .15 + Math.random() * .55,
        w: Math.random() * Math.PI * 2, c: COLORS[Math.floor(Math.random() * COLORS.length)],
        a: .25 + Math.random() * .6
      };
    };
    var cloud = function (anywhere) {
      var cells = [], w = 6 + Math.floor(Math.random() * 6);
      for (var r = 0; r < 3; r++) {
        for (var c = 0; c < w; c++) {
          if ((r === 0 && (c < 2 || c > w - 3)) || Math.random() < .12) { continue; }
          cells.push([c, r]);
        }
      }
      return { x: anywhere ? Math.random() * W : -300, y: Math.random() * H * .8, px: 14 + Math.random() * 12, v: .08 + Math.random() * .15, cells: cells };
    };
    var t0 = 0;
    var frame = function (t) {
      var dt = Math.min(50, t - (t0 || t)); t0 = t;
      ctx.clearRect(0, 0, W, H);
      clouds.forEach(function (cl, i) {
        cl.x += cl.v * dt / 16;
        if (cl.x > W + 50) { clouds[i] = cloud(false); }
        ctx.fillStyle = 'rgba(200,170,255,.035)';
        cl.cells.forEach(function (p) { ctx.fillRect(cl.x + p[0] * cl.px, cl.y + p[1] * cl.px, cl.px, cl.px); });
      });
      parts.forEach(function (p, i) {
        p.y -= p.v * dt / 16; p.w += .02 * dt / 16;
        var x = p.x + Math.sin(p.w) * 12;
        if (p.y < -10) { parts[i] = spawn(false); return; }
        ctx.globalAlpha = p.a * (0.6 + 0.4 * Math.sin(p.w * 2));
        ctx.fillStyle = p.c;
        ctx.shadowColor = p.c; ctx.shadowBlur = 8;
        ctx.fillRect(Math.round(x), Math.round(p.y), p.s, p.s);
      });
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
      if (!still && !document.hidden) { requestAnimationFrame(frame); } else { running = false; }
    };
    var running = false;
    var start = function () { if (!running) { running = true; t0 = 0; requestAnimationFrame(frame); } };
    fit();
    window.addEventListener('resize', fit);
    document.addEventListener('visibilitychange', function () { if (!document.hidden && !still) { start(); } });
    start();
  }
})();
