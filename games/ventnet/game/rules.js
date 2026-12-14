// Воздушный контур / Airway Circuit — pure deterministic ventilation network rules.
// Simplified steady-state incompressible Atkinson model in SI units (m^3/s, Pa, N*s^2/m^8, kW).
// Educational model — not for engineering design or safety verification.
(() => {
  const R_IN = 0.08;
  const R_OUT = 0.10;
  const R_BYPASS = 0.12;
  const K_FAN = 0.18;
  const H0_STEPS = [650, 1050, 1550];
  const REG_DR = [0, 0.35, 1.05, 2.40];
  const REG_PCT = [100, 75, 50, 25];
  const WORK_IDS = ['w1', 'w2', 'w3'];

  // Live causal-intervention parameters for ground-truth rule verification (reset to stock on every reset).
  const STOCK_PARAMS = {
    K1: { regEffect: 1 },
    K2: { sealEffect: 1 },
    K3: { fanStepGain: 1 },
    K4: { distEffect: 1 },
  };
  let liveParams = JSON.parse(JSON.stringify(STOCK_PARAMS));

  function resetLiveParams() {
    liveParams = JSON.parse(JSON.stringify(STOCK_PARAMS));
  }

  const r1 = (x) => Math.round(x * 10) / 10;
  const r2 = (x) => Math.round(x * 100) / 100;
  const r3 = (x) => Math.round(x * 1000) / 1000;

  const TIER_SPECS = {
    1: {
      ticks: 8,
      integrity: 12,
      moves: 36,
      hMax: 990,
      pMax: 47,
      bandHalf: 4.5,
      distRange: [0.22, 0.40],
      beatPenaltyCap: { split: 1, shortcircuit: 1, fanpoint: 2, shift: 2 },
      beatMap: ['split', 'split', 'shortcircuit', 'shortcircuit', 'fanpoint', 'fanpoint', 'shift', 'shift'],
    },
    2: {
      ticks: 12,
      integrity: 9,
      moves: 34,
      hMax: 920,
      pMax: 42,
      bandHalf: 2.5,
      distRange: [0.55, 0.90],
      beatPenaltyCap: { split: 1, shortcircuit: 1, fanpoint: 1, shift: 9 },
      beatMap: [
        'split', 'split',
        'shortcircuit', 'shortcircuit', 'shortcircuit',
        'fanpoint', 'fanpoint', 'fanpoint',
        'shift', 'shift', 'shift', 'shift',
      ],
    },
    3: {
      ticks: 12,
      integrity: 6,
      moves: 28,
      hMax: 850,
      pMax: 38.5,
      bandHalf: 1.9,
      distRange: [0.75, 1.15],
      beatPenaltyCap: { split: 1, shortcircuit: 1, fanpoint: 1, shift: 6 },
      beatMap: [
        'split', 'split',
        'shortcircuit', 'shortcircuit', 'shortcircuit',
        'fanpoint', 'fanpoint', 'fanpoint',
        'shift', 'shift', 'shift', 'shift',
      ],
    },
  };

  function solveRaw(branches, b4Sealed, fanStep, params = liveParams) {
    const regScale = params.K1.regEffect;
    const fanGain = params.K3.fanStepGain;
    let invSqrtSum = 0;
    const rTotals = {};
    for (const id of WORK_IDS) {
      const b = branches[id];
      const rt = b.rBase + REG_DR[b.regNotch] * regScale + b.rDist;
      rTotals[id] = rt;
      invSqrtSum += 1 / Math.sqrt(rt);
    }
    if (!b4Sealed) invSqrtSum += 1 / Math.sqrt(R_BYPASS);
    const rPar = 1 / (invSqrtSum * invSqrtSum);
    const rEq = R_IN + rPar + R_OUT;
    const baseH0 = H0_STEPS[1];
    const targetH0 = H0_STEPS[fanStep - 1];
    const h0 = baseH0 + (targetH0 - baseH0) * fanGain;
    const qTot = Math.sqrt(h0 / (rEq + K_FAN));
    const hFan = rEq * qTot * qTot;
    const pAir = (hFan * qTot) / 1000;
    const dpIn = R_IN * qTot * qTot;
    const dpPar = rPar * qTot * qTot;
    const dpOut = R_OUT * qTot * qTot;
    const flows = {};
    for (const id of WORK_IDS) flows[id] = Math.sqrt(dpPar / rTotals[id]);
    const qBypass = b4Sealed ? 0 : Math.sqrt(dpPar / R_BYPASS);
    return { rTotals, rPar, rEq, h0, qTot, hFan, pAir, dpIn, dpPar, dpOut, flows, qBypass };
  }

  function faceState(q, min, max) {
    if (q < min - 1e-6) return 'low';
    if (q > max + 1e-6) return 'high';
    return 'ok';
  }

  function solveNetwork(S) {
    const sol = solveRaw(S.branches, S.branches.b4.sealed, S.fanStep);
    S.rPar = r3(sol.rPar);
    S.rEq = r3(sol.rEq);
    S.hFan = r1(sol.hFan);
    S.pAir = r2(sol.pAir);
    S.dpIn = r1(sol.dpIn);
    S.dpPar = r1(sol.dpPar);
    S.dpOut = r1(sol.dpOut);
    S.nodes = {
      n0: 0,
      n1: r1(-sol.dpIn),
      n2: r1(-(sol.dpIn + sol.dpPar)),
      n3: r1(-sol.hFan),
    };
    for (const id of WORK_IDS) {
      const b = S.branches[id];
      const tgt = S.targets[id];
      b.rTotal = r3(sol.rTotals[id]);
      b.state = faceState(sol.flows[id], tgt.min, tgt.max);
    }
    S.branches.b4.rTotal = S.branches.b4.sealed ? 9999 : R_BYPASS;
    const q1 = Math.round(sol.flows.w1 * 1000) / 1000;
    const q2 = Math.round(sol.flows.w2 * 1000) / 1000;
    const q3 = Math.round(sol.flows.w3 * 1000) / 1000;
    const q4 = S.branches.b4.sealed ? 0 : Math.round(sol.qBypass * 1000) / 1000;
    S.branches.w1.q = q1;
    S.branches.w2.q = q2;
    S.branches.w3.q = q3;
    S.branches.b4.q = q4;
    S.qTot = Math.round((q1 + q2 + q3 + q4) * 1000) / 1000;
    S.overloaded = S.hFan > S.hMax + 1e-6 || S.pAir > S.pMax + 1e-6;
    S.allOk = WORK_IDS.every((id) => S.branches[id].state === 'ok') && S.branches.b4.sealed && !S.overloaded;
  }

  function currentBeat(S) {
    const idx = Math.min(S.tick, S.beatMap.length - 1);
    return S.beatMap[idx] || 'shift';
  }

  function previewPenalty(S) {
    const beat = currentBeat(S);
    const cap = (S.beatPenaltyCap && S.beatPenaltyCap[beat]) || 2;
    let raw = 0;
    let cause = null;
    if (!S.branches.b4.sealed) {
      raw += 2;
      cause = 'breach';
    }
    if (S.overloaded) {
      raw += 3;
      cause = cause || 'overload';
    }
    let badFaces = 0;
    for (const wid of WORK_IDS) {
      if (S.branches[wid].state !== 'ok') badFaces += 1;
    }
    if (badFaces > 0) {
      raw += badFaces * (beat === 'shift' ? 2 : 1);
      cause = cause || 'starvation';
    }
    let effCap = cap;
    if (beat === 'shortcircuit' && S.overloaded && !S.branches.b4.sealed) effCap = Math.max(cap, 2);
    else if (beat === 'fanpoint' && (S.overloaded || !S.branches.b4.sealed)) effCap = Math.max(cap, 2);
    const penalty = raw === 0 ? 0 : Math.min(raw, effCap);
    return { penalty, cause, badFaces };
  }

  function deficitScore(S) {
    let err = 0;
    for (const id of WORK_IDS) {
      const b = S.branches[id];
      const t = S.targets[id];
      if (b.q < t.min) err += (t.min - b.q);
      else if (b.q > t.max) err += (b.q - t.max);
    }
    if (!S.branches.b4.sealed) err += 15;
    if (S.hFan > S.hMax) err += (S.hFan - S.hMax) * 0.05;
    if (S.pAir > S.pMax) err += (S.pAir - S.pMax) * 1.5;
    return err;
  }

  function bandFrom(sol, half, tightW3 = 0.45) {
    return {
      w1: { min: r1(Math.max(7.5, sol.flows.w1 - half)), max: r1(sol.flows.w1 + half + 1.2) },
      w2: { min: r1(Math.max(9.0, sol.flows.w2 - half)), max: r1(sol.flows.w2 + half + 1.2) },
      w3: { min: r1(Math.max(9.5, sol.flows.w3 - half * tightW3)), max: r1(sol.flows.w3 + half + 1.4) },
    };
  }

  function makeSpec(difficulty, random, deterministicSeed) {
    const d = TIER_SPECS[difficulty] ? difficulty : 2;
    const cfg = TIER_SPECS[d];
    const jitter = (lo, hi) => lo + random() * (hi - lo);

    const canonical = deterministicSeed === 1 && d === 2;
    const baseR = canonical
      ? { w1: 0.25, w2: 0.60, w3: 1.40 }
      : {
          w1: r2(jitter(0.22, 0.30)),
          w2: r2(jitter(0.55, 0.72)),
          w3: r2(jitter(1.25, 1.55)),
        };

    const half = cfg.bandHalf;
    const refA = solveRaw(
      { w1: { rBase: baseR.w1, regNotch: 2, rDist: 0 }, w2: { rBase: baseR.w2, regNotch: 0, rDist: 0 }, w3: { rBase: baseR.w3, regNotch: 0, rDist: 0 } },
      true, 2, STOCK_PARAMS
    );
    const targetsA = canonical
      ? { w1: { min: 12.0, max: 18.0 }, w2: { min: 14.0, max: 21.0 }, w3: { min: 12.5, max: 18.0 } }
      : bandFrom(refA, half, 0.45);

    const refB = solveRaw(
      { w1: { rBase: baseR.w1, regNotch: 2, rDist: 0 }, w2: { rBase: baseR.w2, regNotch: 1, rDist: 0 }, w3: { rBase: baseR.w3, regNotch: 0, rDist: 0 } },
      true, 2, STOCK_PARAMS
    );
    const targetsB = bandFrom(refB, half * 0.92, 0.40);

    const refB2 = solveRaw(
      { w1: { rBase: baseR.w1, regNotch: 1, rDist: 0 }, w2: { rBase: baseR.w2, regNotch: 0, rDist: 0 }, w3: { rBase: baseR.w3, regNotch: 0, rDist: 0 } },
      true, 1, STOCK_PARAMS
    );
    const targetsB2 = bandFrom(refB2, half * 0.95, 0.45);

    const distBranch1 = canonical ? 'w2' : (random() < 0.7 ? 'w2' : 'w1');
    const distAmount1 = canonical ? 0.70 : r2(jitter(cfg.distRange[0], cfg.distRange[1]));
    const refC = solveRaw(
      {
        w1: { rBase: baseR.w1, regNotch: distBranch1 === 'w1' ? 0 : 2, rDist: distBranch1 === 'w1' ? distAmount1 : 0 },
        w2: { rBase: baseR.w2, regNotch: distBranch1 === 'w2' ? 0 : 1, rDist: distBranch1 === 'w2' ? distAmount1 : 0 },
        w3: { rBase: baseR.w3, regNotch: 0, rDist: 0 },
      },
      true, 2, STOCK_PARAMS
    );
    const targetsC = bandFrom(refC, half * 0.95, 0.42);

    const distBranch2 = distBranch1 === 'w2' ? 'w1' : 'w2';
    const distAmount2 = canonical ? 0.55 : r2(jitter(cfg.distRange[0] * 0.85, cfg.distRange[1] * 0.95));
    const refD = solveRaw(
      {
        w1: { rBase: baseR.w1, regNotch: distBranch2 === 'w1' ? 1 : 2, rDist: distBranch2 === 'w1' ? distAmount2 : 0 },
        w2: { rBase: baseR.w2, regNotch: distBranch2 === 'w2' ? 0 : 1, rDist: distBranch2 === 'w2' ? distAmount2 : 0 },
        w3: { rBase: baseR.w3, regNotch: 0, rDist: 0 },
      },
      true, 2, STOCK_PARAMS
    );
    const targetsD = bandFrom(refD, half * 0.95, 0.42);

    const events = d === 1
      ? [
          { tick: 2, kind: 'breach' },
          { tick: 4, kind: 'fanpoint', preset: 'B' },
          { tick: 6, kind: 'disturbance', branch: distBranch1, amount: distAmount1, preset: 'C' },
        ]
      : [
          { tick: 2, kind: 'breach' },
          { tick: 4, kind: 'fanpoint', preset: 'B' },
          { tick: 5, kind: 'fanpoint', preset: 'B2' },
          { tick: 7, kind: 'fanpoint', preset: 'B' },
          { tick: 8, kind: 'disturbance', branch: distBranch1, amount: distAmount1, preset: 'C' },
          { tick: 9, kind: 'breach' },
          { tick: 10, kind: 'disturbance', branch: distBranch2, amount: distAmount2, preset: 'D' },
        ];

    return {
      difficulty: d,
      ticks: cfg.ticks,
      integrity: cfg.integrity,
      moves: cfg.moves,
      hMax: cfg.hMax,
      pMax: cfg.pMax,
      beatPenaltyCap: { ...cfg.beatPenaltyCap },
      beatMap: cfg.beatMap.slice(),
      baseR,
      initFanStep: 2,
      initNotches: { w1: 0, w2: 0, w3: 0 },
      targetsA,
      targetsB,
      targetsB2,
      targetsC,
      targetsD,
      events,
    };
  }

  function cloneTargets(t) {
    return {
      w1: { min: t.w1.min, max: t.w1.max },
      w2: { min: t.w2.min, max: t.w2.max },
      w3: { min: t.w3.min, max: t.w3.max },
    };
  }

  function build(S, spec) {
    resetLiveParams();
    S.difficulty = spec.difficulty;
    S.ticks = spec.ticks;
    S.tick = 0;
    S.status = 'playing';
    S.cause = null;
    S.integrity = spec.integrity;
    S.integrityMax = spec.integrity;
    S.movesLeft = spec.moves;
    S.movesMax = spec.moves;
    S.hMax = spec.hMax;
    S.pMax = spec.pMax;
    S.beatPenaltyCap = { ...spec.beatPenaltyCap };
    S.beatMap = spec.beatMap.slice();
    S.fanStep = spec.initFanStep;
    S.score = 0;
    S.stableTicks = 0;
    S.peakPower = 0;
    S.peakDepression = 0;
    S.events = [];
    S.coach = 'start';
    S.disturbance = null;
    S.schedule = spec.events.map((ev) => ({ ...ev }));
    S.phaseTargets = {
      A: cloneTargets(spec.targetsA),
      B: cloneTargets(spec.targetsB),
      B2: cloneTargets(spec.targetsB2),
      C: cloneTargets(spec.targetsC),
      D: cloneTargets(spec.targetsD),
    };
    S.targets = cloneTargets(spec.targetsA);
    S.branches = {
      w1: { id: 'w1', rBase: spec.baseR.w1, regNotch: spec.initNotches.w1, rDist: 0, rTotal: 0, q: 0, state: 'ok' },
      w2: { id: 'w2', rBase: spec.baseR.w2, regNotch: spec.initNotches.w2, rDist: 0, rTotal: 0, q: 0, state: 'ok' },
      w3: { id: 'w3', rBase: spec.baseR.w3, regNotch: spec.initNotches.w3, rDist: 0, rTotal: 0, q: 0, state: 'ok' },
      b4: { id: 'b4', sealed: true, rTotal: 9999, q: 0 },
    };
    solveNetwork(S);
    S.initialW1Q = S.branches.w1.q;
    S.initialW3Q = S.branches.w3.q;
    S.initialREq = S.rEq;
    S.initialQTot = S.qTot;
    S.initialHFan = S.hFan;
  }

  function freeSplitId(S) {
    let best = 'w3';
    let bestR = -1;
    for (const id of WORK_IDS) {
      const b = S.branches[id];
      const base = b.rBase + b.rDist;
      if (base > bestR) { bestR = base; best = id; }
    }
    return best;
  }

  function applyScheduledForTick(S) {
    for (const ev of S.schedule) {
      if (ev.tick !== S.tick) continue;
      if (ev.kind === 'breach') {
        S.branches.b4.sealed = false;
        S.events.push({ kind: 'breach' });
        S.coach = 'breach';
      } else if (ev.kind === 'fanpoint') {
        S.targets = cloneTargets(S.phaseTargets[ev.preset || 'B']);
        S.events.push({ kind: 'fanpoint', preset: ev.preset || 'B' });
        S.coach = ev.preset === 'B2' ? 'fanEco' : 'fanpoint';
      } else if (ev.kind === 'disturbance') {
        for (const wid of WORK_IDS) S.branches[wid].rDist = 0;
        const amt = r2(ev.amount * liveParams.K4.distEffect);
        S.branches[ev.branch].rDist = amt;
        S.targets = cloneTargets(S.phaseTargets[ev.preset || 'C']);
        S.disturbance = amt > 0 ? { branch: ev.branch, amount: amt } : null;
        S.events.push({ kind: 'disturbance', branch: ev.branch, amount: amt });
        S.coach = 'disturbance';
      }
    }
  }

  function simulateAction(S, actionId) {
    const copy = JSON.parse(JSON.stringify(S));
    if (actionId === 'seal-b4') {
      if (liveParams.K2.sealEffect) copy.branches.b4.sealed = true;
    } else if (actionId === 'fan-up') {
      copy.fanStep = Math.min(3, copy.fanStep + 1);
    } else if (actionId === 'fan-down') {
      copy.fanStep = Math.max(1, copy.fanStep - 1);
    } else if (actionId.startsWith('reg-')) {
      const [, bid, dir] = actionId.split('-');
      copy.branches[bid].regNotch += dir === 'down' ? 1 : -1;
    }
    solveNetwork(copy);
    return copy;
  }

  window.GAME_RULES = {
    init(seed, tools) {
      const S = {};
      build(S, makeSpec(2, tools.rand, seed));
      return S;
    },

    actions(S) {
      const acts = [];
      if (S.movesLeft > 0) {
        for (const id of WORK_IDS) {
          const b = S.branches[id];
          if (b.regNotch < REG_DR.length - 1) acts.push({ id: `reg-${id}-down`, type: 'reg-down', target: id });
          if (b.regNotch > 0) acts.push({ id: `reg-${id}-up`, type: 'reg-up', target: id });
        }
        if (!S.branches.b4.sealed) {
          acts.push({ id: 'seal-b4', type: 'seal', target: 'b4' });
        }
        if (S.fanStep < 3) acts.push({ id: 'fan-up', type: 'fan', target: 'f0' });
        if (S.fanStep > 1) acts.push({ id: 'fan-down', type: 'fan', target: 'f0' });
      }
      acts.push({ id: 'commit', idle: true, type: 'commit' });
      return acts;
    },

    apply(S, action, tools) {
      S.events = [];
      const id = action.id;
      if (id === 'commit') {
        const { penalty, cause, badFaces } = previewPenalty(S);
        if (!S.branches.b4.sealed) S.events.push({ kind: 'breach-penalty', qBypass: S.branches.b4.q });
        if (S.overloaded) S.events.push({ kind: 'overload', hFan: S.hFan, pAir: S.pAir });
        if (badFaces > 0) S.events.push({ kind: 'imbalance', count: badFaces });

        S.peakPower = Math.max(S.peakPower, S.pAir);
        S.peakDepression = Math.max(S.peakDepression, S.hFan);

        if (penalty === 0) {
          S.stableTicks += 1;
          S.score += 10;
          S.events.push({ kind: 'stable', tick: S.tick });
          S.coach = 'stable';
        } else {
          S.integrity = Math.max(0, S.integrity - penalty);
          S.score = Math.max(0, S.score - penalty * 2);
          S.coach = cause || 'imbalance';
        }

        if (S.integrity <= 0) {
          S.status = 'lost';
          S.cause = cause || 'starvation';
          S.events.push({ kind: 'lost', cause: S.cause });
          S.coach = 'lost';
        } else if (S.tick + 1 >= S.ticks) {
          S.tick += 1;
          S.status = 'won';
          S.cause = null;
          S.score += S.integrity * 4;
          S.events.push({ kind: 'won', score: S.score });
          S.coach = 'won';
        } else {
          S.tick += 1;
          applyScheduledForTick(S);
          solveNetwork(S);
        }
        tools.log(`commit tick=${S.tick} integrity=${S.integrity} status=${S.status}`, 'tick');
        return;
      }

      S.movesLeft = Math.max(0, S.movesLeft - 1);
      if (id === 'seal-b4') {
        if (liveParams.K2.sealEffect) S.branches.b4.sealed = true;
        S.events.push({ kind: 'sealed' });
        S.coach = 'sealed';
      } else if (id === 'fan-up') {
        S.fanStep = Math.min(3, S.fanStep + 1);
        S.events.push({ kind: 'fan', step: S.fanStep });
        S.coach = 'fanUp';
      } else if (id === 'fan-down') {
        S.fanStep = Math.max(1, S.fanStep - 1);
        S.events.push({ kind: 'fan', step: S.fanStep });
        S.coach = 'fanDown';
      } else if (id.startsWith('reg-')) {
        const [, bid, dir] = id.split('-');
        const b = S.branches[bid];
        b.regNotch = dir === 'down' ? Math.min(REG_DR.length - 1, b.regNotch + 1) : Math.max(0, b.regNotch - 1);
        S.events.push({ kind: 'reg', branch: bid, notch: b.regNotch, pct: REG_PCT[b.regNotch] });
        S.coach = dir === 'down' ? (bid === freeSplitId(S) ? 'warnFreeSplit' : 'regClosed') : 'regOpened';
      }
      solveNetwork(S);
      if (S.overloaded) S.coach = 'overloadWarn';
      else if (S.allOk) S.coach = 'readyCommit';
    },

    status(S) {
      return S.status;
    },

    progress(S) {
      if (S.status === 'lost') return 0;
      if (S.status === 'won') return 1;
      const tickPart = (S.tick / S.ticks) * 0.72;
      const intPart = (S.integrity / S.integrityMax) * 0.22;
      const okPart = S.allOk ? 0.05 : 0;
      return Math.max(0, Math.min(0.99, tickPart + intPart + okPart));
    },

    tags(S, action) {
      const id = action.id;
      const out = [];
      const hasDist = WORK_IDS.some((w) => S.branches[w].rDist > 0);
      const fs = freeSplitId(S);

      if (!S.branches.b4.sealed) {
        if (id === 'seal-b4') out.push('K2:follow');
        else if (id === 'fan-up' || id === 'commit') out.push('K2:violate');
      }

      if (id.startsWith('reg-')) {
        const [, bid, dir] = id.split('-');
        const before = deficitScore(S);
        const afterState = simulateAction(S, id);
        const after = deficitScore(afterState);
        if (S.branches.b4.sealed) {
          out.push(after < before - 0.05 ? 'K1:follow' : 'K1:violate');
        }
        if (bid === fs && dir === 'down') out.push('K3:violate');
        else if (bid === fs && dir === 'up') out.push('K3:follow');
        if (hasDist) out.push(after < before - 0.05 && !afterState.overloaded ? 'K4:follow' : 'K4:violate');
      } else if (id === 'fan-up' || id === 'fan-down') {
        const before = deficitScore(S);
        const afterState = simulateAction(S, id);
        const after = deficitScore(afterState);
        if (afterState.overloaded) out.push('K3:violate');
        else if (after < before - 0.05) out.push('K3:follow');
        else out.push('K3:violate');
        if (hasDist) out.push(!afterState.overloaded && after < before - 0.05 ? 'K4:follow' : 'K4:violate');
      } else if (id === 'commit') {
        if (hasDist) out.push(S.allOk ? 'K4:follow' : 'K4:violate');
        else if (S.branches.b4.sealed) out.push(S.allOk ? 'K1:follow' : 'K1:violate');
      }
      return [...new Set(out)];
    },

    phase(S) {
      return currentBeat(S);
    },

    structureParameters() {
      return JSON.parse(JSON.stringify(liveParams));
    },

    setStructureParameter(ruleId, key, value) {
      if (!liveParams[ruleId] || !Object.hasOwn(liveParams[ruleId], key)) {
        throw new Error(`Unknown rule parameter ${ruleId}.${key}`);
      }
      liveParams[ruleId][key] = value;
    },

    calc: {
      R_IN, R_OUT, R_BYPASS, K_FAN, H0_STEPS, REG_DR, REG_PCT, WORK_IDS,
      solveRaw, simulateAction, freeSplitId, previewPenalty,
    },

    env: {
      observe(S) {
        return {
          tick: S.tick,
          ticks: S.ticks,
          beat: currentBeat(S),
          movesLeft: S.movesLeft,
          integrity: S.integrity,
          fanStep: S.fanStep,
          qTot: S.qTot,
          hFan: S.hFan,
          hMax: S.hMax,
          pAir: S.pAir,
          pMax: S.pMax,
          dpPar: S.dpPar,
          rEq: S.rEq,
          stoppingSealed: S.branches.b4.sealed,
          qBypass: S.branches.b4.q,
          branches: WORK_IDS.map((id) => {
            const b = S.branches[id];
            const t = S.targets[id];
            return {
              id,
              regNotch: b.regNotch,
              rTotal: b.rTotal,
              rDist: b.rDist,
              q: b.q,
              qMin: t.min,
              qMax: t.max,
              state: b.state,
            };
          }),
        };
      },

      task({ difficulty, seed }, random) {
        return makeSpec(difficulty, random, seed);
      },

      setup(S, { spec }) {
        build(S, spec);
      },

      verify(S) {
        const outcome = S.status;
        return {
          success: outcome === 'won',
          outcome,
          score: S.score,
          metrics: {
            stableTicks: S.stableTicks,
            integrity: S.integrity,
            peakPower: S.peakPower,
            peakDepression: S.peakDepression,
          },
        };
      },

      counterfactual(S) {
        const variants = [
          { ...S, _rng: (S._rng ^ 1) >>> 0 },
          { ...S, seed: (S.seed ^ 1) >>> 0 },
          {
            ...S,
            schedule: S.schedule.map((ev) =>
              ev.tick > S.tick && ev.kind === 'disturbance'
                ? { ...ev, amount: r2(ev.amount + 0.15), branch: ev.branch === 'w2' ? 'w1' : 'w2' }
                : ev
            ),
          },
          {
            ...S,
            phaseTargets: {
              ...S.phaseTargets,
              C: {
                w1: { min: S.phaseTargets.C.w1.min + 0.5, max: S.phaseTargets.C.w1.max + 0.5 },
                w2: { ...S.phaseTargets.C.w2 },
                w3: { ...S.phaseTargets.C.w3 },
              },
            },
          },
        ];
        const orig = JSON.stringify(S);
        return variants.filter((v) => JSON.stringify(v) !== orig);
      },
    },
  };
})();
