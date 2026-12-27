import type {
  QualityPreset,
  RegionId,
  RunScoreSummary,
  ScenarioDef,
  TrainModelDef,
} from '../types.ts';
import { getScenariosForRegion } from '../core/scenarios.ts';
import { ALPINE_TRAIN, SHINKANSEN_MODELS, getTrainModel } from '../core/trains.ts';
import { getAllScenarioBests } from './storage.ts';
import type { UserPreferences } from './storage.ts';
import { getLang, getScenarioCopy, t } from '../i18n.ts';
import type { Lang } from '../i18n.ts';

export interface MenuCallbacks {
  onSelectPreview: (region: RegionId, scenario: ScenarioDef, trainModel: TrainModelDef) => void;
  onStartScenario: (region: RegionId, scenario: ScenarioDef, trainModel: TrainModelDef) => void;
  onResume: () => void;
  onRestart: () => void;
  onExitToMenu: () => void;
  onChangeQuality: (q: QualityPreset) => void;
  onChangeVolume: (v: number) => void;
  onChangeLanguage: (lang: Lang) => void;
}

export class MenusUI {
  readonly root: HTMLElement;
  private titleOverlay!: HTMLElement;
  private pauseOverlay!: HTMLElement;
  private debriefOverlay!: HTMLElement;
  private prefs: UserPreferences;
  private readonly cb: MenuCallbacks;
  private selectedRegion: RegionId;
  private selectedShinkansen: TrainModelDef;
  private selectedScenario: ScenarioDef;
  private lastDebriefPayload: {
    scenario: ScenarioDef;
    summary: RunScoreSummary;
    isNewBest: boolean;
    bufferCollision: boolean;
  } | null = null;

  constructor(prefs: UserPreferences, cb: MenuCallbacks) {
    this.prefs = prefs;
    this.cb = cb;
    this.selectedRegion = prefs.region === 'japan' ? 'japan' : 'alpine';
    const loadedTrain = getTrainModel(prefs.shinkansenId);
    this.selectedShinkansen =
      loadedTrain.region === 'japan' ? loadedTrain : SHINKANSEN_MODELS[0];
    this.selectedScenario = getScenariosForRegion(this.selectedRegion)[0];
    this.root = document.createElement('div');
    this.root.className = 'menus-root';
    this.buildOverlays();
  }

  getActiveSelection(): { region: RegionId; scenario: ScenarioDef; trainModel: TrainModelDef } {
    return {
      region: this.selectedRegion,
      scenario: this.selectedScenario,
      trainModel: this.getActiveTrainModel(),
    };
  }

  private getActiveTrainModel(): TrainModelDef {
    return this.selectedRegion === 'japan' ? this.selectedShinkansen : ALPINE_TRAIN;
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
    const tr = t();
    const lang = getLang();
    const isJapan = this.selectedRegion === 'japan';
    const activeTrain = this.getActiveTrainModel();
    const bests = getAllScenarioBests();
    const regionScenarios = getScenariosForRegion(this.selectedRegion);
    if (!regionScenarios.some((s) => s.id === this.selectedScenario.id)) {
      this.selectedScenario = regionScenarios[0];
    }
    const selectedCopy = getScenarioCopy(this.selectedScenario);

    const trainPickerHtml = isJapan
      ? `
        <section class="train-panel">
          <div class="panel-heading">
            <span>${tr.selectTrainHeading}</span>
            <span class="panel-hint">${tr.selectTrainHint}</span>
          </div>
          <div class="train-grid">
            ${SHINKANSEN_MODELS.map((m) => {
              const active = m.id === this.selectedShinkansen.id ? 'selected' : '';
              const nick = lang === 'fr' ? m.nicknameFr : m.nicknameEn;
              return `
                <button type="button" class="train-card ${active}" data-train-id="${m.id}">
                  <div class="train-livery" aria-hidden="true">
                    <span class="tl-upper" style="background:${m.upperColor}"></span>
                    <span class="tl-stripe" style="background:${m.stripeColor}"></span>
                    <span class="tl-body" style="background:${m.bodyColor}"></span>
                  </div>
                  <div class="train-head">
                    <strong>${m.code}</strong>
                    <span class="train-speed hud-mono">${m.maxSpeedKmh} km/h</span>
                  </div>
                  <div class="train-nick">${nick}</div>
                  <div class="train-meta hud-mono">${m.powerMw.toFixed(1)} MW · ${m.year}</div>
                </button>
              `;
            }).join('')}
          </div>
        </section>
      `
      : '';

    const cardsHtml = regionScenarios
      .map((sc) => {
        const best = bests[sc.id];
        const copy = getScenarioCopy(sc);
        const active = sc.id === this.selectedScenario.id ? 'selected' : '';
        return `
          <button type="button" class="scenario-card ${active}" data-scenario-id="${sc.id}">
            <div class="sc-head">
              <span class="sc-accent" style="background:${sc.accentColor}"></span>
              <div class="sc-titles">
                <strong>${copy.title}</strong>
                <span>${copy.subtitle}</span>
              </div>
              ${
                best
                  ? `<span class="sc-grade grade-${best.bestGrade}">${best.bestGrade}<small>${best.bestScore}</small></span>`
                  : `<span class="sc-diff">${copy.difficulty}</span>`
              }
            </div>
            <p class="sc-desc">${copy.description}</p>
            <div class="sc-meta">
              <span>${copy.durationLabel}</span>
              <span>${tr.adhesionLabel} ${sc.adhesion.toFixed(2)}</span>
            </div>
          </button>
        `;
      })
      .join('');

    const spec1 = isJapan
      ? `${activeTrain.name} · ${activeTrain.maxSpeedKmh} km/h · ${activeTrain.powerMw.toFixed(1)} MW`
      : tr.brandSpec1;
    const spec2 = isJapan ? tr.brandSpecJapan2 : tr.brandSpec2;
    const spec3 = isJapan ? tr.brandSpecJapan3 : tr.brandSpec3;
    const startTrainLabel = isJapan ? `${activeTrain.code} · ` : '';

    this.titleOverlay.innerHTML = `
      <div class="title-shell ${isJapan ? 'mode-japan' : 'mode-alpine'}">
        <header class="brand-header">
          <div class="brand-top-row">
            <div class="brand-mark">
              <span class="swiss-bar ${isJapan ? 'japan-bar' : ''}"></span>
              <div>
                <h1>${isJapan ? 'SHINKANSEN' : 'ALPENLINE'}</h1>
                <p class="brand-sub">${isJapan ? tr.brandSubJapan : tr.brandSub}</p>
              </div>
            </div>
            <div class="lang-switch" role="group" aria-label="Langue">
              <button type="button" class="lang-btn ${lang === 'fr' ? 'active' : ''}" data-lang="fr">FR</button>
              <button type="button" class="lang-btn ${lang === 'en' ? 'active' : ''}" data-lang="en">EN</button>
            </div>
          </div>

          <div class="region-switch" role="tablist" aria-label="Corridor">
            <button type="button" role="tab" aria-selected="${!isJapan}" class="region-tab ${!isJapan ? 'active' : ''}" data-region="alpine">
              <span class="rt-dot rt-alpine"></span>
              <span class="rt-copy">
                <strong>${tr.regionAlpsTab}</strong>
                <small>${tr.regionAlpsSub}</small>
              </span>
            </button>
            <button type="button" role="tab" aria-selected="${isJapan}" class="region-tab ${isJapan ? 'active' : ''}" data-region="japan">
              <span class="rt-dot rt-japan"></span>
              <span class="rt-copy">
                <strong>${tr.regionJapanTab}</strong>
                <small>${tr.regionJapanSub}</small>
              </span>
            </button>
          </div>

          <div class="brand-specs">
            <span>${spec1}</span>
            <span>${spec2}</span>
            <span>${spec3}</span>
          </div>
        </header>

        ${trainPickerHtml}

        <main class="scenario-panel">
          <div class="panel-heading">
            <span>${tr.selectService}</span>
            <span class="panel-hint">${tr.selectHint}</span>
          </div>
          <div class="scenario-grid">${cardsHtml}</div>
        </main>

        <footer class="title-footer">
          <button type="button" class="btn-primary btn-drive ${isJapan ? 'btn-japan' : ''}" id="menu-start-btn">
            <span>${tr.departService}</span>
            <small id="menu-start-sub">${startTrainLabel}${selectedCopy.title} · ${selectedCopy.durationLabel}</small>
          </button>
          <div class="controls-strip">
            <span><strong>${tr.touchHintTitle}</strong> ${tr.touchHintBody}</span>
            <span><strong>${tr.keysHintTitle}</strong> ${tr.keysHintBody}</span>
          </div>
        </footer>
      </div>
    `;

    this.titleOverlay.querySelectorAll<HTMLButtonElement>('[data-region]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextRegion = btn.dataset.region as RegionId;
        if (nextRegion === this.selectedRegion) return;
        this.selectedRegion = nextRegion;
        this.selectedScenario = getScenariosForRegion(nextRegion)[0];
        this.cb.onSelectPreview(this.selectedRegion, this.selectedScenario, this.getActiveTrainModel());
        this.renderTitleScreen();
      });
    });

    this.titleOverlay.querySelectorAll<HTMLButtonElement>('[data-train-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.trainId;
        const found = SHINKANSEN_MODELS.find((m) => m.id === id);
        if (!found) return;
        this.selectedShinkansen = found;
        this.cb.onSelectPreview(this.selectedRegion, this.selectedScenario, found);
        this.renderTitleScreen();
      });
    });

    this.titleOverlay.querySelectorAll<HTMLButtonElement>('.scenario-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.scenarioId;
        const found = regionScenarios.find((s) => s.id === id);
        if (!found) return;
        this.selectedScenario = found;
        this.cb.onSelectPreview(this.selectedRegion, found, this.getActiveTrainModel());
        this.renderTitleScreen();
      });
    });

    this.titleOverlay.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextLang = btn.dataset.lang as Lang;
        if (nextLang !== getLang()) {
          this.prefs.lang = nextLang;
          this.cb.onChangeLanguage(nextLang);
        }
      });
    });

    const startBtn = this.titleOverlay.querySelector('#menu-start-btn');
    startBtn?.addEventListener('click', () => {
      this.cb.onStartScenario(this.selectedRegion, this.selectedScenario, this.getActiveTrainModel());
    });
  }

  renderPauseMenu(): void {
    const tr = t();
    const lang = getLang();
    const qBtn = (q: QualityPreset, label: string) =>
      `<button type="button" class="seg-btn ${this.prefs.quality === q ? 'active' : ''}" data-quality="${q}">${label}</button>`;
    const lBtn = (code: Lang, label: string) =>
      `<button type="button" class="seg-btn ${lang === code ? 'active' : ''}" data-pause-lang="${code}">${label}</button>`;

    const manualLis = tr.manualItems.map((item) => `<li>${item}</li>`).join('');

    this.pauseOverlay.innerHTML = `
      <div class="modal-card pause-card">
        <div class="modal-head">
          <div>
            <span class="modal-kicker">${tr.pauseKicker}</span>
            <h2>${tr.pauseTitle}</h2>
          </div>
          <button type="button" class="btn-ghost" id="pause-close-btn">${tr.resumeBtn}</button>
        </div>

        <div class="setting-group">
          <label>${tr.languageLabel}</label>
          <div class="seg-control seg-2">
            ${lBtn('fr', 'FRANÇAIS')}
            ${lBtn('en', 'ENGLISH')}
          </div>
        </div>

        <div class="setting-group">
          <label>${tr.qualityLabel}</label>
          <div class="seg-control">
            ${qBtn('high', tr.qualityHigh)}
            ${qBtn('medium', tr.qualityMedium)}
            ${qBtn('eco', tr.qualityEco)}
          </div>
        </div>

        <div class="setting-group">
          <label for="pause-vol-slider">${tr.volumeLabel} (<span id="pause-vol-pct">${Math.round(this.prefs.volume * 100)}%</span>)</label>
          <input type="range" id="pause-vol-slider" min="0" max="100" value="${Math.round(this.prefs.volume * 100)}" />
        </div>

        <div class="manual-box">
          <h3>${tr.manualTitle}</h3>
          <ul>${manualLis}</ul>
        </div>

        <div class="modal-actions">
          <button type="button" class="btn-primary" id="pause-resume-btn">${tr.resumeDriveBtn}</button>
          <button type="button" class="btn-secondary" id="pause-restart-btn">${tr.restartBtn}</button>
          <button type="button" class="btn-ghost" id="pause-exit-btn">${tr.timetableMenuBtn}</button>
        </div>
      </div>
    `;

    this.pauseOverlay.querySelector('#pause-close-btn')?.addEventListener('click', () => this.cb.onResume());
    this.pauseOverlay.querySelector('#pause-resume-btn')?.addEventListener('click', () => this.cb.onResume());
    this.pauseOverlay.querySelector('#pause-restart-btn')?.addEventListener('click', () => this.cb.onRestart());
    this.pauseOverlay.querySelector('#pause-exit-btn')?.addEventListener('click', () => this.cb.onExitToMenu());

    this.pauseOverlay.querySelectorAll<HTMLButtonElement>('[data-pause-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextLang = btn.dataset.pauseLang as Lang;
        if (nextLang !== getLang()) {
          this.prefs.lang = nextLang;
          this.cb.onChangeLanguage(nextLang);
        }
      });
    });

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

  refreshLanguage(): void {
    this.renderTitleScreen();
    this.renderPauseMenu();
    if (this.lastDebriefPayload && !this.debriefOverlay.classList.contains('hidden')) {
      const p = this.lastDebriefPayload;
      this.showDebrief(p.scenario, p.summary, p.isNewBest, p.bufferCollision);
    }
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
    this.lastDebriefPayload = { scenario, summary, isNewBest, bufferCollision };
    const tr = t();
    const scCopy = getScenarioCopy(scenario);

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
            ? tr.missedCell
            : `${delta >= 0 ? '+' : '-'}${Math.abs(delta)}s`;
        const errTxt = st.overshot
          ? tr.overshotCell
          : st.stopErrorMeters !== null
            ? `±${st.stopErrorMeters.toFixed(1)} m`
            : '—';
        return `
          <tr>
            <td>${tr.stations[st.stationId]?.name ?? st.stationName}</td>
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
            <span class="modal-kicker">${bufferCollision ? tr.debriefTerminatedKicker : tr.debriefCompleteKicker}</span>
            <h2>${scCopy.title}</h2>
            <p class="debrief-sub">${tr.debriefSub(summary.avgStopErrorM.toFixed(1), summary.energyNetKwh)}</p>
          </div>
          <div class="grade-stamp grade-${summary.grade}">
            <span class="gs-letter">${summary.grade}</span>
            <span class="gs-score hud-mono">${summary.totalScore}<small>/1000</small></span>
            ${isNewBest ? `<span class="gs-new">${tr.newBestBadge}</span>` : ''}
          </div>
        </div>

        <div class="debrief-grid">
          <div class="score-breakdown">
            ${scoreBar(tr.scorePunctuality, summary.punctualityScore, 220)}
            ${scoreBar(tr.scorePrecision, summary.precisionScore, 220)}
            ${scoreBar(tr.scoreDiscipline, summary.disciplineScore, 200)}
            ${scoreBar(tr.scoreComfort, summary.comfortScore, 160)}
            ${scoreBar(tr.scoreSafety, summary.safetyScore, 200)}
          </div>

          <div class="stops-table-wrap">
            <table>
              <thead><tr><th>${tr.thStation}</th><th>${tr.thDelta}</th><th>${tr.thStopAcc}</th></tr></thead>
              <tbody>${stopsRows}</tbody>
            </table>
          </div>
        </div>

        <div class="telemetry-chart-box">
          <div class="tc-head">
            <span>${tr.telemetryHeading}</span>
            <span class="tc-legend">
              <i class="lg-actual"></i> ${tr.legendSpeed}
              <i class="lg-limit"></i> ${tr.legendLimit}
            </span>
          </div>
          ${this.buildTelemetrySvg(summary, scenario)}
        </div>

        <div class="modal-actions">
          <button type="button" class="btn-primary" id="debrief-retry-btn">${tr.driveAgainBtn}</button>
          <button type="button" class="btn-secondary" id="debrief-menu-btn">${tr.timetableMenuBtn}</button>
        </div>
      </div>
    `;

    this.debriefOverlay.querySelector('#debrief-retry-btn')?.addEventListener('click', () => this.cb.onRestart());
    this.debriefOverlay.querySelector('#debrief-menu-btn')?.addEventListener('click', () => this.cb.onExitToMenu());
    this.debriefOverlay.classList.remove('hidden');
  }

  private buildTelemetrySvg(summary: RunScoreSummary, scenario: ScenarioDef): string {
    const pts = summary.telemetry;
    if (pts.length < 2) {
      return `<div class="tc-empty">${t().telemetryEmpty}</div>`;
    }
    const w = 520;
    const h = 115;
    const padL = 32;
    const padR = 10;
    const padT = 10;
    const padB = 18;
    const s0 = pts[0].s;
    const s1 = Math.max(s0 + 200, pts[pts.length - 1].s);
    const isJapan = scenario.region === 'japan';
    const maxV = isJapan ? 340 : 140;
    const gridTicks = isJapan ? [300, 200, 100] : [120, 80, 40];

    const mapX = (s: number) => padL + ((s - s0) / (s1 - s0)) * (w - padL - padR);
    const mapY = (v: number) => h - padB - (Math.min(maxV, Math.max(0, v)) / maxV) * (h - padT - padB);

    const speedPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${mapX(p.s).toFixed(1)},${mapY(p.speedKmh).toFixed(1)}`)
      .join(' ');
    const limitPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${mapX(p.s).toFixed(1)},${mapY(p.limitKmh).toFixed(1)}`)
      .join(' ');

    const gridSvg = gridTicks
      .map(
        (v) => `
          <line x1="${padL}" y1="${mapY(v)}" x2="${w - padR}" y2="${mapY(v)}" class="tc-grid" />
          <text x="4" y="${mapY(v) + 3}" class="tc-axis">${v}</text>
        `
      )
      .join('');

    return `
      <svg class="telemetry-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
        ${gridSvg}
        <path d="${limitPath}" class="tc-limit-line" />
        <path d="${speedPath}" class="tc-speed-line" />
      </svg>
    `;
  }
}
