// Rule-aware baseline agent for games/ventnet.
// Reads only the public observation and legal actions; solves the simplified Atkinson
// steady-state network to pick the best regulator/stopping/fan move before committing.
const R_IN = 0.08;
const R_OUT = 0.10;
const R_BYPASS = 0.12;
const K_FAN = 0.18;
const H0_STEPS = [650, 1050, 1550];
const REG_DR = [0, 0.35, 1.05, 2.40];

function solve(branches, sealed, fanStep) {
  let inv = 0;
  const rT = branches.map((b) => {
    const r = b.rBase + REG_DR[b.regNotch] + b.rDist;
    inv += 1 / Math.sqrt(r);
    return r;
  });
  if (!sealed) inv += 1 / Math.sqrt(R_BYPASS);
  const rPar = 1 / (inv * inv);
  const rEq = R_IN + rPar + R_OUT;
  const h0 = H0_STEPS[fanStep - 1];
  const qTot = Math.sqrt(h0 / (rEq + K_FAN));
  const hFan = rEq * qTot * qTot;
  const pAir = (hFan * qTot) / 1000;
  const dpPar = rPar * qTot * qTot;
  const qs = rT.map((r) => Math.sqrt(dpPar / r));
  return { qs, hFan, pAir, rEq };
}

function penaltyOf(sol, branches, sealed, hMax, pMax) {
  let err = 0;
  branches.forEach((b, i) => {
    const q = sol.qs[i];
    if (q < b.qMin) err += (b.qMin - q) * 3;
    else if (q > b.qMax) err += (q - b.qMax) * 2.5;
  });
  if (!sealed) err += 60;
  if (sol.hFan > hMax) err += (sol.hFan - hMax) * 0.25 + 30;
  if (sol.pAir > pMax) err += (sol.pAir - pMax) * 6 + 30;
  return err;
}

function isPerfect(sol, branches, sealed, hMax, pMax) {
  if (!sealed || sol.hFan > hMax + 1e-6 || sol.pAir > pMax + 1e-6) return false;
  return branches.every((b, i) => sol.qs[i] >= b.qMin - 1e-6 && sol.qs[i] <= b.qMax + 1e-6);
}

export function act({ observation: o, legal }) {
  const ids = new Set(legal.map((a) => a.id));
  // 1. Always seal a breached crosscut stopping first (K2).
  if (!o.stoppingSealed && ids.has('seal-b4')) return 'seal-b4';

  const baseBranches = o.branches.map((b) => ({
    id: b.id,
    rBase: Math.max(0.05, b.rTotal - REG_DR[b.regNotch] - b.rDist),
    regNotch: b.regNotch,
    rDist: b.rDist,
    qMin: b.qMin,
    qMax: b.qMax,
  }));

  const curSol = solve(baseBranches, o.stoppingSealed, o.fanStep);
  if (isPerfect(curSol, baseBranches, o.stoppingSealed, o.hMax, o.pMax)) {
    return 'commit';
  }

  // 2. Find optimal target state (notches + fanStep) with minimum moves from current state,
  // preferring keeping the highest-resistance branch open (free-split principle, K3).
  let bestTarget = null;
  for (let fs = 1; fs <= 3; fs++) {
    for (let n0 = 0; n0 <= 3; n0++) {
      for (let n1 = 0; n1 <= 3; n1++) {
        for (let n2 = 0; n2 <= 3; n2++) {
          const trial = [
            { ...baseBranches[0], regNotch: n0 },
            { ...baseBranches[1], regNotch: n1 },
            { ...baseBranches[2], regNotch: n2 },
          ];
          const sol = solve(trial, true, fs);
          const ok = isPerfect(sol, trial, true, o.hMax, o.pMax);
          const pen = penaltyOf(sol, trial, true, o.hMax, o.pMax);
          const dist = Math.abs(fs - o.fanStep)
            + Math.abs(n0 - baseBranches[0].regNotch)
            + Math.abs(n1 - baseBranches[1].regNotch)
            + Math.abs(n2 - baseBranches[2].regNotch);
          // Tie-break: perfect > lower penalty > fewer moves > lower free-split notch > lower air power
          const key = (ok ? 0 : 10000) + pen * 10 + dist * 2 + n2 * 0.5 + sol.pAir * 0.01;
          if (!bestTarget || key < bestTarget.key) {
            bestTarget = { key, fs, notches: [n0, n1, n2], dist, pen };
          }
        }
      }
    }
  }

  if (!bestTarget || bestTarget.dist === 0 || o.movesLeft <= 0) return 'commit';

  // Take one legal step toward bestTarget (preferring opening free split or throttling excess first).
  const candidates = [];
  if (bestTarget.notches[2] < baseBranches[2].regNotch && ids.has('reg-w3-up')) candidates.push('reg-w3-up');
  for (let i = 0; i < 3; i++) {
    const id = baseBranches[i].id;
    if (bestTarget.notches[i] > baseBranches[i].regNotch && ids.has(`reg-${id}-down`)) candidates.push(`reg-${id}-down`);
    if (bestTarget.notches[i] < baseBranches[i].regNotch && ids.has(`reg-${id}-up`)) candidates.push(`reg-${id}-up`);
  }
  if (bestTarget.fs < o.fanStep && ids.has('fan-down')) candidates.push('fan-down');
  if (bestTarget.fs > o.fanStep && ids.has('fan-up')) candidates.push('fan-up');

  return candidates[0] || 'commit';
}
