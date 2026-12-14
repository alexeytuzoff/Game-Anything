# Воздушный контур / Airway Circuit (`games/ventnet`)

> **Предупреждение:** Учебная модель — не для проектирования или безопасностной проверки.
> **Disclaimer:** Educational model — not for engineering design or safety verification.

Operate a simplified steady-state underground mine ventilation district across a 6–8 tick shift
(four beats: `split`, `shortcircuit`, `fanpoint`, `shift`). Three parallel working airways
(`W1`, `W2`, `W3`) share intake `I0` (`N0 → N1`) and return `E0` (`N2 → N3`) with a crosscut
stopping (`B4`) and a 3-step exhausting main fan (`F0`). Flow obeys node conservation
($\sum Q_i + Q_4 = Q_{\text{tot}}$), Atkinson's quadratic resistance law ($h = R|Q|Q$), and a
monotonic fan curve $H_f(Q_{\text{tot}}) = H_{0,s} - k_f Q_{\text{tot}}^2$ in SI units
(`m³/s`, `Pa`, `N·s²/m⁸`, `kW` air power without fan efficiency $\eta$).

| Setting | Value |
| --- | --- |
| Capability | `ventilation-network-balancing` |
| Scenario | `solo` |
| Difficulty 1 | 6 ticks, integrity 8, 30 moves, limits $H_{\max} = 980\text{ Pa}$ / $P_{\max} = 46\text{ kW}$, wider target bands, 1 stopping breach, mild disturbance |
| Difficulty 2 (default) | 8 ticks, integrity 5, 26 moves, limits $H_{\max} = 920\text{ Pa}$ / $P_{\max} = 42\text{ kW}$, standard target bands, 1 stopping breach, moderate disturbance |
| Difficulty 3 | 8 ticks, integrity 3, 20 moves, limits $H_{\max} = 850\text{ Pa}$ / $P_{\max} = 38.5\text{ kW}$, tight target bands, 2 stopping breaches, stronger disturbance |
| Train | `100000–199999` |
| Held out | `400000–499999` |
| Showcase | `700000–709999` |
| Public input | `tick`, `ticks`, `beat`, `movesLeft`, `integrity`, `fanStep`, `qTot`, `hFan`, `hMax`, `pAir`, `pMax`, `dpPar`, `rEq`, `stoppingSealed`, `qBypass`, and per-branch (`w1`, `w2`, `w3`) `regNotch`, `rTotal`, `rDist`, `q`, `qMin`, `qMax`, `state`. Future shift disturbances and future breach ticks are hidden. |
| Actions | `reg-{w1,w2,w3}-{down,up}` adjust 4-notch regulator windows (`100%`, `75%`, `50%`, `25%`); `seal-b4` close breached crosscut stopping; `fan-{up,down}` change fan speed step (`1..3`); `commit` evaluate and advance shift tick (`idle: true`). |
| Reward and verifier | Success is completing all shift ticks with `integrity > 0` (`won`). Score awards +10 per stable tick plus remaining integrity bonus and deducts penalties for out-of-band faces, open stopping, or depression/air-power overload. Metrics: `stableTicks`, `integrity`, `peakPower`, `peakDepression`. |

Baseline policies:
- `informed` (`agents/informed.mjs`): rule-aware planner that seals `B4` immediately and computes the minimal-move regulator + fan configuration using only public observations and Atkinson's equations while respecting the free-split principle.
- `random`: uniform over legal actions.
- `idle`: always executes `commit`.

Leak check: `rules.env.counterfactual` mutates `_rng`, `seed`, future resistance disturbances (`tick > S.tick`), and future phase target bands while preserving the current shift observation and legal mask.

```sh
node harness/cli/ga.mjs verify games/ventnet --only env,determinism
node harness/cli/ga.mjs arena games/ventnet --split heldout --n 48 --difficulty 1 --policies informed,random
node harness/cli/ga.mjs arena games/ventnet --split heldout --n 48 --difficulty 2 --policies informed,random
node harness/cli/ga.mjs arena games/ventnet --split heldout --n 48 --difficulty 3 --policies informed,random
```
