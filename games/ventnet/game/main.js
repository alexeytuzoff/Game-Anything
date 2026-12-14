// Воздушный контур / Airway Circuit — 2D Canvas engineering schematic & interactive HUD controller.
// Educational model — not for engineering design or safety verification.
(async () => {
  const I = await window.GAI18n;
  const K = window.GAKernel(window.GAME_RULES);
  const SND = window.VentAudio || null;
  const { REG_PCT, WORK_IDS, H0_STEPS, K_FAN, previewPenalty } = window.GAME_RULES.calc;

  const params = new URLSearchParams(location.search);
  const FAST = params.get('fast') === '1';
  const rmQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reducedMotion = () => FAST || Boolean(rmQuery && rmQuery.matches);

  const P = {
    bg: '#0d151c',
    panel: '#15222c',
    grid: '#283d4d',
    ink: '#ebf3f7',
    muted: '#8fa8ba',
    fresh: '#38bdf8',
    ret: '#8b7cf6',
    ok: '#22c55e',
    warn: '#eab308',
    alarm: '#f43f5e',
  };

  // DOM refs
  const rootEl = document.documentElement;
  const worldEl = document.getElementById('world');
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  const hotspotsEl = document.getElementById('hotspots');

  const beatChip = document.getElementById('beatChip');
  const tickChip = document.getElementById('tickChip');
  const movesChip = document.getElementById('movesChip');
  const integrityMeter = document.getElementById('integrityMeter');
  const integrityVal = document.getElementById('integrityVal');
  const integrityWarn = document.getElementById('integrityWarn');
  const valQTot = document.getElementById('valQTot');
  const valHFan = document.getElementById('valHFan');
  const valPAir = document.getElementById('valPAir');
  const telH = document.getElementById('telH');
  const telP = document.getElementById('telP');
  const pauseBtn = document.getElementById('pauseBtn');
  const langBtn = document.getElementById('langBtn');

  const readyOverlay = document.getElementById('readyOverlay');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const resultOverlay = document.getElementById('resultOverlay');
  const startBtn = document.getElementById('startBtn');
  const resumeBtn = document.getElementById('resumeBtn');
  const pauseResetBtn = document.getElementById('pauseResetBtn');
  const againBtn = document.getElementById('againBtn');
  const nextSeedBtn = document.getElementById('nextSeedBtn');
  const endResetBtn = document.getElementById('endResetBtn');
  const resTitle = document.getElementById('resTitle');
  const resLine = document.getElementById('resLine');
  const resCause = document.getElementById('resCause');
  const resStats = document.getElementById('resStats');

  const goalActive = document.getElementById('goalActive');
  const coachEl = document.getElementById('coach');
  const coachDot = document.getElementById('coachDot');
  const commitBtn = document.getElementById('commitBtn');
  const commitLabel = document.getElementById('commitLabel');
  const netSummary = document.getElementById('netSummary');

  // Flow state: 'ready' | 'playing' | 'paused' | 'ended'
  let flowState = 'ready';
  let firstMoveDone = false;
  let flashTimer = 0;
  let flashDuration = 0.65;
  let flashColor = P.fresh;
  let pulseBranch = null;
  let animTime = 0;
  let lastTs = performance.now();
  let layoutDirty = true;
  let lifeRev = 0;
  let lifeAction = null;
  let lifeActionMs = -9999;
  let lastFanGeom = { x: 800, y: 240, r: 25 };

  if (rmQuery && rmQuery.addEventListener) {
    rmQuery.addEventListener('change', () => {
      if (reducedMotion()) {
        flashTimer = 0;
        drawScene();
      }
    });
  }

  const S = () => K.S;
  const t = (k, v) => I.t(k, v);

  function setFlow(next) {
    const prev = flowState;
    flowState = next;
    rootEl.setAttribute('data-ga-state', next);
    readyOverlay.hidden = next !== 'ready';
    pauseOverlay.hidden = next !== 'paused';
    resultOverlay.hidden = next !== 'ended';
    pauseBtn.hidden = next !== 'playing';
    hotspotsEl.hidden = next !== 'playing';
    layoutDirty = true;
    renderUI();
    if (next === 'paused') {
      resumeBtn.focus({ preventScroll: true });
    } else if (next === 'ended') {
      againBtn.focus({ preventScroll: true });
    } else if (next === 'ready' && prev !== 'ready') {
      startBtn.focus({ preventScroll: true });
    } else if (next === 'playing' && prev === 'paused') {
      pauseBtn.focus({ preventScroll: true });
    }
  }

  function svgIcon(kind) {
    if (kind === 'minus') {
      return '<svg class="btn-ico" viewBox="0 0 18 18" width="16" height="16" aria-hidden="true"><rect x="2" y="2" width="14" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><line x1="5" y1="9" x2="13" y2="9" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
    }
    if (kind === 'plus') {
      return '<svg class="btn-ico" viewBox="0 0 18 18" width="16" height="16" aria-hidden="true"><rect x="2" y="2" width="14" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><line x1="5" y1="9" x2="13" y2="9" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><line x1="9" y1="5" x2="9" y2="13" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
    }
    if (kind === 'seal') {
      return '<svg class="btn-ico" viewBox="0 0 18 18" width="16" height="16" aria-hidden="true"><path d="M4 8V6a5 5 0 0110 0v2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="3" y="8" width="12" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
    }
    return '<svg class="btn-ico" viewBox="0 0 18 18" width="16" height="16" aria-hidden="true"><circle cx="9" cy="9" r="6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  }

  function branchColor(state) {
    if (state === 'ok') return P.ok;
    if (state === 'high') return P.warn;
    return P.alarm;
  }

  function statusBadge(state) {
    if (state === 'ok') return t('status.ok');
    if (state === 'high') return t('status.high');
    return t('status.low');
  }

  function layoutMode(W, H) {
    if (W < 680 || W / Math.max(1, H) < 0.85) return 'portrait';
    if (H < 420) return 'phone-landscape';
    return 'desktop';
  }

  function geom(W, H) {
    const mode = layoutMode(W, H);
    if (mode === 'portrait') {
      const lx = 14;
      const rx = W - 14;
      const topY = 22;
      const btnH = 44;
      const minGap = 14;
      const fanTop = Math.max(260, H - btnH - 6);
      const stopTop = fanTop - btnH - minGap;
      const startY = 40;
      const avail = Math.max(210, stopTop - startY - 10);
      const rowGap = Math.floor(avail / 3);
      const cardH = Math.max(66, rowGap - 6);
      return {
        mode, W, H, lx, rx, topY,
        rows: [startY, startY + rowGap, startY + rowGap * 2],
        cardH,
        stopY: stopTop,
        fanTop,
        fanIcon: { x: W - 38, y: stopTop + 22, r: 17 },
      };
    }
    if (mode === 'phone-landscape') {
      const n0 = { x: 40, y: H * 0.50 };
      const n1 = { x: 112, y: H * 0.50 };
      const n2 = { x: W - 210, y: H * 0.50 };
      const n3 = { x: W - 92, y: H * 0.50 };
      return {
        mode, W, H, n0, n1, n2, n3,
        ys: [H * 0.17, H * 0.50, H * 0.83],
        b4Y: H * 0.67,
        showChart: false,
      };
    }
    const rightCol = Math.min(280, Math.max(224, W * 0.22));
    const netW = W - rightCol - 20;
    const n0 = { x: Math.max(66, netW * 0.08), y: H * 0.50 };
    const n1 = { x: Math.max(216, netW * 0.25), y: H * 0.50 };
    const n2 = { x: Math.max(650, netW * 0.76), y: H * 0.50 };
    const n3 = { x: Math.max(810, netW * 0.94), y: H * 0.50 };
    return {
      mode, W, H, n0, n1, n2, n3,
      ys: [H * 0.20, H * 0.50, H * 0.82],
      b4Y: H * 0.66,
      showChart: true,
      chart: { x: W - rightCol - 10, y: 16, w: rightCol - 10, h: Math.min(234, H * 0.41) },
    };
  }

  function renderUI() {
    const st = S();
    if (!st) return;

    langBtn.textContent = I.otherName();
    langBtn.setAttribute('aria-label', I.otherName());
    beatChip.textContent = t(`beats.${window.GAME_RULES.phase(st)}`);
    tickChip.textContent = t('hud.tick', { tick: Math.min(st.tick + 1, st.ticks), ticks: st.ticks });
    movesChip.textContent = t('hud.moves', { left: st.movesLeft });
    movesChip.setAttribute('data-ga-max', String(st.movesMax));

    // Integrity meter (U9: warn whenever integrity <= 2 OR projected commit would exhaust integrity)
    integrityMeter.setAttribute('data-ga-max', String(st.integrityMax));
    const proj = previewPenalty(st);
    const lethalNext = st.status === 'playing' && proj.penalty > 0 && st.integrity - proj.penalty <= 0;
    const level = (lethalNext || st.integrity <= 1) ? 'danger' : (st.integrity <= 2 || proj.penalty >= 2 ? 'caution' : 'ok');
    integrityMeter.setAttribute('data-ga-level', level);
    integrityVal.textContent = `${st.integrity}/${st.integrityMax}`;
    integrityWarn.hidden = level === 'ok';

    // Telemetry (strictly "Мощность струи" / "Air power")
    valQTot.textContent = `${st.qTot.toFixed(1)} ${t('units.q')}`;
    valHFan.textContent = `${Math.round(st.hFan)}/${st.hMax} ${t('units.p')}`;
    valPAir.textContent = `${st.pAir.toFixed(1)}/${st.pMax} ${t('units.kw')}`;
    telH.classList.toggle('over', st.hFan > st.hMax + 1e-6);
    telP.classList.toggle('over', st.pAir > st.pMax + 1e-6);

    netSummary.textContent = `${t('hud.rEq')}=${st.rEq.toFixed(3)} ${t('units.r')} · ${t('hud.dpPar')}=${Math.round(st.dpPar)} ${t('units.p')}`;

    // Onboarding goal and confirmation contract (opening prompt is anchored directly beside W1−)
    coachEl.removeAttribute('data-ga-prompt');
    commitBtn.removeAttribute('data-ga-prompt');
    if (firstMoveDone) {
      goalActive.textContent = t('goalNext');
      goalActive.setAttribute('data-ga-goal', 'shift-next');
      if (st.turn >= 1) {
        coachEl.setAttribute('data-ga-confirmed', 'reg-w1-down');
      }
    } else {
      goalActive.textContent = t('goal');
      goalActive.setAttribute('data-ga-goal', 'shift');
      coachEl.removeAttribute('data-ga-confirmed');
    }

    const coachKey = st.turn === 1 && firstMoveDone ? 'confirmedFirst' : (st.coach || 'start');
    const dist = st.disturbance || { branch: 'w2', amount: 0.7 };
    coachEl.textContent = t(`coach.${coachKey}`, {
      branch: dist.branch ? dist.branch.toUpperCase() : 'W2',
      amount: dist.amount ? dist.amount.toFixed(2) : '0.70',
    });
    coachDot.className = 'coach-dot ' + (st.allOk ? 'ok' : (st.overloaded || !st.branches.b4.sealed ? 'alarm' : ''));

    const isFinal = st.tick + 1 >= st.ticks;
    commitLabel.textContent = isFinal ? t('controls.commitFinal') : t('controls.commit');
    commitBtn.classList.toggle('ready-ok', st.allOk);
    commitBtn.disabled = st.status !== 'playing';

    if (st.status !== 'playing') {
      const won = st.status === 'won';
      resTitle.textContent = won ? t('result.wonTitle') : t('result.lostTitle');
      resLine.textContent = won ? t('result.wonLine') : '';
      resLine.hidden = !won;
      if (!won) {
        const causeKey = st.cause === 'breach' ? 'causeBreach' : st.cause === 'overload' ? 'causeOverload' : 'causeStarvation';
        resCause.textContent = t(`result.${causeKey}`);
        resCause.hidden = false;
      } else {
        resCause.hidden = true;
      }
      resStats.innerHTML = [
        t('result.statTicks', { stable: st.stableTicks, ticks: st.ticks }),
        t('result.statScore', { score: st.score }),
        t('result.statPower', { power: st.peakPower.toFixed(1) }),
        t('result.statDep', { dep: Math.round(st.peakDepression) }),
      ].map((line) => `<li>${line}</li>`).join('');
    }

    rebuildHotspots();
  }

  function rebuildHotspots() {
    const st = S();
    if (!st) return;
    const prevFocus = document.activeElement && hotspotsEl.contains(document.activeElement)
      ? document.activeElement.getAttribute('data-ga-action')
      : null;
    const W = worldEl.clientWidth;
    const H = worldEl.clientHeight;
    const G = geom(W, H);
    const legalIds = new Set(K.api.legalActions().map((a) => a.id));
    hotspotsEl.innerHTML = '';

    const restoreFocus = () => {
      if (!prevFocus || hotspotsEl.hidden) return;
      const target = hotspotsEl.querySelector(`[data-ga-action="${prevFocus}"]`)
        || hotspotsEl.querySelector('[data-ga-action]')
        || commitBtn;
      if (target && !target.disabled) target.focus({ preventScroll: true });
    };

    const makeRegGroup = (id, x, y) => {
      const b = st.branches[id];
      const num = id.slice(1);
      const div = document.createElement('div');
      const isOpeningCue = !firstMoveDone && id === 'w1' && legalIds.has('reg-w1-down');
      div.className = 'hotspot-group';
      div.setAttribute('data-ga-world-object', id);
      div.style.left = `${Math.round(x)}px`;
      div.style.top = `${Math.round(y)}px`;

      if (legalIds.has(`reg-${id}-down`)) {
        const rem = 3 - b.regNotch;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'act-btn' + (isOpeningCue ? ' warn-cue' : '');
        btn.setAttribute('data-ga-action', `reg-${id}-down`);
        btn.setAttribute('data-ga-world-object', id);
        btn.setAttribute('aria-describedby', 'moveCost');
        btn.setAttribute('aria-label', t('controls.closeReg', { branch: id.toUpperCase() }));
        btn.innerHTML = svgIcon('minus')
          + `<span>${t('controls.btnRegDown', { num })}</span>`
          + `<span class="act-lim" data-ga-limit="${rem}/3">${rem}/3</span>`
          + (isOpeningCue ? '<span class="first-cue-dot" data-ga-first-cue="reg-w1-down"></span>' : '');
        div.appendChild(btn);
      }

      const val = document.createElement('span');
      val.className = 'hs-val';
      val.textContent = `${REG_PCT[b.regNotch]}%`;
      div.appendChild(val);

      if (legalIds.has(`reg-${id}-up`)) {
        const rem = b.regNotch;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'act-btn';
        btn.setAttribute('data-ga-action', `reg-${id}-up`);
        btn.setAttribute('data-ga-world-object', id);
        btn.setAttribute('aria-describedby', 'moveCost');
        btn.setAttribute('aria-label', t('controls.openReg', { branch: id.toUpperCase() }));
        btn.innerHTML = svgIcon('plus')
          + `<span>${t('controls.btnRegUp', { num })}</span>`
          + `<span class="act-lim" data-ga-limit="${rem}/3">${rem}/3</span>`;
        div.appendChild(btn);
      }
      hotspotsEl.appendChild(div);

      // Anchor opening prompt directly beside reg-w1-down (<= 26px away, nearAction = true on desktop & phone)
      if (isOpeningCue) {
        const prompt = document.createElement('div');
        prompt.className = 'anchor-prompt';
        prompt.setAttribute('data-ga-prompt', 'reg-w1-down');
        prompt.textContent = t('controls.promptFirst');
        if (G.mode === 'portrait') {
          prompt.style.left = `${Math.round(x + 128)}px`;
          prompt.style.top = `${Math.round(y + 6)}px`;
        } else {
          prompt.style.left = `${Math.round(x)}px`;
          prompt.style.top = `${Math.round(y + 48)}px`;
        }
        hotspotsEl.appendChild(prompt);
      }
    };

    if (G.mode === 'portrait') {
      WORK_IDS.forEach((id, i) => {
        makeRegGroup(id, 30, G.rows[i] + G.cardH - 46);
      });
      if (!st.branches.b4.sealed && legalIds.has('seal-b4')) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'act-btn seal-btn';
        btn.style.position = 'absolute';
        btn.style.left = '30px';
        btn.style.top = `${Math.round(G.stopY)}px`;
        btn.setAttribute('data-ga-action', 'seal-b4');
        btn.setAttribute('data-ga-world-object', 'b4');
        btn.setAttribute('aria-describedby', 'moveCost');
        btn.setAttribute('aria-label', t('controls.seal'));
        btn.innerHTML = svgIcon('seal') + `<span>${t('controls.seal')}</span><span class="act-lim" data-ga-limit="1/1">1/1</span>`;
        hotspotsEl.appendChild(btn);
      } else {
        const badge = document.createElement('div');
        badge.className = 'stop-sealed';
        badge.style.left = '30px';
        badge.style.top = `${Math.round(G.stopY + 6)}px`;
        badge.setAttribute('data-ga-world-object', 'b4');
        badge.textContent = `■ ${t('branches.b4Short')} · ${t('status.sealed')}`;
        hotspotsEl.appendChild(badge);
      }
      makeFanGroup(30, G.fanTop, legalIds, st);
      restoreFocus();
      return;
    }

    // Desktop & Phone-Landscape
    const midX = (G.n1.x + G.n2.x) / 2;
    const regX = G.mode === 'phone-landscape' ? Math.max(216, midX - 150) : Math.max(G.n1.x + 36, midX - 134);
    WORK_IDS.forEach((id, i) => {
      const yOffset = G.mode === 'phone-landscape' ? 4 : 10;
      makeRegGroup(id, regX, G.ys[i] + yOffset);
    });

    if (!st.branches.b4.sealed && legalIds.has('seal-b4')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'act-btn seal-btn';
      btn.style.position = 'absolute';
      const sealLeft = G.mode === 'phone-landscape' ? 12 : Math.round(midX - 96);
      const sealTop = G.mode === 'phone-landscape' ? Math.round(G.b4Y - 12) : Math.round(G.b4Y - 22);
      btn.style.left = `${sealLeft}px`;
      btn.style.top = `${sealTop}px`;
      btn.setAttribute('data-ga-action', 'seal-b4');
      btn.setAttribute('data-ga-world-object', 'b4');
      btn.setAttribute('aria-describedby', 'moveCost');
      btn.setAttribute('aria-label', t('controls.seal'));
      btn.innerHTML = svgIcon('seal') + `<span>${t('controls.seal')}</span><span class="act-lim" data-ga-limit="1/1">1/1</span>`;
      hotspotsEl.appendChild(btn);
    } else {
      const badge = document.createElement('div');
      badge.className = 'stop-sealed';
      badge.style.left = `${G.mode === 'phone-landscape' ? 12 : Math.round(midX - 150)}px`;
      badge.style.top = `${Math.round(G.b4Y - 14)}px`;
      badge.setAttribute('data-ga-world-object', 'b4');
      badge.textContent = `■ ${t('branches.b4Short')} · ${t('status.sealed')} · 0.0 ${t('units.q')}`;
      hotspotsEl.appendChild(badge);
    }

    const fanX = Math.min(W - 290, Math.max(G.n2.x + 16, G.n3.x - 130));
    const fanY = Math.min(H - 56, G.n3.y + 48);
    makeFanGroup(fanX, fanY, legalIds, st);
    restoreFocus();
  }

  function makeFanGroup(x, y, legalIds, st) {
    const div = document.createElement('div');
    div.className = 'hotspot-group';
    div.setAttribute('data-ga-world-object', 'f0');
    div.style.left = `${Math.round(x)}px`;
    div.style.top = `${Math.round(y)}px`;

    if (legalIds.has('fan-down')) {
      const rem = st.fanStep - 1;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'act-btn fan-cue';
      btn.setAttribute('data-ga-action', 'fan-down');
      btn.setAttribute('data-ga-world-object', 'f0');
      btn.setAttribute('aria-describedby', 'moveCost');
      btn.setAttribute('aria-label', t('controls.fanDown'));
      btn.innerHTML = svgIcon('minus')
        + `<span>${t('controls.btnFanDown')}</span>`
        + `<span class="act-lim" data-ga-limit="${rem}/2">${rem}/2</span>`;
      div.appendChild(btn);
    }

    const val = document.createElement('span');
    val.className = 'hs-val';
    val.textContent = t('controls.fanStep', { step: st.fanStep });
    div.appendChild(val);

    if (legalIds.has('fan-up')) {
      const rem = 3 - st.fanStep;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'act-btn fan-cue';
      btn.setAttribute('data-ga-action', 'fan-up');
      btn.setAttribute('data-ga-world-object', 'f0');
      btn.setAttribute('aria-describedby', 'moveCost');
      btn.setAttribute('aria-label', t('controls.fanUp'));
      btn.innerHTML = svgIcon('plus')
        + `<span>${t('controls.btnFanUp')}</span>`
        + `<span class="act-lim" data-ga-limit="${rem}/2">${rem}/2</span>`;
      div.appendChild(btn);
    }

    hotspotsEl.appendChild(div);
  }

  // ---- Canvas drawing helpers ---------------------------------------------------------------
  function pillText(x, y, text, color, align = 'center', font = '600 11px "IBM Plex Mono", monospace') {
    ctx.save();
    ctx.font = font;
    const m = ctx.measureText(text);
    const padX = 5;
    const h = 18;
    const w = m.width + padX * 2;
    const bx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    ctx.fillStyle = 'rgba(13, 21, 28, 0.92)';
    ctx.beginPath();
    ctx.roundRect(bx, y - h / 2, w, h, 3);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  function drawChevron(x, y, ang, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-size * 0.55, -size * 0.55);
    ctx.lineTo(size * 0.45, 0);
    ctx.lineTo(-size * 0.55, size * 0.55);
    ctx.stroke();
    ctx.restore();
  }

  function drawPipe(points, width, color, flowQ, phaseOffset = 0, dashed = false) {
    ctx.save();
    if (dashed) {
      ctx.setLineDash([7, 6]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.strokeStyle = P.grid;
    ctx.lineWidth = width + 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.restore();

    if (flowQ > 0.2) {
      const speed = reducedMotion() ? 0 : (20 + flowQ * 2.4);
      const spacing = Math.max(46, 90 - flowQ * 1.1);
      for (let s = 0; s < points.length - 1; s++) {
        const [x0, y0] = points[s];
        const [x1, y1] = points[s + 1];
        const len = Math.hypot(x1 - x0, y1 - y0);
        if (len < 44) continue;
        const ang = Math.atan2(y1 - y0, x1 - x0);
        const shift = ((animTime * speed + phaseOffset) % spacing);
        for (let d = shift + 20; d < len - 18; d += spacing) {
          const frac = d / len;
          drawChevron(x0 + (x1 - x0) * frac, y0 + (y1 - y0) * frac, ang, 6.5, P.bg);
        }
      }
    }
  }

  function drawNode(x, y, code, label, color, sub, side = 'top') {
    ctx.save();
    ctx.fillStyle = P.panel;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(x, y, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(235, 243, 247, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = P.ink;
    ctx.font = '600 11.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(code, x, y + 0.5);
    ctx.restore();
    if (side === 'top') {
      pillText(x, y - 32, label, P.muted);
      if (sub) pillText(x, y + 32, sub, color, 'center', '400 10.5px "IBM Plex Mono", monospace');
    } else if (side === 'left') {
      pillText(x - 10, y - 48, label, P.muted);
      if (sub) pillText(x - 10, y + 48, sub, color, 'center', '400 10.5px "IBM Plex Mono", monospace');
    } else if (side === 'right') {
      pillText(x + 10, y - 48, label, P.muted);
      if (sub) pillText(x + 10, y + 48, sub, color, 'center', '400 10.5px "IBM Plex Mono", monospace');
    }
  }

  function drawFan(x, y, r, step, overloaded) {
    ctx.save();
    const col = overloaded ? P.alarm : P.ret;
    if (overloaded) {
      ctx.fillStyle = 'rgba(244, 63, 94, 0.18)';
      ctx.beginPath();
      ctx.arc(x, y, r + 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = P.panel;
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const rot = reducedMotion() ? 0.35 : animTime * (1.2 + step * 1.4);
    ctx.fillStyle = col;
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot + (i * Math.PI) / 2);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(r * 0.55, -r * 0.34, r * 0.74, 0);
      ctx.quadraticCurveTo(r * 0.45, r * 0.28, 0, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = P.ink;
    ctx.beginPath();
    ctx.arc(x, y, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawGauge(x, y, w, val, minT, maxT, maxScale, color) {
    const h = 8;
    ctx.save();
    ctx.fillStyle = P.bg;
    ctx.strokeStyle = P.grid;
    ctx.lineWidth = 1;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);

    const tx0 = x + Math.min(1, minT / maxScale) * w;
    const tx1 = x + Math.min(1, maxT / maxScale) * w;
    ctx.fillStyle = 'rgba(34, 197, 94, 0.26)';
    ctx.fillRect(tx0, y + 1, Math.max(2, tx1 - tx0), h - 2);
    ctx.strokeStyle = P.ok;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(tx0, y - 2); ctx.lineTo(tx0, y + h + 2);
    ctx.moveTo(tx1, y - 2); ctx.lineTo(tx1, y + h + 2);
    ctx.stroke();

    const vw = Math.min(w, Math.max(0, (val / maxScale) * w));
    ctx.fillStyle = color;
    ctx.fillRect(x + 1, y + 2, Math.max(2, vw - 2), h - 4);
    ctx.restore();
  }

  function drawFanChart(st, box) {
    const { x, y, w, h } = box;
    ctx.save();
    ctx.fillStyle = P.panel;
    ctx.strokeStyle = st.overloaded ? P.alarm : P.grid;
    ctx.lineWidth = st.overloaded ? 1.8 : 1.2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = P.ink;
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(t('chart.title'), x + 10, y + 18);

    const px = x + 36;
    const py = y + 30;
    const pw = w - 48;
    const ph = h - 72;
    const maxQ = 85;
    const maxH = 1600;
    const sx = (q) => px + Math.min(1, q / maxQ) * pw;
    const sy = (hv) => py + ph - Math.min(1, hv / maxH) * ph;

    ctx.strokeStyle = P.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, py); ctx.lineTo(px, py + ph); ctx.lineTo(px + pw, py + ph);
    ctx.stroke();

    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = P.alarm;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(px, sy(st.hMax)); ctx.lineTo(px + pw, sy(st.hMax));
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = P.alarm;
    ctx.font = '400 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${st.hMax} ${t('units.p')}`, px + pw, sy(st.hMax) - 4);

    const h0 = H0_STEPS[st.fanStep - 1];
    ctx.strokeStyle = P.ret;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let q = 0; q <= maxQ; q += 2) {
      const hv = h0 - K_FAN * q * q;
      if (hv < 0) break;
      if (q === 0) ctx.moveTo(sx(q), sy(hv)); else ctx.lineTo(sx(q), sy(hv));
    }
    ctx.stroke();

    ctx.strokeStyle = P.fresh;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let q = 0; q <= maxQ; q += 2) {
      const hv = st.rEq * q * q;
      if (hv > maxH) { ctx.lineTo(sx(q), sy(maxH)); break; }
      if (q === 0) ctx.moveTo(sx(q), sy(hv)); else ctx.lineTo(sx(q), sy(hv));
    }
    ctx.stroke();

    const ox = sx(st.qTot);
    const oy = sy(st.hFan);
    const dotCol = st.overloaded ? P.alarm : P.ok;
    ctx.fillStyle = st.overloaded ? 'rgba(244, 63, 94, 0.28)' : 'rgba(34, 197, 94, 0.26)';
    ctx.beginPath(); ctx.arc(ox, oy, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dotCol;
    ctx.beginPath(); ctx.arc(ox, oy, 4.2, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = P.muted;
    ctx.font = '400 9.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('1600', px - 4, py + 4);
    ctx.fillText('800', px - 4, sy(800) + 3);
    ctx.fillText('0', px - 4, py + ph + 3);
    ctx.textAlign = 'center';
    ctx.fillText(`${st.qTot.toFixed(1)} ${t('units.q')}`, ox, py + ph + 13);

    ctx.textAlign = 'left';
    ctx.fillStyle = P.ret;
    ctx.fillText(`— ${t('chart.fan')}`, x + 10, y + h - 12);
    ctx.fillStyle = P.fresh;
    ctx.fillText(`— ${t('chart.net')}`, x + Math.round(w * 0.54), y + h - 12);
    ctx.restore();
  }

  function drawScene() {
    const st = S();
    if (!st) return;
    const W = worldEl.clientWidth;
    const H = worldEl.clientHeight;
    if (W <= 0 || H <= 0) return;

    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const tw = Math.round(W * dpr);
    const th = Math.round(H * dpr);
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
      layoutDirty = true;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(40, 61, 77, 0.34)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 24; x < W; x += 24) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
    for (let y = 24; y < H; y += 24) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    ctx.stroke();

    const G = geom(W, H);
    if (G.mode === 'portrait') {
      drawPortraitScene(st, G);
    } else {
      drawHorizontalScene(st, G);
    }

    if (st.status === 'won' || st.status === 'lost') {
      const col = st.status === 'won' ? P.ok : P.alarm;
      ctx.save();
      ctx.fillStyle = st.status === 'won' ? 'rgba(34, 197, 94, 0.14)' : 'rgba(244, 63, 94, 0.16)';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = col;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, W - 6, H - 6);
      ctx.restore();
    }
  }

  function drawHorizontalScene(st, G) {
    const { n0, n1, n2, n3, ys, b4Y } = G;
    const compact = G.mode === 'phone-landscape';

    drawPipe([[n0.x, n0.y], [n1.x, n1.y]], compact ? 7 : 10, P.fresh, st.qTot, 0);
    const midIn = (n0.x + n1.x) / 2;
    pillText(midIn, n0.y - 22, `I0 · ${st.qTot.toFixed(1)} ${t('units.q')}`, P.fresh);
    if (!compact) pillText(midIn, n0.y + 22, `R=0.08 · ΔP=${Math.round(st.dpIn)} ${t('units.p')}`, P.muted, 'center', '400 10.5px "IBM Plex Mono", monospace');

    drawPipe([[n2.x, n2.y], [n3.x, n3.y]], compact ? 7 : 10, P.ret, st.qTot, 12);
    const midOut = (n2.x + n3.x) / 2;
    pillText(midOut, n2.y - 22, `E0 · ${st.qTot.toFixed(1)} ${t('units.q')}`, P.ret);
    if (!compact) pillText(midOut, n2.y + 22, `R=0.10 · ΔP=${Math.round(st.dpOut)} ${t('units.p')}`, P.muted, 'center', '400 10.5px "IBM Plex Mono", monospace');

    const cardW = Math.min(352, Math.max(210, (n2.x - n1.x) - 108));
    const cardX = (n1.x + n2.x - cardW) / 2;

    WORK_IDS.forEach((id, i) => {
      const b = st.branches[id];
      const tgt = st.targets[id];
      const y = ys[i];
      const col = branchColor(b.state);
      const pts = i === 1
        ? [[n1.x, n1.y], [n2.x, n2.y]]
        : [[n1.x, n1.y], [n1.x + 42, y], [n2.x - 42, y], [n2.x, n2.y]];
      const pw = Math.max(4, Math.min(10, 3 + b.q * 0.25));
      drawPipe(pts, pw, col, b.q, i * 19);

      const cardH = compact ? 36 : 54;
      const cardY = y - cardH - 10;
      ctx.save();
      ctx.fillStyle = P.panel;
      ctx.strokeStyle = (pulseBranch === id && flashTimer > 0 && !reducedMotion()) ? P.ink : (b.rDist > 0 ? P.warn : col);
      ctx.lineWidth = (b.state !== 'ok' || b.rDist > 0) ? 1.6 : 1;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 5);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = P.ink;
      ctx.font = compact ? '600 10.5px "IBM Plex Mono", monospace' : '600 12px "IBM Plex Mono", monospace';
      ctx.fillText(compact ? t(`branches.${id}Short`) : t(`branches.${id}`), cardX + 8, cardY + (compact ? 12 : 16));

      ctx.textAlign = 'right';
      ctx.fillStyle = col;
      ctx.font = compact ? '600 10px "IBM Plex Mono", monospace' : '600 11px "IBM Plex Mono", monospace';
      const rightTxt = b.rDist > 0
        ? `${t('status.disturbed', { amount: b.rDist.toFixed(2) })} · ${statusBadge(b.state)}`
        : statusBadge(b.state);
      ctx.fillText(rightTxt, cardX + cardW - 8, cardY + (compact ? 12 : 16));

      ctx.textAlign = 'left';
      ctx.fillStyle = col;
      ctx.font = compact ? '600 11.5px "IBM Plex Mono", monospace' : '600 14px "IBM Plex Mono", monospace';
      ctx.fillText(`${b.q.toFixed(1)} ${t('units.q')}`, cardX + 8, cardY + (compact ? 28 : 36));

      ctx.fillStyle = P.muted;
      ctx.font = compact ? '400 9.5px "IBM Plex Mono", monospace' : '400 11px "IBM Plex Mono", monospace';
      ctx.fillText(`${t('controls.target')} ${tgt.min.toFixed(1)}–${tgt.max.toFixed(1)} · R=${b.rTotal.toFixed(2)}`, cardX + (compact ? 86 : 114), cardY + (compact ? 28 : 35));

      if (!compact) drawGauge(cardX + 8, cardY + 42, cardW - 16, b.q, tgt.min, tgt.max, 30, col);
      ctx.restore();
    });

    const b4Pts = [[n1.x + 16, n1.y + 16], [n1.x + 62, b4Y], [n2.x - 62, b4Y], [n2.x - 16, n2.y + 16]];
    if (st.branches.b4.sealed) {
      drawPipe(b4Pts, 2, 'rgba(34, 197, 94, 0.55)', 0, 0, true);
    } else {
      drawPipe(b4Pts, 8, P.alarm, st.branches.b4.q, 7, false);
    }

    drawNode(n0.x, n0.y, 'N0', t('nodes.n0'), P.fresh, `0 ${t('units.p')}`, 'top');
    drawNode(n1.x, n1.y, 'N1', t('nodes.n1'), P.fresh, `${Math.round(st.nodes.n1)} ${t('units.p')}`, 'left');
    drawNode(n2.x, n2.y, 'N2', t('nodes.n2'), P.ret, `${Math.round(st.nodes.n2)} ${t('units.p')}`, 'right');
    const fanR = compact ? 20 : 25;
    lastFanGeom = { x: n3.x, y: n3.y, r: fanR };
    drawFan(n3.x, n3.y, fanR, st.fanStep, st.overloaded);
    pillText(n3.x, n3.y - (compact ? 32 : 40), t('nodes.n3'), P.ink);
    pillText(n3.x, n3.y + (compact ? 30 : 34), `H=${Math.round(st.hFan)} ${t('units.p')} · P=${st.pAir.toFixed(1)} ${t('units.kw')}`, st.overloaded ? P.alarm : P.ret);

    if (flashTimer > 0 && !reducedMotion()) {
      const prog = 1 - flashTimer / flashDuration;
      const midX = (n1.x + n2.x) / 2;
      let rx = midX;
      let ry = ys[0];
      if (pulseBranch === 'w2') ry = ys[1];
      else if (pulseBranch === 'w3') ry = ys[2];
      else if (pulseBranch === 'b4') ry = b4Y;
      else if (pulseBranch === 'f0') { rx = n3.x; ry = n3.y; }
      ctx.save();
      ctx.strokeStyle = flashColor;
      ctx.globalAlpha = Math.max(0.15, (1 - prog) * 0.9);
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(rx, ry, 18 + prog * 78, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (!compact) {
      const q4Str = st.branches.b4.sealed ? '' : ` + ${st.branches.b4.q.toFixed(1)}`;
      const sumLine = t('hud.nodeSum', {
        q1: st.branches.w1.q.toFixed(1),
        q2: st.branches.w2.q.toFixed(1),
        q3: st.branches.w3.q.toFixed(1),
        q4: q4Str,
        qTot: st.qTot.toFixed(1),
      });
      ctx.save();
      ctx.font = '600 11.5px "IBM Plex Mono", monospace';
      const sw = ctx.measureText(sumLine).width + 20;
      ctx.fillStyle = P.panel;
      ctx.strokeStyle = P.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(14, 14, sw, 26, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = P.fresh;
      ctx.textAlign = 'left';
      ctx.fillText(sumLine, 24, 31);
      ctx.restore();
    }

    if (G.showChart && G.chart) {
      drawFanChart(st, G.chart);
    }
  }

  function drawPortraitScene(st, G) {
    const { W, lx, rx, topY, rows, cardH, fanTop, fanIcon } = G;
    const cx = W / 2;

    drawPipe([[lx, topY], [lx, fanTop + 22]], 6, P.fresh, st.qTot, 0);
    drawPipe([[rx, topY], [rx, fanTop + 22]], 6, P.ret, st.qTot, 14);

    ctx.save();
    ctx.fillStyle = P.panel;
    ctx.strokeStyle = st.overloaded ? P.alarm : P.fresh;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(26, 6, W - 52, 28, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = st.overloaded ? P.alarm : P.fresh;
    ctx.font = '600 10.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`Q=${st.qTot.toFixed(1)} ${t('units.q')} · H=${Math.round(st.hFan)} ${t('units.p')} · P=${st.pAir.toFixed(1)} ${t('units.kw')}`, cx, 24);
    ctx.restore();

    WORK_IDS.forEach((id, i) => {
      const b = st.branches[id];
      const tgt = st.targets[id];
      const y = rows[i];
      const col = branchColor(b.state);
      drawPipe([[lx, y + 26], [rx, y + 26]], 5, col, b.q, i * 13);

      ctx.save();
      ctx.fillStyle = P.panel;
      ctx.strokeStyle = b.rDist > 0 ? P.warn : col;
      ctx.lineWidth = b.state !== 'ok' ? 1.6 : 1;
      ctx.beginPath();
      ctx.roundRect(26, y, W - 52, cardH, 5);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = P.ink;
      ctx.font = '600 11px "IBM Plex Mono", monospace';
      ctx.fillText(t(`branches.${id}Short`), 34, y + 14);

      ctx.textAlign = 'right';
      ctx.fillStyle = col;
      ctx.font = '600 10.5px "IBM Plex Mono", monospace';
      ctx.fillText(statusBadge(b.state), W - 34, y + 14);

      ctx.textAlign = 'left';
      ctx.fillStyle = col;
      ctx.font = '600 12.5px "IBM Plex Mono", monospace';
      ctx.fillText(`${b.q.toFixed(1)} ${t('units.q')}`, 34, y + 30);

      ctx.fillStyle = P.muted;
      ctx.font = '400 10px "IBM Plex Mono", monospace';
      ctx.fillText(`R=${b.rTotal.toFixed(2)} · ${tgt.min.toFixed(1)}–${tgt.max.toFixed(1)}`, 120, y + 30);

      drawGauge(34, y + 36, W - 68, b.q, tgt.min, tgt.max, 30, col);
      ctx.restore();
    });

    lastFanGeom = fanIcon;
    drawFan(fanIcon.x, fanIcon.y, fanIcon.r, st.fanStep, st.overloaded);
  }

  function triggerVisualFeedback(actionId, st) {
    lifeRev += 1;
    lifeAction = actionId || null;
    lifeActionMs = performance.now();
    flashTimer = reducedMotion() ? 0 : flashDuration;
    if (actionId === 'seal-b4') {
      flashColor = P.ok;
      pulseBranch = 'b4';
      if (SND) SND.seal();
    } else if (actionId === 'fan-up' || actionId === 'fan-down') {
      flashColor = st.overloaded ? P.alarm : P.ret;
      pulseBranch = 'f0';
      if (SND) SND.fan(st.fanStep);
    } else if (actionId.startsWith('reg-')) {
      const [, bid, dir] = actionId.split('-');
      flashColor = P.fresh;
      pulseBranch = bid;
      if (SND) SND.reg(dir === 'down');
    } else if (actionId === 'commit') {
      pulseBranch = null;
      if (st.status === 'won') { flashColor = P.ok; if (SND) SND.win(); }
      else if (st.status === 'lost') { flashColor = P.alarm; if (SND) SND.lose(); }
      else if (st.events.some((e) => e.kind === 'breach' || e.kind === 'overload' || e.kind === 'imbalance')) {
        flashColor = P.alarm; if (SND) SND.alert();
      } else {
        flashColor = P.ok; if (SND) SND.stable();
      }
    }
  }

  function performUserAction(actionId) {
    if (flowState !== 'playing') return;
    if (SND) SND.unlock();
    const ok = K.api.step(actionId);
    if (!ok) return;
    const st = S();
    if (st.status === 'playing') renderUI();
    drawScene();
  }

  // Wrap K.api.step & reset and expose causal rule-intervention hooks on window.__GA__
  const rawStep = K.api.step;
  const rawReset = K.api.reset;
  K.api.step = (a) => {
    const id = typeof a === 'string' ? a : a && a.id;
    const ok = rawStep(a);
    if (ok) {
      if (flowState === 'ready') setFlow('playing');
      if (id === 'reg-w1-down') firstMoveDone = true;
      const st = S();
      triggerVisualFeedback(id || '', st);
      if (st.status !== 'playing') setFlow('ended');
      else layoutDirty = true;
    }
    return ok;
  };
  K.api.reset = (opts) => {
    rawReset(opts);
    firstMoveDone = false;
    flashTimer = 0;
    pulseBranch = null;
    lifeRev = 0;
    lifeAction = null;
    lifeActionMs = -9999;
    if (flowState === 'playing' || flowState === 'ended') {
      setFlow('playing');
    } else {
      setFlow('ready');
    }
  };
  K.api.structureParameters = () => window.GAME_RULES.structureParameters();
  K.api.setStructureParameter = (ruleId, key, value) => window.GAME_RULES.setStructureParameter(ruleId, key, value);

  window.__GA_LIFE__ = () => {
    const active = lifeRev > 0 && (performance.now() - lifeActionMs) < 750;
    return {
      actors: [
        {
          id: 'fan-f0',
          x: lastFanGeom.x,
          y: lastFanGeom.y - lastFanGeom.r,
          height: lastFanGeom.r * 2,
          state: active ? 'active' : 'idle',
          action: lifeAction,
          revision: lifeRev,
        },
      ],
    };
  };

  K.on((ev) => {
    if (ev === 'restore') {
      const st = S();
      firstMoveDone = st.turn > 0;
      setFlow(st.status === 'playing' ? 'playing' : 'ended');
    }
    layoutDirty = true;
  });

  document.body.addEventListener('click', (e) => {
    const actEl = e.target.closest('[data-ga-action]');
    if (actEl) {
      performUserAction(actEl.getAttribute('data-ga-action'));
    }
  });

  startBtn.addEventListener('click', () => {
    if (SND) SND.unlock();
    setFlow('playing');
  });

  pauseBtn.addEventListener('click', () => {
    if (flowState === 'playing') setFlow('paused');
  });

  resumeBtn.addEventListener('click', () => {
    if (flowState === 'paused') setFlow('playing');
  });

  function resetToReady() {
    rawReset(S().seed);
    firstMoveDone = false;
    flashTimer = 0;
    pulseBranch = null;
    lifeRev = 0;
    lifeAction = null;
    lifeActionMs = -9999;
    setFlow('ready');
  }

  pauseResetBtn.addEventListener('click', resetToReady);
  endResetBtn.addEventListener('click', resetToReady);

  againBtn.addEventListener('click', () => {
    if (SND) SND.unlock();
    rawReset(S().seed);
    firstMoveDone = false;
    setFlow('playing');
  });

  nextSeedBtn.addEventListener('click', () => {
    if (SND) SND.unlock();
    rawReset((S().seed % 99999) + 1);
    firstMoveDone = false;
    setFlow('playing');
  });

  langBtn.addEventListener('click', () => {
    I.set(I.other());
    renderUI();
    drawScene();
  });

  document.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (e.key === 'Tab' && flowState === 'paused') {
      const items = [resumeBtn, pauseResetBtn];
      const idx = items.indexOf(document.activeElement);
      e.preventDefault();
      const nextIdx = e.shiftKey
        ? (idx <= 0 ? items.length - 1 : idx - 1)
        : (idx === -1 || idx >= items.length - 1 ? 0 : idx + 1);
      items[nextIdx].focus({ preventScroll: true });
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && flowState === 'ready') {
      e.preventDefault();
      if (SND) SND.unlock();
      setFlow('playing');
    } else if (e.key === 'Escape' && (flowState === 'playing' || flowState === 'paused')) {
      e.preventDefault();
      setFlow(flowState === 'playing' ? 'paused' : 'playing');
    } else if ((e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') && (flowState === 'paused' || flowState === 'ended')) {
      e.preventDefault();
      resetToReady();
    }
  });

  window.addEventListener('resize', () => {
    layoutDirty = true;
    renderUI();
    drawScene();
  });

  const initSeed = Number(params.get('seed')) || 1;
  rawReset(initSeed);
  window.__GA__ = K.api;
  setFlow('ready');
  drawScene();

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;
    if (reducedMotion()) {
      flashTimer = 0;
    } else if (flowState === 'playing' || flowState === 'ended') {
      // Freeze motion only in ready and paused; keep airflow alive in playing and ended (A8 & U27).
      animTime += dt;
      if (flashTimer > 0) flashTimer = Math.max(0, flashTimer - dt);
    }
    if (layoutDirty) {
      layoutDirty = false;
      renderUI();
    }
    drawScene();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
