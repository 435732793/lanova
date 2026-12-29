'use strict';

// Keep all motion on one clock, including the last, live part of the overview.
const launch = (() => {
  const layer = document.getElementById('launch');
  const scene = layer.querySelector('.launch-scene');
  const canvas = scene.querySelector('canvas');
  const mark = layer.querySelector('.launch-mark');
  const faces = [...mark.querySelectorAll('canvas')].map(c => c.getContext('2d'));
  const title = layer.querySelector('.launch-title');
  const skip = layer.querySelector('.launch-skip');
  const brand = document.querySelector('.brand img');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const tau = 2 * Math.PI;
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = (time, start, end) => {
    const t = Math.min(1, Math.max(0, (time - start) / (end - start)));
    return t * t * (3 - 2 * t);
  };
  let stop;

  // Light the two halves of the navigation SVG, then return to its solid fill.
  function illuminate(time, flight) {
    if (!brand.naturalWidth) return;
    const x = mix(-145, 273, ease(time, .44, 1.86));
    for (const ctx of faces) {
      ctx.clearRect(0, 0, 320, 320);
      ctx.drawImage(brand, 0, 0, 320, 320);
      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.globalAlpha = 1 - flight;
      const gold = ctx.createLinearGradient(x, 0, x + 240, 136);
      for (const [at, color] of [[0, '#ffdb9a'], [.26, '#e9944c'], [.48, '#ffe6ad'],
        [.56, '#fffffa'], [.69, '#ffe0a2'], [.9, '#eca652'], [1, '#ffedc8']]) {
        gold.addColorStop(at, color);
      }
      ctx.fillStyle = gold;
      ctx.fillRect(0, 0, 320, 320);
      ctx.restore();
    }
  }

  function glow(ctx, x, y, radius, warm, intensity, aspect = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, aspect);
    ctx.globalAlpha *= intensity;
    ctx.globalCompositeOperation = 'lighter';
    const light = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    light.addColorStop(0, '#ffffed');
    light.addColorStop(.04, warm ? '#ffe4ac' : '#c5f6ff');
    light.addColorStop(.14, warm ? '#ffad5a9e' : '#64cdffa8');
    light.addColorStop(.4, warm ? '#ff813040' : '#368ad641');
    light.addColorStop(1, warm ? '#ef5c1300' : '#1144b000');
    ctx.fillStyle = light;
    ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius);
    ctx.restore();
  }

  function eclipse(ctx, x, y, radius, angle, unit, light) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    // Keep the illuminated limb thin even as the camera approaches the planet.
    const rim = Math.min(radius * .24, unit * .068);
    const atmosphere = ctx.createRadialGradient(0, 0, radius - rim, 0, 0, radius + 2 * rim);
    atmosphere.addColorStop(0, '#03070c');
    atmosphere.addColorStop(.22, '#071420');
    atmosphere.addColorStop(.305, '#16374c');
    atmosphere.addColorStop(.328, '#5b9ab7');
    atmosphere.addColorStop(.333, '#b7e8ff');
    atmosphere.addColorStop(.346, '#499aca96');
    atmosphere.addColorStop(.42, '#2972ac40');
    atmosphere.addColorStop(.7, '#1654920e');
    atmosphere.addColorStop(1, '#0c376100');
    ctx.fillStyle = atmosphere;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 2 * rim, 0, tau);
    ctx.fill();

    const width = Math.min(radius, unit * .55);
    const reflection = ctx.createRadialGradient(radius, 0, 0, radius, 0, width);
    reflection.addColorStop(0, '#fff7d8');
    reflection.addColorStop(.18, '#ffb456f2');
    reflection.addColorStop(.5, '#f281426e');
    reflection.addColorStop(1, '#c25a2600');
    ctx.strokeStyle = reflection;
    ctx.globalAlpha = light;
    for (const thickness of [7, 3, 1]) {
      ctx.lineWidth = thickness * unit / 520;
      ctx.globalAlpha = light / thickness;
      ctx.beginPath();
      ctx.arc(0, 0, radius, -1.45, 1.45);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Orthographic projection of two inclined rings. Draw the back halves before
  // the planet so that it occludes the dust and both moving light sources.
  function orbits(ctx, x, y, r, time, dust, front) {
    const visible = ease(time, 0, .55) * (1 - ease(time, 1.57, 2.07));
    if (!visible) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(mix(-.27, -.555, ease(time, 0, 1.5)));
    const pitch = mix(.09, .31, ease(time, 0, 1.45));
    const phase = -2.14 + 2.72 * time - .5 * time * time;
    const start = front ? 0 : Math.PI;
    ctx.globalAlpha = visible;
    ctx.globalCompositeOperation = 'lighter';
    ctx.save();
    ctx.beginPath();
    ctx.rect(-3 * r, front ? 0 : -r, 6 * r, r);
    ctx.clip();
    for (const side of [0, 1]) {
      const a = r * (2.08 + side * .16);
      const b = a * (pitch + side * .022);
      const head = phase + side * Math.PI;
      ctx.strokeStyle = side ? '#92cffe' : '#ffd199';
      ctx.lineWidth = .8;
      ctx.globalAlpha = visible * .32;
      ctx.beginPath();
      ctx.ellipse(0, 0, a, b, 0, start, start + Math.PI);
      ctx.stroke();
      // Short nested arcs give the streak a continuous, tapering tail.
      for (let i = 1; i <= 10; i++) {
        ctx.lineWidth = .45 + (10 - i) * .15;
        ctx.globalAlpha = visible * .12;
        ctx.beginPath();
        ctx.ellipse(0, 0, a, b, 0, head - .19 * i, head);
        ctx.stroke();
      }
    }
    ctx.restore();
    for (const p of dust) {
      const a = p.angle + time * p.speed;
      const depth = Math.sin(a);
      if ((depth >= 0) !== front) continue;
      const distance = r * p.radius;
      const px = Math.cos(a) * distance;
      const py = depth * distance * pitch + p.lift * r;
      ctx.globalAlpha = visible * p.brightness * (.72 + .28 * Math.sin(a * 23));
      ctx.fillStyle = p.warm ? '#ffda9f' : '#b9deff';
      ctx.fillRect(px, py, p.size, p.size);
    }
    for (const side of [0, 1]) {
      const head = phase + side * Math.PI;
      if ((Math.sin(head) >= 0) !== front) continue;
      const a = r * (2.08 + side * .16);
      const px = Math.cos(head) * a;
      const py = Math.sin(head) * a * (pitch + side * .022);
      ctx.globalAlpha = visible;
      glow(ctx, px, py, r * .25, !side, .9);
      glow(ctx, px, py, r * .51, !side, .78, .022);
    }
    ctx.restore();
  }

  function play() {
    if (stop || motion.matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx || faces.some(face => !face)) return;
    const dust = Array.from({ length: 480 }, () => ({
      angle: Math.random() * tau,
      radius: 2.12 + (Math.random() - .5) * .4,
      lift: (Math.random() - .5) * .21 * Math.random(),
      speed: .15 + Math.random() * .19,
      brightness: .15 + Math.random() * .72,
      size: .44 + Math.random() ** 3 * 1.28,
      warm: Math.random() < .65,
    }));
    let frame, startTime, target, lastScale;
    const body = document.body;
    const events = new AbortController();
    const options = { signal: events.signal };
    const finish = () => {
      cancelAnimationFrame(frame);
      clearTimeout(watchdog);
      events.abort();
      layer.hidden = true;
      body.classList.remove('launching');
      body.style.removeProperty('--arrival');
      canvas.width = canvas.height = 1;
      stop = undefined;
    };
    const watchdog = setTimeout(finish, 4200);
    stop = finish;
    layer.addEventListener('click', finish, options);
    window.addEventListener('pointerdown', event => {
      if (!layer.contains(event.target)) finish();
    }, options);
    window.addEventListener('keydown', finish, { ...options, capture: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) finish(); }, options);
    motion.addEventListener('change', finish, options);
    document.querySelector('.overview')?.scrollTo(0, 0);
    layer.style.pointerEvents = '';
    scene.style.opacity = 1;
    scene.style.setProperty('--sky', 0);
    mark.style.opacity = title.style.opacity = skip.style.opacity = 0;
    body.classList.add('launching');
    layer.hidden = false;

    function draw(now) {
      startTime ??= now;
      const time = (now - startTime) / 1000;
      if (time >= 3.05) return finish();
      const w = innerWidth, h = innerHeight;
      if (!w || !h) return finish();
      const unit = Math.min(h, w * .77);
      const scale = Math.min(devicePixelRatio, 2, Math.sqrt(3200000 / (w * h)));
      // With the pixel cap, a proportional resize can change only the scale.
      if (lastScale !== scale || canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
        lastScale = scale;
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        target = null;
      }
      if (!target && time > 1.45) {
        const hero = document.querySelector('.hero-main')?.getBoundingClientRect();
        if (!hero) return finish();
        // Match orbit.webp's light source, even at the compact window breakpoint.
        const logo = brand.getBoundingClientRect();
        target = {
          sunX: hero.left + hero.width * .76,
          sunY: hero.top + hero.height * .70 - 2,
          radius: Math.max(hero.width, hero.height * 3.22) * 2.4,
          logoX: logo.left + logo.width / 2, logoY: logo.top + logo.height / 2, size: logo.width,
        };
      }
      const push = ease(time, 1.57, 2.32);
      const r = unit * (.145 + .057 * (1 - (1 - ease(time, 0, 1.38)) ** 2));
      const angle = mix(-.07, -1.16, ease(time, -.17, 1.74)) - push * (Math.PI / 2 - 1.16);
      const cx = w * .5, cy = h * .406;
      const sunX = mix(cx + r * Math.cos(angle), target?.sunX ?? 0, push);
      const sunY = mix(cy + r * Math.sin(angle), target?.sunY ?? 0, push);
      const radius = r * ((target?.radius ?? r) / r) ** push;
      const planetX = sunX - radius * Math.cos(angle);
      const planetY = sunY - radius * Math.sin(angle);
      const light = ease(time, 0, .74);
      const dawn = ease(time, 1.7, 2.26);
      const dissolve = ease(time, 2.24, 2.64);
      scene.style.opacity = 1 - dissolve;
      if (time >= 2.5) layer.style.pointerEvents = 'none';
      if (dissolve < 1) {
        scene.style.setProperty('--sky', (.12 + .66 * ease(time, 0, .98)) * (1 - .8 * push));
        ctx.clearRect(0, 0, w, h);
        ctx.globalAlpha = .12 + .88 * ease(time, 0, .42);
        orbits(ctx, planetX, planetY, radius, time, dust, false);
        eclipse(ctx, planetX, planetY, radius, angle, unit, light);
        orbits(ctx, planetX, planetY, radius, time, dust, true);
        ctx.globalAlpha = light;
        glow(ctx, sunX, sunY, unit * (.135 + .18 * dawn), true, .84);
        glow(ctx, sunX, sunY, unit * (.22 + .44 * dawn), true, .86, .016);
        glow(ctx, sunX, sunY, unit * .036, true, 1);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-.555);
        glow(ctx, 0, 0, r * .87, true, .26 * ease(time, .48, .92) * (1 - ease(time, 1.51, 1.84)));
        const spark = Math.exp(-(((time - .87) / .17) ** 2));
        if (spark > .01) glow(ctx, 0, 0, r * 1.67, true, spark, .022);
        ctx.restore();
      }

      const flight = ease(time, 1.65, 2.51);
      const size = mix(r * .87, target?.size ?? 36, flight);
      const x = mix(cx, target?.logoX ?? 0, flight);
      const y = mix(cy, target?.logoY ?? 0, flight) - Math.sin(Math.PI * flight) * .13 * unit;
      mark.style.transform = `translate3d(${x - size / 2}px,${y - size / 2}px,0) scale(${size / 160})`;
      mark.style.setProperty('--split', `${(1 - ease(time, .33, 1.02)) ** 2 * 157}px`);
      if (time > .42) illuminate(time, flight);
      mark.style.opacity = ease(time, .42, .82);
      const caption = ease(time, .58, 1.02) * (1 - ease(time, 1.5, 1.86));
      title.style.opacity = caption;
      title.style.transform = `translate(-50%,${cy + unit * .30 + (1 - caption) * 16}px)`;
      skip.style.opacity = .7 * ease(time, 0, .28) * (1 - ease(time, 1.82, 2.22));
      if (time > 2.13) body.style.setProperty('--arrival', ease(time, 2.13, 3.05));
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
  }

  return { play, finish: () => stop?.() };
})();
