import type { QualityPreset, RunScoreSummary, ScenarioDef } from '../types.ts';
import { SCENARIOS } from '../core/scenarios.ts';
import { getAllScenarioBests } from './storage.ts';
import type { UserPreferences } from './storage.ts';

export interface MenuCallbacks {
  onSelectPreviewScenario: (scenario: ScenarioDef) => void;
  onStartScenario: (scenario: ScenarioDef) => void;
  onResume: () => void;
  onRestart: () => void;
  onExitToMenu: () => void;
  onChangeQuality: (q: QualityPreset) => void;
  onChangeVolume: (v: number) => void;
}

export class MenusUI {
  readonly root: HTMLElement;
  private titleOverlay!: HTMLElement;
  private pauseOverlay!: HTMLElement;
  private debriefOverlay!: HTMLElement;
  private prefs: UserPreferences;
  private readonly cb: MenuCallbacks;
  private selectedScenario: ScenarioDef = SCENARIOS[0];

  constructor(prefs: UserPreferences, cb: MenuCallbacks) {
    this.prefs = prefs;
    this.cb = cb;
    this.root = document.createElement('div');
    this.root.className = 'menus-root';
    this.buildOverlays();
  }

  private buildOverlays(): void {
    this.titleOverlay = document.createElement('div');
    this.titleOverlay.className = 'overlay title-overlay';
    this.root.appendChild(this.titleOverlay);

    this.pauseOverlay = document.createElement('div');
    this.pauseOverlay.className = 'overlay modal-overlay hidden';
    this.root.appendChild(this.pauseOverlay);

    this.debriefOverlay = document.createElement('div');
    this.debriefOverlay.className = 'overlay modal-overlay hidden';
    this.root.appendChild(this.debriefOverlay);

    this.renderTitleScreen();
    this.renderPauseMenu();
  }

  renderTitleScreen(): void {
    const bests = getAllScenarioBests();
    const cardsHtml = SCENARIOS.map((sc) => {
      const best = bests[sc.id];
      const active = sc.id === this.selectedScenario.id ? 'selected' : '';
      return `
        <button type="button" class="scenario-card ${active}" data-scenario-id="${sc.id}">
          <div class="sc-head">
            <span class="sc-accent" style="background:${sc.accentColor}"></span>
            <div class="sc-titles">
              <strong>${sc.title}</strong>
              <span>${sc.subtitle}</span>
            </div>
            ${
              best
                ? `<span class="sc-grade grade-${best.bestGrade}">${best.bestGrade}<small>${best.bestScore}</small></span>`
                : `<span class="sc-diff">${sc.difficulty}</span>`
            }
          </div>
          <p class="sc-desc">${sc.description}</p>
          <div class="sc-meta">
            <span>${sc.durationLabel}</span>
            <span>Adhesion μ = ${sc.adhesion.toFixed(2)}</span>
          </div>
        </button>
      `;
    }).join('');

    this.titleOverlay.innerHTML = `
      <div class="title-shell">
        <header class="brand-header">
          <div class="brand-mark">
            <span class="swiss-bar"></span>
            <div>
              <h1>ALPENLINE</h1>
              <p class="brand-sub">GOTTHARD – SEEBLICK CORRIDOR · 11.2 KM ALPINE RAIL SIMULATOR</p>
            </div>
          </div>
          <div class="brand-specs">
            <span>Re 460 / IC-81 · 6.4 MW</span>
            <span>222 t · 120 Hz Physics</span>
            <span>ETCS · Westinghouse Air</span>
          </div>
        </header>

        <main class="scenario-panel">
          <div class="panel-heading">
            <span>SELECT SERVICE</span>
            <span class="panel-hint">Tap a timetable run · Mobile Touch & Desktop Ready</span>
          </div>
          <div class="scenario-grid">${cardsHtml}</div>
        </main>

        <footer class="title-footer">
          <button type="button" class="btn-primary btn-drive" id="menu-start-btn">
            <span>DEPART SERVICE</span>
            <small id="menu-start-sub">${this.selectedScenario.title} · ${this.selectedScenario.durationLabel}</small>
          </button>
          <div class="controls-strip">
            <span><strong>Touch:</strong> Left rail Power/Dyn · Right rail Air Brake · Drag sky to look</span>
            <span><strong>Keys:</strong> W/S Power · A/D Brake · Space Horn · O Doors · X Sand · F AWS · V Cam</span>
          </div>
        </footer>
      </div>
    `;

    this.titleOverlay.querySelectorAll<HTMLButtonElement>('.scenario-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.scenarioId;
        const found = SCENARIOS.find((s) => s.id === id);
        if (!found) return;
        this.selectedScenario = found;
        this.cb.onSelectPreviewScenario(found);
        this.renderTitleScreen();
      });
    });

    const startBtn = this.titleOverlay.querySelector('#menu-start-btn');
    startBtn?.addEventListener('click', () => {
      this.cb.onStartScenario(this.selectedScenario);
    });
  }

  private renderPauseMenu(): void {
    const qBtn = (q: QualityPreset, label: string) =>
      `<button type="button" class="seg-btn ${this.prefs.quality === q ? 'active' : ''}" data-quality="${q}">${label}</button>`;

    this.pauseOverlay.innerHTML = `
      <div class="modal-card pause-card">
        <div class="modal-head">
          <div>
            <span class="modal-kicker">SIMULATION PAUSED</span>
            <h2>Driver Console & Settings</h2>
          </div>
          <button type="button" class="btn-ghost" id="pause-close-btn">RESUME</button>
        </div>

        <div class="setting-group">
          <label>Graphics Quality (Adaptive Mobile DPR)</label>
          <div class="seg-control">
            ${qBtn('high', 'HIGH')}
            ${qBtn('medium', 'MEDIUM')}
            ${qBtn('eco', 'ECO 60FPS')}
          </div>
        </div>

        <div class="setting-group">
          <label for="pause-vol-slider">Master Audio Volume (<span id="pause-vol-pct">${Math.round(this.prefs.volume * 100)}%</span>)</label>
          <input type="range" id="pause-vol-slider" min="0" max="100" value="${Math.round(this.prefs.volume * 100)}" />
        </div>

        <div class="manual-box">
          <h3>Alpine Driver Quick Reference</h3>
          <ul>
            <li><strong>Westinghouse Air Brake:</strong> Brake Cylinder pressure lags behind Brake Pipe — start braking 350–500 m before stations and speed drops.</li>
            <li><strong>Dynamic Regen Brake:</strong> Pull the left lever below 0 (<code>D1–D3</code>) on the -2.6% descent to hold speed smoothly and recover kWh.</li>
            <li><strong>Wheelslip & Sand:</strong> In Rain or Snow, ease power if <code>SLIP</code> flashes and hold <code>SAND</code> (<code>X</code>) for instant grip.</li>
            <li><strong>AWS / PZB & Whistles:</strong> Acknowledge amber/red warnings (<code>F</code> or tap banner) and sound the Horn at <code>P</code> boards.</li>
            <li><strong>Stations:</strong> Stop near the blue <code>H</code> marker, tap <code>DOORS</code> (<code>O</code>) to board, then close doors to release traction lock.</li>
          </ul>
        </div>

        <div class="modal-actions">
          <button type="button" class="btn-primary" id="pause-resume-btn">RESUME DRIVE</button>
          <button type="button" class="btn-secondary" id="pause-restart-btn">RESTART SERVICE</button>
          <button type="button" class="btn-ghost" id="pause-exit-btn">TIMETABLE MENU</button>
        </div>
      </div>
    `;

    this.pauseOverlay.querySelector('#pause-close-btn')?.addEventListener('click', () => this.cb.onResume());
    this.pauseOverlay.querySelector('#pause-resume-btn')?.addEventListener('click', () => this.cb.onResume());
    this.pauseOverlay.querySelector('#pause-restart-btn')?.addEventListener('click', () => this.cb.onRestart());
    this.pauseOverlay.querySelector('#pause-exit-btn')?.addEventListener('click', () => this.cb.onExitToMenu());

    this.pauseOverlay.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = btn.dataset.quality as QualityPreset;
        this.prefs.quality = q;
        this.cb.onChangeQuality(q);
        this.renderPauseMenu();
      });
    });

    const slider = this.pauseOverlay.querySelector('#pause-vol-slider') as HTMLInputElement | null;
    const pct = this.pauseOverlay.querySelector('#pause-vol-pct');
    slider?.addEventListener('input', () => {
      const v = Number(slider.value) / 100;
      this.prefs.volume = v;
      if (pct) pct.textContent = `${slider.value}%`;
      this.cb.onChangeVolume(v);
    });
  }

  showTitle(): void {
    this.renderTitleScreen();
    this.titleOverlay.classList.remove('hidden');
    this.pauseOverlay.classList.add('hidden');
    this.debriefOverlay.classList.add('hidden');
  }

  hideAll(): void {
    this.titleOverlay.classList.add('hidden');
    this.pauseOverlay.classList.add('hidden');
    this.debriefOverlay.classList.add('hidden');
  }

  showPause(prefs: UserPreferences): void {
    this.prefs = { ...prefs };
    this.renderPauseMenu();
    this.pauseOverlay.classList.remove('hidden');
  }

  hidePause(): void {
    this.pauseOverlay.classList.add('hidden');
  }

  showDebrief(
    scenario: ScenarioDef,
    summary: RunScoreSummary,
    isNewBest: boolean,
    bufferCollision: boolean
  ): void {
    const scoreBar = (label: string, val: number, max: number) => `
      <div class="score-row">
        <span class="sr-label">${label}</span>
        <div class="sr-track"><div class="sr-fill" style="width:${Math.round((val / max) * 100)}%"></div></div>
        <span class="sr-num hud-mono">${val}/${max}</span>
      </div>
    `;

    const stopsRows = summary.stops
      .map((st) => {
        const delta =
          st.actualArrivalSec !== null ? st.actualArrivalSec - st.scheduledSec : null;
        const deltaTxt =
          delta === null
            ? 'MISSED'
            : `${delta >= 0 ? '+' : '-'}${Math.abs(delta)}s`;
        const errTxt = st.overshot
          ? 'OVERSHOT'
          : st.stopErrorMeters !== null
            ? `±${st.stopErrorMeters.toFixed(1)} m`
            : '—';
        return `
          <tr>
            <td>${st.stationName}</td>
            <td class="hud-mono">${deltaTxt}</td>
            <td class="hud-mono">${errTxt}</td>
          </tr>
        `;
      })
      .join('');

    this.debriefOverlay.innerHTML = `
      <div class="modal-card debrief-card">
        <div class="debrief-head">
          <div>
            <span class="modal-kicker">${bufferCollision ? 'SERVICE TERMINATED · BUFFER IMPACT' : 'SERVICE COMPLETE · TELEMETRY REPORT'}</span>
            <h2>${scenario.title}</h2>
            <p class="debrief-sub">Avg Stop Accuracy: ±${summary.avgStopErrorM.toFixed(1)} m · Net Traction Energy: ${summary.energyNetKwh} kWh</p>
          </div>
          <div class="grade-stamp grade-${summary.grade}">
            <span class="gs-letter">${summary.grade}</span>
            <span class="gs-score hud-mono">${summary.totalScore}<small>/1000</small></span>
            ${isNewBest ? '<span class="gs-new">NEW BEST</span>' : ''}
          </div>
        </div>

        <div class="debrief-grid">
          <div class="score-breakdown">
            ${scoreBar('Punctuality', summary.punctualityScore, 220)}
            ${scoreBar('Stop Precision', summary.precisionScore, 220)}
            ${scoreBar('Speed Discipline', summary.disciplineScore, 200)}
            ${scoreBar('Passenger Comfort', summary.comfortScore, 160)}
            ${scoreBar('Signaling & Safety', summary.safetyScore, 200)}
          </div>

          <div class="stops-table-wrap">
            <table>
              <thead><tr><th>Station</th><th>Delta</th><th>Stop Acc.</th></tr></thead>
              <tbody>${stopsRows}</tbody>
            </table>
          </div>
        </div>

        <div class="telemetry-chart-box">
          <div class="tc-head">
            <span>SPEED vs. DISTANCE TELEMETRY</span>
            <span class="tc-legend">
              <i class="lg-actual"></i> Train Speed
              <i class="lg-limit"></i> Line Limit
            </span>
          </div>
          ${this.buildTelemetrySvg(summary)}
        </div>

        <div class="modal-actions">
          <button type="button" class="btn-primary" id="debrief-retry-btn">DRIVE AGAIN</button>
          <button type="button" class="btn-secondary" id="debrief-menu-btn">TIMETABLE MENU</button>
        </div>
      </div>
    `;

    this.debriefOverlay.querySelector('#debrief-retry-btn')?.addEventListener('click', () => this.cb.onRestart());
    this.debriefOverlay.querySelector('#debrief-menu-btn')?.addEventListener('click', () => this.cb.onExitToMenu());
    this.debriefOverlay.classList.remove('hidden');
  }

  private buildTelemetrySvg(summary: RunScoreSummary): string {
    const pts = summary.telemetry;
    if (pts.length < 2) {
      return '<div class="tc-empty">Insufficient telemetry distance recorded.</div>';
    }
    const w = 520;
    const h = 115;
    const padL = 28;
    const padR = 10;
    const padT = 10;
    const padB = 18;
    const s0 = pts[0].s;
    const s1 = Math.max(s0 + 200, pts[pts.length - 1].s);
    const maxV = 140;

    const mapX = (s: number) => padL + ((s - s0) / (s1 - s0)) * (w - padL - padR);
    const mapY = (v: number) => h - padB - (Math.min(maxV, Math.max(0, v)) / maxV) * (h - padT - padB);

    const speedPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${mapX(p.s).toFixed(1)},${mapY(p.speedKmh).toFixed(1)}`)
      .join(' ');
    const limitPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${mapX(p.s).toFixed(1)},${mapY(p.limitKmh).toFixed(1)}`)
      .join(' ');

    return `
      <svg class="telemetry-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
        <line x1="${padL}" y1="${mapY(120)}" x2="${w - padR}" y2="${mapY(120)}" class="tc-grid" />
        <line x1="${padL}" y1="${mapY(80)}" x2="${w - padR}" y2="${mapY(80)}" class="tc-grid" />
        <line x1="${padL}" y1="${mapY(40)}" x2="${w - padR}" y2="${mapY(40)}" class="tc-grid" />
        <text x="4" y="${mapY(120) + 3}" class="tc-axis">120</text>
        <text x="8" y="${mapY(80) + 3}" class="tc-axis">80</text>
        <text x="8" y="${mapY(40) + 3}" class="tc-axis">40</text>
        <path d="${limitPath}" class="tc-limit-line" />
        <path d="${speedPath}" class="tc-speed-line" />
      </svg>
    `;
  }
}
