/* Survive 12 Seconds — What If Lab
 * 60fps canvas survival arcade. One infected ball hunts you; every ball it touches joins the hunt.
 * Controls: drag anywhere (touch/mouse), or arrow keys / WASD on desktop.
 */
(function () {
  'use strict';

  var TARGET = 12;          // seconds to survive
  var MAX_BALLS = 84;
  var SHARE_URL = 'https://bykosh.com/lab/survive-12s/';
  var TAU = Math.PI * 2;
  var DRAW_K = 2 / 0.30;    // sprite solid-radius ratio → draw size = r * DRAW_K

  /* ---------------- DOM ---------------- */
  var stage = document.getElementById('stage');
  var cvs = document.getElementById('arena');
  var ctx = cvs.getContext('2d', { alpha: false });
  var elTimer = document.getElementById('timer');
  var elLabel = document.getElementById('timerLabel');
  var elBar = document.getElementById('bar');
  var elInf = document.getElementById('infCount');
  var elTot = document.getElementById('infTotal');
  var elBest = document.getElementById('bestVal');
  var elHint = document.getElementById('hint');
  var overlay = document.getElementById('overlay');
  var elKicker = document.getElementById('ovKicker');
  var elTitle = document.getElementById('ovTitle');
  var elSub = document.getElementById('ovSub');
  var elBadge = document.getElementById('ovBadge');
  var elBadgeName = document.getElementById('ovBadgeName');
  var elTime = document.getElementById('ovTime');
  var elPct = document.getElementById('ovPct');
  var elBestS = document.getElementById('ovBest');
  var btnPrimary = document.getElementById('btnPrimary');
  var btnAgain = document.getElementById('btnAgain');
  var btnShare = document.getElementById('btnShare');
  var btnCard = document.getElementById('btnCard');
  var toast = document.getElementById('toast');

  /* ---------------- sizing ---------------- */
  var W = 360, H = 640, DPR = 1, UNIT = 360;
  var bg = document.createElement('canvas');

  function buildBackdrop() {
    bg.width = Math.max(1, Math.round(W * DPR));
    bg.height = Math.max(1, Math.round(H * DPR));
    var g = bg.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);

    var rad = g.createRadialGradient(W * 0.5, H * 0.34, 0, W * 0.5, H * 0.46, Math.max(W, H) * 0.9);
    rad.addColorStop(0, '#0e1d34');
    rad.addColorStop(0.5, '#070d19');
    rad.addColorStop(1, '#03050b');
    g.fillStyle = rad;
    g.fillRect(0, 0, W, H);

    var step = Math.max(26, Math.round(UNIT * 0.086));
    g.strokeStyle = 'rgba(95, 145, 215, 0.055)';
    g.lineWidth = 1;
    g.beginPath();
    for (var x = step; x < W; x += step) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); }
    for (var y = step; y < H; y += step) { g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); }
    g.stroke();

    // soft inner frame
    g.strokeStyle = 'rgba(80, 140, 210, 0.14)';
    g.lineWidth = 1;
    g.strokeRect(7.5, 7.5, W - 15, H - 15);

    // vignette
    var vg = g.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.32, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
  }

  function resize() {
    var r = stage.getBoundingClientRect();
    W = Math.max(240, Math.round(r.width || window.innerWidth));
    H = Math.max(320, Math.round(r.height || window.innerHeight));
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    cvs.width = Math.round(W * DPR);
    cvs.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    UNIT = Math.min(W, H);
    buildBackdrop();
    player.r = Math.max(7, UNIT * 0.029);
    if (G.phase !== 'boot') {
      player.x = clamp(player.x, player.r, W - player.r);
      player.y = clamp(player.y, player.r, H - player.r);
      for (var i = 0; i < balls.length; i++) {
        var b = balls[i];
        b.x = clamp(b.x, b.r, W - b.r);
        b.y = clamp(b.y, b.r, H - b.r);
      }
    }
  }

  /* ---------------- orb sprites ---------------- */
  function makeOrb(core, rim, glow) {
    var size = 160;
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    var g = c.getContext('2d');
    var R = size / 2;
    var grd = g.createRadialGradient(R, R, 0, R, R, R);
    grd.addColorStop(0, 'rgba(' + core + ',1)');
    grd.addColorStop(0.26, 'rgba(' + core + ',1)');
    grd.addColorStop(0.30, 'rgba(' + rim + ',0.96)');
    grd.addColorStop(0.46, 'rgba(' + glow + ',0.32)');
    grd.addColorStop(0.72, 'rgba(' + glow + ',0.09)');
    grd.addColorStop(1, 'rgba(' + glow + ',0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(R, R, R, 0, TAU);
    g.fill();
    return c;
  }
  var SPR = {
    player: makeOrb('255,255,255', '150,247,255', '56,225,255'),
    red: makeOrb('255,238,242', '255,80,112', '255,45,85'),
    slate: makeOrb('240,246,255', '152,181,216', '108,150,205')
  };

  /* ---------------- state ---------------- */
  var player = { x: 0, y: 0, r: 10, vx: 0, vy: 0, invuln: 0, trail: [] };
  var balls = [];
  var particles = [];
  var G = {
    phase: 'boot',     // boot | ready | play | win | dead
    elapsed: 0,
    sp: 0,
    shake: 0,
    endless: false,
    lastTs: 0,
    hunter: null
  };
  var keys = { up: false, down: false, left: false, right: false };
  var keyboardMode = false;
  var pointer = { has: false, down: false, x: 0, y: 0, type: 'mouse' };
  var best = 0;
  try { best = parseFloat(localStorage.getItem('s12s.best') || '0') || 0; } catch (e) { best = 0; }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function round2(n) { return Math.round(n * 100) / 100; }

  function infectedCount() {
    var n = 0;
    for (var i = 0; i < balls.length; i++) if (balls[i].infected) n++;
    return n;
  }

  function paintBest() {
    elBest.textContent = best > 0 ? best.toFixed(2) + 's' : '—';
  }

  /* ---------------- analytics ---------------- */
  function track(name, params) {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
    } catch (e) { /* analytics must never break play */ }
  }

  /* ---------------- entities ---------------- */
  function newBall(x, y, infected, speed, r) {
    var a = Math.random() * TAU;
    return {
      x: x, y: y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      r: r,
      speed: speed,
      infected: !!infected,
      hunter: false,
      spin: (Math.random() - 0.5) * 5,
      rot: Math.random() * TAU
    };
  }

  function freeSpot(minDist) {
    var x = 0, y = 0, tries = 0;
    do {
      x = 16 + Math.random() * Math.max(1, W - 32);
      y = 118 + Math.random() * Math.max(1, H - 150);
      tries++;
    } while (tries < 50 && Math.hypot(x - player.x, y - player.y) < minDist);
    return { x: x, y: y };
  }

  function spawnHunter() {
    var cx = player.x < W / 2 ? W - UNIT * 0.16 : UNIT * 0.16;
    var cy = player.y > H / 2 ? 112 + UNIT * 0.06 : H - UNIT * 0.14;
    var b = newBall(cx, cy, true, UNIT * 0.21, Math.max(8, UNIT * 0.027));
    b.hunter = true;
    b.vx = 0;
    b.vy = 0;
    balls.unshift(b);
    G.hunter = b;
  }

  function wave() {
    if (balls.length >= MAX_BALLS) return;
    var add = 3 + Math.min(2, Math.floor(G.elapsed / 5));
    for (var i = 0; i < add && balls.length < MAX_BALLS; i++) {
      var p = freeSpot(UNIT * 0.26);
      var r = Math.max(4.4, UNIT * (0.0145 + Math.random() * 0.005));
      var b = newBall(p.x, p.y, false, UNIT * (0.11 + Math.random() * 0.08), r);
      balls.push(b);
      particles.push({
        x: p.x, y: p.y, vx: 0, vy: 0,
        life: 0.55, max: 0.55, r: r * 1.6, c: '120,200,255', ring: true
      });
    }
    // from the second wave on, one carrier spawns already infected and starts spreading
    if (G.elapsed >= 3.4 && balls.length < MAX_BALLS) {
      var sp = freeSpot(UNIT * 0.3);
      var seeder = newBall(sp.x, sp.y, true, UNIT * (0.15 + Math.random() * 0.04), Math.max(6.5, UNIT * 0.019));
      seeder.seeder = true;
      seeder.noHome = 1.2;
      balls.push(seeder);
      burst(sp.x, sp.y, 7, '255,45,85', 0.5);
    }
  }

  function burst(x, y, count, color, scale) {
    scale = scale || 1;
    for (var i = 0; i < count; i++) {
      var a = Math.random() * TAU;
      var sp = UNIT * (0.08 + Math.random() * 0.5) * scale;
      var life = 0.32 + Math.random() * 0.5;
      particles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: life, max: life,
        r: 1 + Math.random() * 2.4,
        c: color
      });
    }
    if (particles.length > 340) particles.splice(0, particles.length - 340);
  }

  /* ---------------- run lifecycle ---------------- */
  function startReady() {
    G.phase = 'ready';
    G.elapsed = 0;
    G.endless = false;
    G.shake = 0;
    G.hunter = null;
    balls = [];
    particles = [];
    player.x = W / 2;
    player.y = H * 0.58;
    player.r = Math.max(7, UNIT * 0.029);
    player.vx = 0;
    player.vy = 0;
    player.invuln = 0;
    player.trail.length = 0;
    pointer.has = false;
    keyboardMode = false;
    for (var i = 0; i < 14; i++) {
      var p = freeSpot(UNIT * 0.3);
      balls.push(newBall(p.x, p.y, false, UNIT * (0.045 + Math.random() * 0.05), Math.max(4.4, UNIT * 0.015)));
    }
    elHint.style.display = '';
    elHint.classList.remove('fade');
    elLabel.textContent = 'SECONDS LEFT';
    elTimer.textContent = TARGET.toFixed(2);
    elTimer.classList.remove('low');
    elBar.style.width = '100%';
    elInf.textContent = '0';
    elTot.textContent = '/ 0';
    overlay.classList.remove('show');
    overlay.setAttribute('aria-hidden', 'true');
    paintBest();
  }

  function startRun(endless) {
    G.phase = 'play';
    G.endless = !!endless;
    G.elapsed = G.endless ? TARGET : 0;
    G.sp = 0;
    G.shake = 0;
    G.hunter = null;
    particles = [];
    balls = [];
    player.x = W / 2;
    player.y = H * 0.6;
    player.r = Math.max(7, UNIT * 0.029);
    player.vx = 0;
    player.vy = 0;
    player.invuln = 1.4;
    player.trail.length = 0;
    pointer.has = false;
    keyboardMode = false;

    var n = endless ? 32 : 20;
    for (var i = 0; i < n; i++) {
      var p = freeSpot(UNIT * 0.34);
      balls.push(newBall(p.x, p.y, false, UNIT * (0.10 + Math.random() * 0.07), Math.max(4.4, UNIT * 0.0155)));
    }
    spawnHunter();

    elLabel.textContent = G.endless ? 'SECONDS SURVIVED' : 'SECONDS LEFT';
    overlay.classList.remove('show');
    overlay.setAttribute('aria-hidden', 'true');
    elHint.classList.add('fade');
    paintBest();
    paintHud();
    track('game_start', { endless: !!endless });
  }

  function die() {
    if (G.phase !== 'play') return;
    G.phase = 'dead';
    G.shake = 1;
    burst(player.x, player.y, 42, '56,225,255', 1);
    burst(player.x, player.y, 26, '255,45,85', 1);
    player.trail.length = 0;
    var t = G.elapsed;
    if (t > best) {
      best = t;
      try { localStorage.setItem('s12s.best', best.toFixed(2)); } catch (e) { /* private mode */ }
    }
    paintBest();
    elHint.style.display = 'none';
    track('game_over', {
      survived: round2(t),
      rank: rankFor(t).label,
      infected: infectedCount(),
      endless: G.endless
    });
    setTimeout(function () { showResult(false); }, 440);
  }

  function win() {
    if (G.phase !== 'play') return;
    G.elapsed = TARGET;
    G.phase = 'win';
    burst(player.x, player.y, 46, '125,249,255', 1.1);
    if (best < TARGET) {
      best = TARGET;
      try { localStorage.setItem('s12s.best', '12.00'); } catch (e) { /* private mode */ }
    }
    paintBest();
    paintHud();
    elHint.style.display = 'none';
    track('game_win_12s', { survived: TARGET, rank: 'S', infected: infectedCount() });
    setTimeout(function () { showResult(true); }, 400);
  }

  /* ---------------- ranks ---------------- */
  function rankFor(t) {
    if (t >= 30) return { label: 'S+', name: 'IMMORTAL' };
    if (t >= 20) return { label: 'S', name: 'SWARM MASTER' };
    if (t >= 12) return { label: 'A', name: 'SURVIVOR' };
    if (t >= 10.5) return { label: 'A', name: 'SO CLOSE' };
    if (t >= 9) return { label: 'B', name: 'CLOSE CALL' };
    if (t >= 6) return { label: 'C', name: 'RUNNER' };
    if (t >= 3) return { label: 'D', name: 'ROOKIE' };
    return { label: 'F', name: 'INFECTED' };
  }

  function showResult(won) {
    var t = G.elapsed;
    var pct = Math.max(0, Math.min(999, (t / TARGET) * 100));
    var rk = rankFor(t);
    if (won) rk = { label: 'S', name: 'SURVIVOR' };

    if (won) {
      elKicker.textContent = 'EXPERIMENT 001 · CLEARED';
      elTitle.textContent = 'SURVIVED 12.00s!';
      elSub.textContent = 'You outlasted the swarm with ' + infectedCount() + ' of ' + balls.length +
        ' balls infected. Now see how long you can last.';
      btnPrimary.textContent = 'KEEP GOING — ENDLESS';
      btnPrimary.dataset.mode = 'endless';
      btnAgain.hidden = false;
    } else {
      elKicker.textContent = G.endless ? 'EXPERIMENT 001 · ENDLESS RUN' : 'EXPERIMENT 001 · RESULT';
      elTitle.textContent = 'INFECTED at ' + t.toFixed(2) + 's';
      elSub.textContent = G.endless
        ? 'That is ' + pct.toFixed(0) + '% of the 12-second target — ' + infectedCount() + ' balls were hunting you.'
        : 'You survived ' + pct.toFixed(0) + '% of the run. The swarm is still spreading.';
      btnPrimary.textContent = 'PLAY AGAIN';
      btnPrimary.dataset.mode = 'again';
      btnAgain.hidden = true;
    }

    elBadge.textContent = rk.label;
    elBadge.setAttribute('data-rank', rk.label.replace('+', 'P'));
    elBadgeName.textContent = rk.name;
    elTime.textContent = t.toFixed(2) + 's';
    elPct.textContent = pct.toFixed(0) + '%';
    elBestS.textContent = best > 0 ? best.toFixed(2) + 's' : '—';

    overlay.classList.add('show');
    overlay.setAttribute('aria-hidden', 'false');
    paintBest();
  }

  /* ---------------- simulation ---------------- */
  function updatePlayer(dt) {
    var maxSpeed = UNIT * 1.15;
    var kx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    var ky = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);

    if (kx || ky) {
      keyboardMode = true;
      var m = Math.hypot(kx, ky) || 1;
      kx /= m;
      ky /= m;
      var k = 1 - Math.exp(-dt * 16);
      player.vx += (kx * maxSpeed - player.vx) * k;
      player.vy += (ky * maxSpeed - player.vy) * k;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
    } else if (keyboardMode) {
      var k2 = 1 - Math.exp(-dt * 14);
      player.vx += (0 - player.vx) * k2;
      player.vy += (0 - player.vy) * k2;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      if (Math.hypot(player.vx, player.vy) < 6) { player.vx = 0; player.vy = 0; }
    } else if (pointer.has) {
      var lift = pointer.type === 'touch' ? UNIT * 0.055 : 0;
      var tx = clamp(pointer.x, player.r, W - player.r);
      var ty = clamp(pointer.y - lift, player.r, H - player.r);
      var f = 1 - Math.exp(-dt * 26);
      var px = player.x, py = player.y;
      player.x += (tx - player.x) * f;
      player.y += (ty - player.y) * f;
      var idt = 1 / Math.max(dt, 1e-4);
      player.vx = (player.x - px) * idt;
      player.vy = (player.y - py) * idt;
    } else {
      player.vx *= 0.88;
      player.vy *= 0.88;
    }

    player.x = clamp(player.x, player.r, W - player.r);
    player.y = clamp(player.y, player.r, H - player.r);

    player.trail.push({ x: player.x, y: player.y });
    if (player.trail.length > 18) player.trail.shift();

    if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);
  }

  function updateBalls(dt) {
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];

      if (b.hunter) {
        var prog = Math.min(1, G.elapsed / (G.endless ? 26 : TARGET));
        var sp = UNIT * (0.16 + 0.07 * prog);
        b.speed = sp;
        var ang = Math.atan2(player.y - b.y, player.x - b.x);
        var k = 1 - Math.exp(-dt * 1.8);
        b.vx += (Math.cos(ang) * sp - b.vx) * k;
        b.vy += (Math.sin(ang) * sp - b.vy) * k;
      } else if (b.infected) {
        if (b.noHome > 0) b.noHome -= dt;
        var a2 = Math.atan2(player.y - b.y, player.x - b.x);
        var k2 = 1 - Math.exp(-dt * (b.noHome > 0 ? 0 : 0.4));
        b.vx += (Math.cos(a2) * b.speed - b.vx) * k2;
        b.vy += (Math.sin(a2) * b.speed - b.vy) * k2;
      }

      var m = Math.hypot(b.vx, b.vy);
      if (m < 1e-4) { b.vx = b.speed; b.vy = 0; m = b.speed; }
      var s = b.speed / m;
      b.vx *= s;
      b.vy *= s;

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.spin * dt;

      if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); }
      else if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx); }
      if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy); }
      else if (b.y > H - b.r) { b.y = H - b.r; b.vy = -Math.abs(b.vy); }
    }
  }

  function infect(b, from) {
    b.infected = true;
    b.speed = Math.min(b.speed * 1.35, UNIT * 0.22);
    b.noHome = 1.1;
    var ang = Math.atan2(b.y - from.y, b.x - from.x) + (Math.random() - 0.5) * 0.7;
    b.vx = Math.cos(ang) * b.speed;
    b.vy = Math.sin(ang) * b.speed;
    burst(b.x, b.y, 6, '255,45,85', b.r * 0.5);
  }

  function updateInfections(dt) {
    var n = balls.length;
    var pullR = UNIT * 0.34;
    var pullR2 = pullR * pullR;
    for (var i = 0; i < n; i++) {
      var a = balls[i];
      if (!a.infected) continue;
      for (var j = 0; j < n; j++) {
        if (j === i) continue;
        var b = balls[j];
        if (b.infected) continue;
        var dx = b.x - a.x, dy = b.y - a.y;
        var d2 = dx * dx + dy * dy;
        var rr = a.r + b.r + 3;
        if (d2 <= rr * rr) { infect(b, a); continue; }
        if (d2 < pullR2) {
          var d = Math.sqrt(d2) || 1;
          var pull = UNIT * 0.9 * (1 - d / pullR) * dt;
          b.vx -= (dx / d) * pull;
          b.vy -= (dy / d) * pull;
        }
      }
    }
  }

  function checkHit() {
    if (player.invuln > 0) return false;
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      if (!b.infected) continue;
      var dx = b.x - player.x, dy = b.y - player.y;
      var rr = b.r + player.r * 0.82;
      if (dx * dx + dy * dy <= rr * rr) return true;
    }
    return false;
  }

  function paintHud() {
    var remain = G.endless ? G.elapsed : Math.max(0, TARGET - G.elapsed);
    var s = remain.toFixed(2);
    if (elTimer.textContent !== s) elTimer.textContent = s;
    var p = G.endless ? 1 : clamp(remain / TARGET, 0, 1);
    elBar.style.width = (p * 100).toFixed(1) + '%';
    if (!G.endless) elTimer.classList.toggle('low', remain <= 3.5);
    else elTimer.classList.remove('low');
    var ic = infectedCount();
    var ics = String(ic);
    if (elInf.textContent !== ics) elInf.textContent = ics;
    var tots = '/ ' + balls.length;
    if (elTot.textContent !== tots) elTot.textContent = tots;
  }

  function simulate(dt) {
    G.elapsed += dt;
    updatePlayer(dt);
    updateBalls(dt);
    updateInfections(dt);

    G.sp += dt;
    var gap = G.endless ? 1.7 : 2.2;
    if (G.sp >= gap) { G.sp -= gap; wave(); }

    if (!G.endless && G.elapsed >= TARGET) { win(); return; }
    if (checkHit()) { die(); return; }
    paintHud();
  }

  function idle(dt) {
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); }
      else if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx); }
      if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy); }
      else if (b.y > H - b.r) { b.y = H - b.r; b.vy = -Math.abs(b.vy); }
    }
  }

  function updateParticles(dt) {
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= (1 - dt * 2.4);
      p.vy *= (1 - dt * 2.4);
    }
  }

  /* ---------------- rendering ---------------- */
  function drawOrb(sprite, x, y, r, additive) {
    var d = r * DRAW_K;
    if (additive) ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(sprite, x - d / 2, y - d / 2, d, d);
    if (additive) ctx.globalCompositeOperation = 'source-over';
  }

  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.save();

    if (G.shake > 0.002) {
      G.shake *= 0.9;
      var amp = G.shake * 22;
      ctx.translate((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp);
    }

    ctx.drawImage(bg, 0, 0, W, H);

    // danger pulse from the hunter
    if (G.phase === 'play' && G.hunter) {
      var hd = Math.hypot(G.hunter.x - player.x, G.hunter.y - player.y);
      var near = clamp(1 - hd / (UNIT * 0.42), 0, 1);
      if (near > 0.01) {
        var dg = ctx.createRadialGradient(G.hunter.x, G.hunter.y, 0, G.hunter.x, G.hunter.y, UNIT * 0.55);
        dg.addColorStop(0, 'rgba(255,45,85,' + (0.18 * near).toFixed(3) + ')');
        dg.addColorStop(0.55, 'rgba(255,45,85,' + (0.07 * near).toFixed(3) + ')');
        dg.addColorStop(1, 'rgba(255,45,85,0)');
        ctx.fillStyle = dg;
        ctx.fillRect(0, 0, W, H);
      }
    }

    // balls
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      drawOrb(b.infected ? SPR.red : SPR.slate, b.x, b.y, b.r, b.infected);
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.strokeStyle = b.infected ? 'rgba(255,178,190,0.55)' : 'rgba(196,222,255,0.26)';
      ctx.lineWidth = Math.max(1, b.r * 0.11);
      ctx.stroke();
    }

    // player
    var blink = player.invuln > 0 && Math.floor(performance.now() / 90) % 2 === 0;
    if (!blink) {
      if (player.trail.length > 1) {
        ctx.beginPath();
        ctx.moveTo(player.trail[0].x, player.trail[0].y);
        for (var t = 1; t < player.trail.length; t++) {
          ctx.lineTo(player.trail[t].x, player.trail[t].y);
        }
        ctx.strokeStyle = 'rgba(90,235,255,0.16)';
        ctx.lineWidth = player.r * 1.15;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.strokeStyle = 'rgba(190,250,255,0.30)';
        ctx.lineWidth = player.r * 0.4;
        ctx.stroke();
      }
      drawOrb(SPR.player, player.x, player.y, player.r, true);
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.r * 0.44, 0, TAU);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.r, 0, TAU);
      ctx.strokeStyle = 'rgba(186,250,255,0.9)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // ready-state invitation ring
    if (G.phase === 'ready') {
      var tsec = performance.now() / 1000;
      var rr = player.r * (2.1 + 0.5 * (0.5 + 0.5 * Math.sin(tsec * 2.2)));
      ctx.beginPath();
      ctx.arc(player.x, player.y, rr, 0, TAU);
      ctx.strokeStyle = 'rgba(56,225,255,0.28)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // particles
    ctx.globalCompositeOperation = 'lighter';
    for (var k = 0; k < particles.length; k++) {
      var p = particles[k];
      var a = Math.max(0, p.life / p.max);
      if (p.ring) {
        var pr = p.r * (1 + (1 - a) * 3.2);
        ctx.beginPath();
        ctx.arc(p.x, p.y, pr, 0, TAU);
        ctx.strokeStyle = 'rgba(' + p.c + ',' + (a * 0.35).toFixed(3) + ')';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(' + p.c + ',' + (a * 0.85).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.35 + a * 0.9), 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';

    ctx.restore();
  }

  function frame(ts) {
    var dt = (ts - G.lastTs) / 1000;
    G.lastTs = ts;
    if (!isFinite(dt) || dt <= 0) dt = 1 / 60;
    dt = Math.min(dt, 1 / 30);

    if (G.phase === 'play') simulate(dt);
    else if (G.phase === 'ready') idle(dt);

    updateParticles(dt);
    draw();
    requestAnimationFrame(frame);
  }

  /* ---------------- input ---------------- */
  function pointFromEvent(e) {
    var r = cvs.getBoundingClientRect();
    pointer.x = e.clientX - r.left;
    pointer.y = e.clientY - r.top;
    pointer.type = e.pointerType || 'mouse';
    pointer.has = true;
  }

  cvs.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    pointFromEvent(e);
    pointer.down = true;
    keyboardMode = false;
    if (G.phase === 'ready') startRun(false);
    try { cvs.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
  }, { passive: false });

  cvs.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'mouse' || pointer.down) {
      pointFromEvent(e);
      if (e.pointerType !== 'mouse') e.preventDefault();
    }
  }, { passive: false });

  window.addEventListener('pointerup', function () { pointer.down = false; });
  window.addEventListener('pointercancel', function () { pointer.down = false; });

  window.addEventListener('keydown', function (e) {
    var k = e.key;
    var handled = false;
    if (k === 'ArrowUp' || k === 'w' || k === 'W') { keys.up = true; handled = true; }
    else if (k === 'ArrowDown' || k === 's' || k === 'S') { keys.down = true; handled = true; }
    else if (k === 'ArrowLeft' || k === 'a' || k === 'A') { keys.left = true; handled = true; }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { keys.right = true; handled = true; }
    else if (k === ' ' || k === 'Enter') { handled = true; }

    if (handled) {
      e.preventDefault();
      if (G.phase === 'ready') startRun(false);
      else if ((k === ' ' || k === 'Enter') && (G.phase === 'dead' || G.phase === 'win')) startRun(false);
    }
  });

  window.addEventListener('keyup', function (e) {
    var k = e.key;
    if (k === 'ArrowUp' || k === 'w' || k === 'W') keys.up = false;
    else if (k === 'ArrowDown' || k === 's' || k === 'S') keys.down = false;
    else if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = false;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = false;
  });

  /* ---------------- share ---------------- */
  var toastTimer = 0;
  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('show'); }, 2300);
  }

  function legacyCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.left = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
    done();
  }

  function copyChallenge(text) {
    var done = function () { showToast('Challenge copied — paste it anywhere'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { legacyCopy(text, done); });
    } else {
      legacyCopy(text, done);
    }
  }

  function challengeText() {
    var t = (G.phase === 'dead' || G.phase === 'win') ? G.elapsed : 0;
    return 'I survived ' + t.toFixed(2) + 's in Survive 12 Seconds! Can you beat 12.00s? ' + SHARE_URL;
  }

  btnShare.addEventListener('click', function () {
    var t = (G.phase === 'dead' || G.phase === 'win') ? G.elapsed : 0;
    var text = challengeText();
    if (navigator.share) {
      track('share_click', { method: 'native', survived: round2(t) });
      navigator.share({ title: 'Survive 12 Seconds', text: text, url: SHARE_URL }).catch(function (err) {
        if (!err || err.name !== 'AbortError') copyChallenge(text);
      });
      return;
    }
    track('share_click', { method: 'clipboard', survived: round2(t) });
    copyChallenge(text);
  });

  /* ---------------- score card ---------------- */
  function rr(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function cardOrb(g, x, y, r, core, rim, glow) {
    var grd = g.createRadialGradient(x, y, 0, x, y, r * 2.6);
    grd.addColorStop(0, 'rgba(' + core + ',1)');
    grd.addColorStop(0.34, 'rgba(' + rim + ',0.95)');
    grd.addColorStop(0.52, 'rgba(' + glow + ',0.28)');
    grd.addColorStop(1, 'rgba(' + glow + ',0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, r * 2.6, 0, TAU);
    g.fill();
  }

  function saveCard(t, won) {
    var CW = 1080, CH = 1350;
    var c = document.createElement('canvas');
    c.width = CW;
    c.height = CH;
    var g = c.getContext('2d');
    var rk = won ? { label: 'S', name: 'SURVIVOR' } : rankFor(t);
    var pct = Math.max(0, Math.min(999, (t / TARGET) * 100));

    var grad = g.createLinearGradient(0, 0, CW, CH);
    grad.addColorStop(0, '#08152a');
    grad.addColorStop(0.5, '#050a15');
    grad.addColorStop(1, '#0a0f1f');
    g.fillStyle = grad;
    g.fillRect(0, 0, CW, CH);

    var rg = g.createRadialGradient(CW * 0.5, CH * 0.3, 0, CW * 0.5, CH * 0.3, CW * 0.95);
    rg.addColorStop(0, won ? 'rgba(56,225,255,0.20)' : 'rgba(255,45,85,0.20)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, CW, CH);

    g.fillStyle = 'rgba(120,170,230,0.10)';
    for (var gx = 60; gx < CW; gx += 60) {
      for (var gy = 60; gy < CH; gy += 60) g.fillRect(gx, gy, 2, 2);
    }

    cardOrb(g, 120, 1150, 26, '255,255,255', '150,247,255', '56,225,255');
    cardOrb(g, 972, 250, 22, '255,238,242', '255,80,112', '255,45,85');
    cardOrb(g, 900, 1080, 13, '255,238,242', '255,80,112', '255,45,85');
    cardOrb(g, 200, 330, 11, '255,238,242', '255,80,112', '255,45,85');

    g.textAlign = 'left';
    g.fillStyle = '#7de9ff';
    g.font = '800 30px -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    g.fillText('WHAT IF LAB', 72, 118);
    g.fillStyle = 'rgba(150,180,220,0.8)';
    g.font = '700 24px -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'right';
    g.fillText('EXPERIMENT 001', CW - 72, 118);
    g.strokeStyle = 'rgba(120,170,230,0.22)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(72, 150);
    g.lineTo(CW - 72, 150);
    g.stroke();

    g.textAlign = 'center';
    g.fillStyle = won ? '#8bf6ff' : '#ff9db0';
    g.font = '800 44px -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    g.fillText(won ? 'SURVIVED' : 'INFECTED AT', CW / 2, 300);

    g.fillStyle = '#ffffff';
    g.font = '800 232px -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    g.fillText(t.toFixed(2) + 's', CW / 2, 500);

    // rank chip
    var chipW = 392, chipH = 118, chipX = (CW - chipW) / 2, chipY = 548;
    rr(g, chipX, chipY, chipW, chipH, 59);
    g.fillStyle = won ? 'rgba(56,225,255,0.14)' : 'rgba(255,45,85,0.14)';
    g.fill();
    g.strokeStyle = won ? 'rgba(56,225,255,0.6)' : 'rgba(255,45,85,0.6)';
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = '#eafcff';
    g.textAlign = 'center';
    g.font = '800 58px -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    g.fillText(rk.label, chipX + 80, chipY + 78);
    g.textAlign = 'left';
    g.fillStyle = '#cfe6ff';
    g.font = '800 30px -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    g.fillText(rk.name, chipX + 136, chipY + 56);
    g.fillStyle = 'rgba(150,180,220,0.8)';
    g.font = '600 22px -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    g.fillText(pct.toFixed(0) + '% of 12.00s', chipX + 136, chipY + 92);

    // survival bar
    var barW = 780, barX = (CW - barW) / 2, barY = 730, barH = 18;
    rr(g, barX, barY, barW, barH, 9);
    g.fillStyle = 'rgba(120,165,225,0.14)';
    g.fill();
    var fillW = Math.max(barH, barW * Math.min(1, pct / 100));
    rr(g, barX, barY, fillW, barH, 9);
    var bg2 = g.createLinearGradient(barX, 0, barX + barW, 0);
    bg2.addColorStop(0, won ? '#1fb6e0' : '#ff2d55');
    bg2.addColorStop(1, won ? '#7df9ff' : '#ff8fa3');
    g.fillStyle = bg2;
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = 'rgba(160,190,225,0.9)';
    g.font = '700 24px -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    g.fillText('12.00s TARGET', CW / 2, barY + 60);

    g.fillStyle = '#ffffff';
    g.font = '800 52px -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    g.fillText('Can you beat 12.00s?', CW / 2, 940);
    g.fillStyle = '#7de9ff';
    g.font = '700 34px -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    g.fillText('bykosh.com/lab/survive-12s', CW / 2, 1000);

    g.fillStyle = 'rgba(140,175,225,0.55)';
    g.font = '600 22px -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    g.fillText('SURVIVE 12 SECONDS · WHAT IF LAB', CW / 2, 1250);

    var name = 'survive-12-seconds-' + t.toFixed(2) + 's.png';
    function fallbackImg() {
      var a = document.createElement('a');
      a.href = c.toDataURL('image/png');
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast('Score card saved');
    }
    if (c.toBlob) {
      c.toBlob(function (blob) {
        if (!blob) { fallbackImg(); return; }
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
        showToast('Score card saved');
      }, 'image/png');
    } else {
      fallbackImg();
    }
  }

  btnCard.addEventListener('click', function () {
    var t = (G.phase === 'dead' || G.phase === 'win') ? G.elapsed : 0;
    track('share_click', { method: 'card', survived: round2(t) });
    saveCard(t, G.phase === 'win' || t >= TARGET);
  });

  btnPrimary.addEventListener('click', function () {
    if (btnPrimary.dataset.mode === 'endless') startRun(true);
    else startRun(false);
  });
  btnAgain.addEventListener('click', function () { startRun(false); });

  /* ---------------- boot ---------------- */
  resize();
  startReady();
  G.lastTs = performance.now();
  G.phase = 'ready';
  requestAnimationFrame(frame);

  var rt = 0;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(resize, 120);
  });
  window.addEventListener('orientationchange', function () {
    clearTimeout(rt);
    rt = setTimeout(resize, 220);
  });

  // test / debug hook (read-only introspection)
  window.__s12 = {
    get phase() { return G.phase; },
    get elapsed() { return G.elapsed; },
    get endless() { return G.endless; },
    get balls() { return balls; },
    get player() { return player; },
    get infected() { return infectedCount(); },
    get sprite() { return { W: W, H: H, DPR: DPR, UNIT: UNIT }; },
    hud: function () {
      return {
        timer: elTimer.textContent,
        infected: elInf.textContent,
        total: elTot.textContent,
        overlay: overlay.classList.contains('show'),
        title: elTitle.textContent
      };
    },
    forceHit: function () {
      if (G.phase !== 'play') return false;
      var h = G.hunter;
      if (!h) return false;
      player.invuln = 0;
      h.x = player.x;
      h.y = player.y;
      return true;
    },
    forceWin: function () {
      if (G.phase !== 'play') return false;
      G.elapsed = TARGET;
      return true;
    },
    start: function (endless) { startRun(!!endless); }
  };
})();
