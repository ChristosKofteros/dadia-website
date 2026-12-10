/* Animated dot map of the 2023 Evros fire.
   Each dot is one cell of a burn severity map (about 21 ha). Dots light up outwards from the
   ignition area; the order is illustrative, the severity of every dot comes from the map. */
{
  const D = window.BURN_MAP;
  const fig = document.getElementById('burnmap');
  if (D && fig) {
    const cv = fig.querySelector('canvas');
    const ctx = cv.getContext('2d');
    const base = document.createElement('canvas');
    const bctx = base.getContext('2d');
    const W = D.w, H = D.h, TOTAL_HA = 94250, DAYS = 16, DUR = 12000, FLASH = 900;
    const COL = { 0: '#17242d', 1: '#2a312a', 6: '#2b4531', 2: '#ffd23f', 3: '#ff9a1f', 4: '#f2382a', 5: '#b844e0' };
    const PRE = '#323a31'; // what a dot looks like before the fire reaches it
    const dayEl = document.getElementById('bm-day');
    const haEl = document.getElementById('bm-ha');
    const barEl = document.getElementById('bm-bar');
    const replay = document.getElementById('bm-replay');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ---- cells: static ones by colour, burning ones in spread order
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const [ix, iy] = D.ignition;
    const still = { 0: [], 1: [], 6: [] };
    const burn = [];
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const c = +D.cells[j * W + i];
        if (c >= 2 && c <= 5) {
          const wobble = 7 * Math.sin(i * 0.19 + j * 0.07) * Math.cos(j * 0.23 - i * 0.05);
          burn.push({ i, j, c, d: Math.hypot(i - ix, (j - iy) * 1.1) + wobble + rnd() * 9 });
        } else {
          still[c].push([i, j]);
        }
      }
    }
    burn.sort((a, b) => a.d - b.d);
    const N = burn.length;

    let pitch = 1, r = 1, cw = 0, ch = 0, dpr = 1;
    let shown = 0;          // dots already settled on the base layer
    let t0 = null, raf = 0, progress = 0;

    const dot = (g, i, j, rad) => { const x = (i + 0.5) * pitch, y = (j + 0.5) * pitch; g.moveTo(x + rad, y); g.arc(x, y, rad, 0, Math.PI * 2); };
    function fillDots(g, list, color, rad) {
      g.fillStyle = color; g.beginPath();
      for (const p of list) dot(g, p[0] ?? p.i, p[1] ?? p.j, rad);
      g.fill();
    }

    function drawBase() {
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bctx.clearRect(0, 0, cw, ch);
      fillDots(bctx, still[0], COL[0], r * 0.8);
      fillDots(bctx, still[1], COL[1], r);
      fillDots(bctx, still[6], COL[6], r);
      fillDots(bctx, burn.slice(shown), PRE, r);
      for (const c of [2, 3, 4, 5]) fillDots(bctx, burn.slice(0, shown).filter(b => b.c === c), COL[c], r);
    }

    function drawPark(g) {
      g.save();
      g.setLineDash([Math.max(3, pitch * 1.6), Math.max(2, pitch * 1.1)]);
      g.lineWidth = Math.max(1, pitch * 0.32);
      g.strokeStyle = 'rgba(238,242,234,.85)';
      g.beginPath();
      D.park.forEach(([x, y], k) => (k ? g.lineTo(x * pitch, y * pitch) : g.moveTo(x * pitch, y * pitch)));
      g.stroke();
      g.restore();
    }

    function layout() {
      cw = fig.clientWidth; pitch = cw / W; ch = pitch * H;
      r = Math.max(0.7, pitch * 0.36);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (const c of [cv, base]) { c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr); }
      cv.style.height = ch + 'px';
      drawBase();
      frame(performance.now(), true);
    }

    const lang = () => (document.documentElement.lang === 'en' ? 'en' : 'el');
    const fmt = n => n.toLocaleString(lang() === 'en' ? 'en-US' : 'el-GR');

    function counters(p) {
      const n = Math.round(p * N);
      const ha = p >= 1 ? TOTAL_HA : Math.round((n / N) * TOTAL_HA / 10) * 10;
      dayEl.textContent = Math.min(DAYS, 1 + Math.floor(p * DAYS));
      haEl.textContent = fmt(ha);
      barEl.style.width = (p * 100).toFixed(1) + '%';
    }

    // the fire grows fast at first and slows near the end
    const ease = x => 1 - Math.pow(1 - x, 1.7);

    function frame(now, staticOnly) {
      if (t0 !== null && !staticOnly) progress = Math.min(1, (now - t0) / DUR);
      const target = Math.round(ease(progress) * N);
      const settleUpTo = t0 === null ? target : Math.round(ease(Math.max(0, progress - FLASH / DUR)) * N);
      if (settleUpTo > shown) {
        for (const c of [2, 3, 4, 5]) fillDots(bctx, burn.slice(shown, settleUpTo).filter(b => b.c === c), COL[c], r);
        shown = settleUpTo;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(base, 0, 0, cw, ch);
      // glowing front: dots ignited in the last FLASH ms
      if (target > shown) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const span = target - shown;
        for (let k = shown; k < target; k++) {
          const b = burn[k], age = 1 - (k - shown) / span; // 0 just lit, 1 about to settle
          ctx.fillStyle = age < 0.5 ? 'rgba(255,214,120,' + (0.9 - age) + ')' : COL[b.c];
          ctx.beginPath(); dot(ctx, b.i, b.j, r * (1.9 - age * 0.9)); ctx.fill();
        }
        ctx.restore();
      }
      drawPark(ctx);
      counters(t0 === null ? progress : ease(progress));
      if (!staticOnly && progress < 1) raf = requestAnimationFrame(frame);
    }

    function play() {
      cancelAnimationFrame(raf);
      shown = 0; progress = 0; t0 = performance.now();
      drawBase();
      raf = requestAnimationFrame(frame);
    }

    function showFinal() { cancelAnimationFrame(raf); t0 = null; progress = 1; shown = 0; drawBase(); frame(performance.now(), true); }

    // town labels and scale bar sit on top as HTML so they stay sharp and translatable
    const labels = fig.querySelector('.bm-labels');
    labels.innerHTML = D.towns.map(t =>
      `<span class="bm-town" style="left:${(t.p[0] / W) * 100}%;top:${(t.p[1] / H) * 100}%" data-el="${t.el}" data-en="${t.en}">${t.el}</span>`).join('');
    fig.querySelector('.bm-scalebox').style.width = (D.scale10km / W) * 100 + '%';
    const relabel = () => labels.querySelectorAll('.bm-town').forEach(s => { s.textContent = s.dataset[lang()]; });
    const langWatch = new MutationObserver(() => { relabel(); counters(t0 === null ? progress : ease(progress)); });
    langWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

    const sizeWatch = new ResizeObserver(() => { if (Math.abs(fig.clientWidth - cw) > 1) layout(); });
    sizeWatch.observe(fig);
    relabel();
    layout();

    if (reduce) {
      showFinal();
    } else {
      counters(0);
      const startWatch = new IntersectionObserver(entries => {
        if (entries.some(e => e.isIntersecting)) { startWatch.disconnect(); play(); }
      }, { threshold: 0.35 });
      startWatch.observe(fig);
    }
    replay.addEventListener('click', () => (reduce ? showFinal() : play()));
  }
}
