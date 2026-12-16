import { translations } from './constants.js';
import { audio } from './audio.js';

const THEME_COLORS = {
  'theme-modern': '#09090b',
  'theme-crt': '#0c0a09',
  'theme-paper': '#f2ede4',
  'theme-paper-plus': '#faf9f6'
};

const PHASE_ORDER = ['paper-white-code', 'paper-grey-code', 'paper-parallel', 'paper-score', 'digital-code', 'digital-clues', 'digital-score'];
const CHRONO_CIRCUMFERENCE = 590.62;

function formatChronoTime(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const uiRender = {
  state: null,
  lastPhase: 'paper-white-code',
  victoryAnimFrame: null,
  pwaMeta: { isStandalone: false, isIOS: false, canPrompt: false },

  init(gameStateRef) {
    this.state = gameStateRef;
  },

  setPWAMeta(meta) {
    this.pwaMeta = { ...this.pwaMeta, ...meta };
    this.updateInstallUI();
  },

  showToast(message, variant = 'accent') {
    const container = document.getElementById('toast-container');
    if (!container || !message) return;
    const toast = document.createElement('div');
    toast.className = `toast-item ${variant}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('leaving');
      setTimeout(() => toast.remove(), 200);
    }, 2600);
  },

  updateUI() {
    const s = this.state;
    const t = translations[s.language];

    // Document lang & theme
    document.documentElement.lang = s.language;
    document.body.className = s.theme;
    const themeMeta = document.getElementById('theme-color-meta');
    if (themeMeta) {
      themeMeta.setAttribute('content', THEME_COLORS[s.theme] || '#09090b');
    }

    // Minimal 3-control Header
    const titleEl = document.getElementById('title-text');
    if (titleEl) {
      titleEl.textContent = t.title;
      titleEl.dataset.text = t.title;
    }
    const langBtn = document.getElementById('lang-btn');
    if (langBtn) langBtn.textContent = s.language.toUpperCase();

    // Active Screen (Home | Setup | Briefing | Play | Victory)
    ['home', 'setup', 'briefing', 'play', 'victory'].forEach(name => {
      const el = document.getElementById(`screen-${name}`);
      if (el) el.classList.toggle('active', s.screen === name);
    });

    if (s.screen !== 'victory') {
      this.stopVictoryCelebration();
    }

    this.renderHome();
    this.renderSetup();

    if (s.hasActiveGame) {
      this.renderBriefing();
      this.renderPlay();
      this.renderVictory();
      this.renderPeekModal();
      this.renderArchiveModal();
    }

    this.updateInstallUI();
    this.updateOfflineUI();
    this.updateModalsUI();
    if (window.lucide) window.lucide.createIcons();
  },

  renderHome() {
    const s = this.state;
    const t = translations[s.language];

    const homeTitle = document.getElementById('home-title');
    const homeSubtitle = document.getElementById('home-subtitle');
    if (homeTitle) homeTitle.textContent = t.title;
    if (homeSubtitle) homeSubtitle.textContent = t.appSubtitle;

    const activeCard = document.getElementById('home-active-card');
    const newGameBtn = document.getElementById('home-new-game-btn');
    const newGameLabel = document.getElementById('home-new-game-label');
    const continueLabel = document.getElementById('home-continue-label');
    const sessionKicker = document.getElementById('home-session-kicker');
    const sessionMeta = document.getElementById('home-session-meta');

    if (s.hasActiveGame) {
      if (activeCard) activeCard.style.display = 'flex';
      if (continueLabel) continueLabel.textContent = t.continueGame;
      if (sessionKicker) {
        const modeLabel = s.playMode === 'paper' ? t.modeBadgePaper : t.modeBadgeDigital;
        sessionKicker.textContent = `${t.activeSession} · ${modeLabel}`;
      }
      if (sessionMeta) {
        const w = s.scores.white;
        const g = s.scores.grey;
        sessionMeta.textContent = `${t.round} ${s.round} · ${t.whiteShort} ${w.intercept}/${w.miss} · ${t.greyShort} ${g.intercept}/${g.miss}`;
      }
      if (newGameBtn) newGameBtn.classList.add('secondary-style');
      if (newGameLabel) newGameLabel.textContent = t.newGame;
    } else {
      if (activeCard) activeCard.style.display = 'none';
      if (newGameBtn) newGameBtn.classList.remove('secondary-style');
      if (newGameLabel) newGameLabel.textContent = t.startGame;
    }

    // Quiet unboxed deck metadata
    const deckStatus = document.getElementById('home-deck-status');
    if (deckStatus) {
      const stats = s.getDeckStats();
      deckStatus.textContent = `${t.deckRemaining}: ${t.deckStatusShort
        .replace('{left}', stats.remaining)
        .replace('{total}', stats.total)}`;
    }
  },

  renderSetup() {
    const s = this.state;
    const t = translations[s.language];
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    setText('setup-title', t.setupTitle);
    setText('setup-play-mode-label', t.setupPlayMode);
    setText('mode-paper-title', t.modePaper);
    setText('mode-paper-desc', t.modePaperDesc);
    setText('mode-digital-title', t.modeDigital);
    setText('mode-digital-desc', t.modeDigitalDesc);

    const paperCard = document.getElementById('setup-mode-paper');
    const digitalCard = document.getElementById('setup-mode-digital');
    if (paperCard) paperCard.classList.toggle('active', s.playMode === 'paper');
    if (digitalCard) digitalCard.classList.toggle('active', s.playMode === 'digital');

    const stats = s.getDeckStats();
    const activeDicts = s.availableDictionaries.filter(d => d.checked).length || 1;
    setText('setup-deck-title', t.setupDeck);
    setText(
      'setup-deck-sub',
      t.setupDeckActive.replace('{count}', activeDicts).replace('{left}', stats.remaining)
    );

    setText('setup-challenge-title', t.setupChallenges);
    setText('setup-challenge-sub', s.challengeMode ? t.setupChallengesSubOn : t.setupChallengesSubOff);
    const chalSwitch = document.getElementById('setup-challenge-toggle');
    if (chalSwitch) {
      chalSwitch.classList.toggle('active', s.challengeMode);
      chalSwitch.setAttribute('aria-checked', String(s.challengeMode));
    }

    setText('setup-timer-label', t.setupTimer);
    setText('setup-timer-off', t.timerOff);
    setText('setup-timer-custom-btn', t.timerCustom);
    setText(
      'setup-timer-summary',
      s.timer.enabled ? `${s.timer.duration} ${t.sec}` : t.noTimerSet
    );

    const presetVals = [30, 45, 60, 90, 120];
    document.querySelectorAll('[data-setup-timer]').forEach(btn => {
      const val = btn.dataset.setupTimer;
      if (val === 'off') {
        btn.classList.toggle('active', !s.timer.enabled);
      } else {
        const num = Number(val);
        btn.classList.toggle('active', s.timer.enabled && s.timer.customDuration === null && s.timer.duration === num);
      }
    });
    const customBtn = document.getElementById('setup-timer-custom-btn');
    if (customBtn) {
      const isCustomActive = s.timer.enabled && (s.timer.customDuration !== null || !presetVals.includes(s.timer.duration));
      customBtn.classList.toggle('active', isCustomActive);
    }

    setText('setup-start-label', t.dealWordsBtn);
  },

  renderBriefing() {
    const s = this.state;
    const t = translations[s.language];
    const team = s.briefingTeam;
    const stage = s.briefingStage === 'reveal' ? 'reveal' : 'handoff';
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    const stepNum = team === 'white'
      ? (stage === 'handoff' ? 1 : 2)
      : (stage === 'handoff' ? 3 : 4);
    setText('briefing-kicker', t.briefingStep4.replace('{step}', stepNum));
    setText('briefing-track-white-label', t.whiteTeam);
    setText('briefing-track-grey-label', t.greyTeam);

    const trackWhite = document.getElementById('briefing-track-white');
    const trackGrey = document.getElementById('briefing-track-grey');
    if (trackWhite && trackGrey) {
      trackWhite.classList.toggle('active', team === 'white');
      trackWhite.classList.toggle('done', team === 'grey');
      trackGrey.classList.toggle('active', team === 'grey');
      trackGrey.classList.remove('done');
    }

    const handoffView = document.getElementById('briefing-handoff-view');
    const revealView = document.getElementById('briefing-reveal-view');
    if (handoffView && revealView) {
      handoffView.classList.toggle('active', stage === 'handoff');
      revealView.classList.toggle('active', stage === 'reveal');
    }

    // Stage 1: Team Handoff Gate
    const handoffCard = document.getElementById('briefing-handoff-card');
    if (handoffCard) handoffCard.className = `handoff-card ${team}`;
    setText('briefing-handoff-kicker', t.briefingHandoffKicker);
    setText('briefing-handoff-team', team === 'white' ? t.whiteTeam : t.greyTeam);
    setText('briefing-handoff-warn', team === 'white' ? t.briefingHandoffWarnWhite : t.briefingHandoffWarnGrey);
    setText('briefing-open-words-label', team === 'white' ? t.briefingOpenWordsWhite : t.briefingOpenWordsGrey);

    // Stage 2: Team-Branded Words Reveal
    const banner = document.getElementById('briefing-team-banner');
    if (banner) banner.className = `briefing-team-banner ${team}`;
    const swatch = document.getElementById('briefing-team-swatch');
    if (swatch) swatch.className = `team-swatch ${team}`;
    setText('briefing-title', team === 'white' ? t.briefingTitleWhite : t.briefingTitleGrey);
    setText('briefing-hint', s.playMode === 'paper' ? t.briefingBannerSubPaper : t.briefingBannerSubDigital);

    const isVisible = s.isBriefingPeeking || s.isBriefingEditUnlocked;
    const words = s.getCurrentTeamWords()[team] || ['', '', '', ''];
    const grid = document.getElementById('briefing-keywords-grid');
    if (grid) {
      grid.className = `keywords-grid team-${team}`;
      const maskWidths = ['58%', '44%', '66%', '52%'];
      grid.innerHTML = [0, 1, 2, 3].map(i => {
        const word = words[i] || '—';
        if (!isVisible) {
          return `
            <div class="keyword-slot-card">
              <div class="keyword-slot-left">
                <span class="keyword-slot-num">#${i + 1}</span>
                <div class="keyword-mask" style="width: ${maskWidths[i]};">
                  <span class="keyword-mask-bar" style="width: 100%;"></span>
                </div>
              </div>
            </div>
          `;
        }
        return `
          <div class="keyword-slot-card revealed">
            <div class="keyword-slot-left">
              <span class="keyword-slot-num">#${i + 1}</span>
              <span class="keyword-slot-word">${escapeHtml(word)}</span>
            </div>
            ${s.isBriefingEditUnlocked ? `
              <button class="replace-word-btn" type="button" data-replace-index="${i}" aria-label="${escapeHtml(t.replace)}">
                <i data-lucide="refresh-cw"></i>
              </button>
            ` : ''}
          </div>
        `;
      }).join('');
    }

    const lockedControls = document.getElementById('briefing-locked-controls');
    const editControls = document.getElementById('briefing-edit-controls');
    if (lockedControls && editControls) {
      lockedControls.style.display = s.isBriefingEditUnlocked ? 'none' : 'flex';
      editControls.style.display = s.isBriefingEditUnlocked ? 'grid' : 'none';
    }

    const teamHoldLabel = team === 'white' ? t.holdToRevealWhiteWords : t.holdToRevealGreyWords;
    setText('hold-briefing-words-label', s.isBriefingPeeking ? t.holdingReleaseToHide : teamHoldLabel);
    setText('hold-briefing-edit-label', t.holdToEditWords);
    setText('manual-select-label', t.manualSelect);
    setText('lock-briefing-words-label', t.doneHideWords);
    setText('briefing-next-label', team === 'white' ? t.passToGrey : t.startRound1);
  },

  renderPlay() {
    const s = this.state;

    let targetDomPhase = 'code';
    if (s.roundPhase === 'paper-parallel') targetDomPhase = 'parallel';
    else if (s.roundPhase === 'digital-clues') targetDomPhase = 'notebook';
    else if (s.roundPhase === 'paper-score' || s.roundPhase === 'digital-score') targetDomPhase = 'score';

    const prevIdx = PHASE_ORDER.indexOf(this.lastPhase);
    const nextIdx = PHASE_ORDER.indexOf(s.roundPhase);
    const movingBack = nextIdx < prevIdx;

    document.querySelectorAll('.play-phase').forEach(panel => {
      const isTarget = panel.dataset.phase === targetDomPhase;
      if (isTarget) {
        panel.classList.remove('from-left');
        panel.classList.add('active');
      } else {
        panel.classList.remove('active');
        panel.classList.toggle('from-left', !movingBack);
      }
    });

    this.lastPhase = s.roundPhase;

    this.renderCodePhase();
    this.renderParallelPhase();
    this.renderNotebookPhase();
    this.renderScorePhase();
  },

  getCodePhaseTeam() {
    const s = this.state;
    if (s.roundPhase === 'paper-white-code') return 'white';
    if (s.roundPhase === 'paper-grey-code') return 'grey';
    return s.currentTeam;
  },

  renderCodePhase() {
    const s = this.state;
    const t = translations[s.language];
    const team = this.getCodePhaseTeam();
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    let stepNum = 1;
    let totalSteps = 4;
    let nextLabel = t.passCodeToGrey;
    if (s.playMode === 'paper') {
      totalSteps = 4;
      if (s.roundPhase === 'paper-grey-code') {
        stepNum = 2;
        nextLabel = t.startParallelRound;
      } else {
        stepNum = 1;
        nextLabel = t.passCodeToGrey;
      }
    } else {
      totalSteps = 5;
      stepNum = team === 'white' ? 1 : 3;
      nextLabel = t.toNotebookBtn;
    }

    setText('code-step-kicker', `${t.round} ${s.round} · ${t.stepOf.replace('{n}', stepNum).replace('{total}', totalSteps)}`);
    setText('code-team-heading', team === 'white' ? t.whiteTeam : t.greyTeam);
    setText('code-peek-words-label', t.peekWordsBtn);
    setText('code-next-label', nextLabel);

    const swatch = document.getElementById('code-team-swatch');
    if (swatch) swatch.className = `team-swatch ${team}`;

    // Compact timer chip (only in Digital mode when timer enabled)
    const codeTimerBtn = document.getElementById('code-timer-btn');
    if (codeTimerBtn) {
      codeTimerBtn.style.display = (s.playMode === 'digital' && s.timer.enabled) ? 'inline-flex' : 'none';
    }
    this.updateTimerUI();

    // Compact Challenge Strip for active team
    const challengeBtn = document.getElementById('challenge-banner-btn');
    const currentChallengeKey = s.getChallengeForTeam(team);
    if (challengeBtn) {
      if (s.challengeMode && currentChallengeKey && t.challenges[currentChallengeKey]) {
        const ch = t.challenges[currentChallengeKey];
        challengeBtn.style.display = 'flex';
        setText('challenge-strip-title', `${t.challengeActive}: ${ch.title}`);
        setText('challenge-strip-hint', t.challengeTapHint);
      } else {
        challengeBtn.style.display = 'none';
      }
    }

    // Code Card
    const card = document.getElementById('code-card');
    if (card) {
      const keepHolding = card.classList.contains('holding');
      const keepRevealing = card.classList.contains('revealing');
      card.className = `code-card ${team}${keepHolding ? ' holding' : ''}${keepRevealing ? ' revealing' : ''}`;

      setText('card-header-text', t.secureTransmission);
      setText('reveal-text', t.clickToReveal);
      setText('code-label', t.accessCode);
      setText('card-id-prefix', t.id);
      setText('card-team-label', team === 'white' ? t.whiteTeam : t.greyTeam);
      setText('card-round-label', `R${s.round}`);

      const expectedCardId = `${team}-${s.round}`;
      if (card.dataset.expectedId !== expectedCardId) {
        card.dataset.expectedId = expectedCardId;
        card.dataset.id = Math.random().toString(36).slice(2, 8).toUpperCase();
      }
      setText('card-id', card.dataset.id);

      const deck = team === 'white' ? s.whiteDeck : s.greyDeck;
      const currentCode = deck[s.round - 1] || '';
      const digitsContainer = document.getElementById('code-digits');
      const revealContent = document.getElementById('card-content-reveal');
      const hiddenContent = document.getElementById('card-content-hidden');

      if (revealContent && hiddenContent && digitsContainer) {
        if (s.isRevealed) {
          const rendered = Array.from(digitsContainer.querySelectorAll('.digit-box')).map(d => d.textContent).join('.');
          if (revealContent.style.display !== 'flex' || rendered !== currentCode) {
            digitsContainer.innerHTML = '';
            currentCode.split('.').forEach((digit, idx) => {
              const box = document.createElement('div');
              box.className = 'digit-box';
              box.textContent = digit;
              box.style.animationDelay = `${idx * 55}ms`;
              digitsContainer.appendChild(box);
            });
          }
          revealContent.style.display = 'flex';
          hiddenContent.style.display = 'none';
        } else {
          revealContent.style.display = 'none';
          hiddenContent.style.display = 'flex';
        }
      }
    }

    setText('hold-code-label', s.isRevealed ? t.holdingReleaseToHide : t.holdToRevealCode);
  },

  renderParallelPhase() {
    const s = this.state;
    const t = translations[s.language];
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    setText('parallel-kicker', `${t.round} ${s.round} · ${t.stepOf.replace('{n}', 3).replace('{total}', 4)}`);
    setText('parallel-title', t.parallelTitle);
    setText('peek-white-label', t.peekWhiteBtn);
    setText('peek-grey-label', t.peekGreyBtn);
    setText('parallel-off-title', t.parallelReadyTitle);
    setText('parallel-off-hint', t.parallelReadyHint);
    setText('parallel-enable-timer-label', t.timerTitle);
    setText('parallel-timer-plus-label', t.timerPlus30);
    setText('parallel-to-score-label', t.roundScoreLabel);

    // Parallel Challenge Bar(s)
    const chWrap = document.getElementById('parallel-challenges-wrap');
    if (chWrap) {
      const wKey = s.getChallengeForTeam('white');
      const gKey = s.getChallengeForTeam('grey');
      const wCh = wKey ? t.challenges[wKey] : null;
      const gCh = gKey ? t.challenges[gKey] : null;

      if (s.challengeMode && (wCh || gCh)) {
        chWrap.style.display = 'grid';
        if (wCh && gCh && wKey === gKey) {
          chWrap.classList.remove('split');
          chWrap.innerHTML = `
            <button class="challenge-strip parallel-ch-btn" type="button" data-challenge-team="white">
              <i data-lucide="zap" class="challenge-strip-icon"></i>
              <span class="challenge-strip-text">
                <span class="challenge-strip-title">${escapeHtml(t.sharedChallenge)}: ${escapeHtml(wCh.title)}</span>
                <span class="challenge-strip-hint">${escapeHtml(t.challengeTapHint)}</span>
              </span>
              <i data-lucide="chevron-right" class="challenge-strip-arrow"></i>
            </button>
          `;
        } else {
          chWrap.classList.toggle('split', Boolean(wCh && gCh));
          let html = '';
          if (wCh) {
            html += `
              <button class="challenge-strip parallel-ch-btn" type="button" data-challenge-team="white">
                <span class="team-swatch white" aria-hidden="true"></span>
                <span class="challenge-strip-text">
                  <span class="challenge-strip-title">${escapeHtml(wCh.title)}</span>
                </span>
                <i data-lucide="chevron-right" class="challenge-strip-arrow"></i>
              </button>
            `;
          }
          if (gCh) {
            html += `
              <button class="challenge-strip parallel-ch-btn" type="button" data-challenge-team="grey">
                <span class="team-swatch grey" aria-hidden="true"></span>
                <span class="challenge-strip-text">
                  <span class="challenge-strip-title">${escapeHtml(gCh.title)}</span>
                </span>
                <i data-lucide="chevron-right" class="challenge-strip-arrow"></i>
              </button>
            `;
          }
          chWrap.innerHTML = html;
        }
      } else {
        chWrap.style.display = 'none';
        chWrap.innerHTML = '';
      }
    }

    // Parallel Circular Chronometer vs Off View
    const activeView = document.getElementById('parallel-timer-active-view');
    const offView = document.getElementById('parallel-timer-off-view');
    if (activeView && offView) {
      activeView.style.display = s.timer.enabled ? 'flex' : 'none';
      offView.style.display = s.timer.enabled ? 'none' : 'flex';
    }

    const pToggleBtn = document.getElementById('parallel-timer-toggle-btn');
    if (pToggleBtn) {
      pToggleBtn.classList.toggle('active', s.timer.isActive);
      pToggleBtn.innerHTML = `<i data-lucide="${s.timer.isActive ? 'pause' : 'play'}"></i>`;
    }

    this.updateTimerUI();
  },

  updateTimerUI() {
    const s = this.state;
    const t = translations[s.language];
    const tState = s.timer;
    const colorClass = tState.timeLeft > 30 ? 'emerald' : (tState.timeLeft > 10 ? 'yellow' : 'red');
    const isCritical = tState.enabled && tState.timeLeft <= 10 && tState.timeLeft > 0;

    // Circular chronometer readout (MM:SS)
    const chronoDisplay = document.getElementById('parallel-timer-display');
    if (chronoDisplay) {
      chronoDisplay.textContent = formatChronoTime(tState.timeLeft);
      chronoDisplay.classList.remove('emerald', 'yellow', 'red');
      chronoDisplay.classList.add(colorClass);
    }

    const chronoStatus = document.getElementById('parallel-timer-status');
    if (chronoStatus) {
      if (tState.timeLeft === 0) chronoStatus.textContent = t.timerFinished;
      else if (tState.isActive) chronoStatus.textContent = t.timerRunning;
      else if (tState.timeLeft < tState.duration) chronoStatus.textContent = t.timerPaused;
      else chronoStatus.textContent = t.timerTapToStart;
    }

    const chronoRing = document.getElementById('chrono-progress-ring');
    if (chronoRing) {
      const denom = Math.max(tState.duration || 60, tState.timeLeft || 1);
      const ratio = Math.max(0, Math.min(1, tState.timeLeft / denom));
      chronoRing.style.strokeDashoffset = String(CHRONO_CIRCUMFERENCE * (1 - ratio));
      chronoRing.classList.remove('emerald', 'yellow', 'red');
      chronoRing.classList.add(colorClass);
    }

    const pCard = document.getElementById('parallel-timer-card');
    if (pCard) {
      pCard.classList.toggle('critical', isCritical);
      pCard.classList.toggle('running', tState.enabled && tState.isActive);
    }

    // Compact numeric readouts for Digital mode topbar chips
    ['code-timer-display', 'nb-timer-display'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = tState.timeLeft;
      el.classList.remove('emerald', 'yellow', 'red');
      el.classList.add(colorClass);
    });

    const codeTimerBtn = document.getElementById('code-timer-btn');
    if (codeTimerBtn) codeTimerBtn.classList.toggle('critical', isCritical);

    const nbTimerBtn = document.getElementById('nb-timer-btn');
    if (nbTimerBtn) nbTimerBtn.classList.toggle('critical', isCritical);
  },

  renderNotebookPhase() {
    const s = this.state;
    const t = translations[s.language];
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    const stepNum = s.currentTeam === 'white' ? 2 : 4;
    setText('nb-step-kicker', `${t.round} ${s.round} · ${t.stepOf.replace('{n}', stepNum).replace('{total}', 5)}`);
    setText('nb-phase-title', t.notebook);
    setText('nb-peek-words-label', t.peekWordsBtn);
    setText('nb-next-label', s.currentTeam === 'white' ? t.passTurnToGrey : t.toRoundScoreBtn);

    const nbTimerBtn = document.getElementById('nb-timer-btn');
    if (nbTimerBtn) {
      nbTimerBtn.style.display = s.timer.enabled ? 'inline-flex' : 'none';
    }

    const switcher = document.getElementById('nb-team-switcher');
    const nbWhite = document.getElementById('nb-team-white-btn');
    const nbGrey = document.getElementById('nb-team-grey-btn');
    if (switcher) switcher.classList.toggle('grey-active', s.notebookTeam === 'grey');
    if (nbWhite) {
      nbWhite.textContent = t.whiteTeam;
      nbWhite.classList.toggle('active', s.notebookTeam === 'white');
    }
    if (nbGrey) {
      nbGrey.textContent = t.greyTeam;
      nbGrey.classList.toggle('active', s.notebookTeam === 'grey');
    }

    [1, 2, 3, 4].forEach(slot => {
      const countEl = document.getElementById(`nb-count-${slot}`);
      const list = s.teamClues[s.notebookTeam]?.[slot] || [];
      if (countEl) countEl.textContent = list.length;
    });
    document.querySelectorAll('#nb-slot-tabs .slot-tab').forEach(tab => {
      tab.classList.toggle('active', Number(tab.dataset.slot) === s.notebookSlot);
    });

    // Keep secret words safely hidden behind Hold-to-Peek — show team & slot label only
    const nbTeamName = s.notebookTeam === 'white' ? t.whiteShort : t.greyShort;
    setText('nb-active-index', `#${s.notebookSlot}`);
    setText('nb-active-word', `${nbTeamName} · ${t.wordLabel} #${s.notebookSlot}`);

    const input = document.getElementById('notebook-input');
    if (input) input.placeholder = t.addClue;

    const listContainer = document.getElementById('notebook-clues-list');
    if (!listContainer) return;

    const clues = s.teamClues[s.notebookTeam]?.[s.notebookSlot] || [];
    if (clues.length === 0) {
      listContainer.innerHTML = `<div class="clues-empty">${escapeHtml(t.noData)}</div>`;
      return;
    }

    const grouped = clues.reduce((acc, clueObj, originalIdx) => {
      const clue = typeof clueObj === 'string' ? { text: clueObj, round: 1, status: 'normal' } : clueObj;
      const r = clue.round || 1;
      if (!acc[r]) acc[r] = [];
      acc[r].push({ ...clue, originalIdx });
      return acc;
    }, {});

    const rounds = Object.keys(grouped).sort((a, b) => Number(a) - Number(b));
    listContainer.innerHTML = rounds.map(r => `
      <div class="clue-round-group">
        <div class="clue-round-title">${escapeHtml(t.round)} ${escapeHtml(r)}</div>
        ${grouped[r].map(clue => `
          <div class="clue-row ${clue.status === 'confirmed' ? 'confirmed' : ''} ${clue.status === 'wrong' ? 'wrong' : ''}">
            <span class="clue-text">${escapeHtml(clue.text)}</span>
            <div class="clue-actions">
              <button class="clue-action-btn status-clue-btn ${clue.status === 'confirmed' ? 'active-ok' : ''}" type="button" data-idx="${clue.originalIdx}" data-status="confirmed" aria-label="Confirm clue">
                <i data-lucide="check"></i>
              </button>
              <button class="clue-action-btn status-clue-btn ${clue.status === 'wrong' ? 'active-bad' : ''}" type="button" data-idx="${clue.originalIdx}" data-status="wrong" aria-label="Mark wrong">
                <i data-lucide="slash"></i>
              </button>
              <button class="clue-action-btn remove-clue-btn" type="button" data-idx="${clue.originalIdx}" aria-label="Delete clue">
                <i data-lucide="x"></i>
              </button>
            </div>
          </div>
        `).join('')}
      </div>
    `).join('');
  },

  syncAllScoreReadouts() {
    const s = this.state;
    const t = translations[s.language];

    document.querySelectorAll('.intercept-label').forEach(el => { el.textContent = t.intercepts; });
    document.querySelectorAll('.miss-label').forEach(el => { el.textContent = t.miscommunications; });

    const renderPips = (id, count, type) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.innerHTML = [1, 2].map(n =>
        `<span class="score-pip ${count >= n ? `filled-${type}` : ''}"></span>`
      ).join('');
    };

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setVal('white-intercept', s.scores.white.intercept);
    setVal('white-miss', s.scores.white.miss);
    setVal('grey-intercept', s.scores.grey.intercept);
    setVal('grey-miss', s.scores.grey.miss);
    renderPips('white-intercept-pips', s.scores.white.intercept, 'intercept');
    renderPips('white-miss-pips', s.scores.white.miss, 'miss');
    renderPips('grey-intercept-pips', s.scores.grey.intercept, 'intercept');
    renderPips('grey-miss-pips', s.scores.grey.miss, 'miss');

    // Disable stepper buttons at min (0) / max (2)
    document.querySelectorAll('.score-adjust-btn').forEach(btn => {
      const team = btn.dataset.scoreTeam;
      const type = btn.dataset.scoreType;
      const delta = Number(btn.dataset.delta);
      const cur = s.scores[team]?.[type] ?? 0;
      btn.disabled = (delta < 0 && cur <= 0) || (delta > 0 && cur >= 2);
    });
  },

  renderScorePhase() {
    const s = this.state;
    const t = translations[s.language];
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    const totalSteps = s.playMode === 'paper' ? 4 : 5;
    setText('score-step-kicker', `${t.round} ${s.round} · ${t.stepOf.replace('{n}', totalSteps).replace('{total}', totalSteps)}`);
    setText('score-phase-title', t.roundScoreLabel);
    setText('score-white-team', t.whiteTeam);
    setText('score-grey-team', t.greyTeam);

    const outcome = s.getMatchOutcome();
    const whiteCard = document.getElementById('score-card-white');
    const greyCard = document.getElementById('score-card-grey');
    if (whiteCard && greyCard) {
      whiteCard.classList.toggle('is-winner', outcome?.winner === 'white');
      whiteCard.classList.toggle('is-loser', outcome?.winner === 'grey');
      greyCard.classList.toggle('is-winner', outcome?.winner === 'grey');
      greyCard.classList.toggle('is-loser', outcome?.winner === 'white');
    }

    const banner = document.getElementById('score-match-banner');
    const nextBtn = document.getElementById('score-next-round-btn');
    const nextIcon = document.getElementById('score-next-round-icon');

    const setNextIcon = (iconName) => {
      if (!nextIcon || nextIcon.dataset.icon === iconName) return;
      nextIcon.dataset.icon = iconName;
      nextIcon.innerHTML = `<i data-lucide="${iconName}"></i>`;
    };

    if (outcome) {
      if (banner) {
        banner.style.display = 'flex';
        const bannerText = outcome.winner === 'draw'
          ? t.matchOverBannerDraw
          : t.matchOverBannerWin.replace('{team}', outcome.winner === 'white' ? t.whiteTeam : t.greyTeam);
        setText('score-match-banner-text', bannerText);
      }
      if (nextBtn) nextBtn.classList.add('victory-cta');
      setText('score-next-round-label', t.toMatchVictoryBtn);
      setNextIcon('trophy');
    } else {
      if (banner) banner.style.display = 'none';
      if (nextBtn) nextBtn.classList.remove('victory-cta');
      const nextRoundNum = Math.min(24, s.round + 1);
      setText('score-next-round-label', t.nextRoundBtn.replace('{n}', nextRoundNum));
      setNextIcon('arrow-right');
    }

    this.syncAllScoreReadouts();
  },

  renderVictory() {
    const s = this.state;
    const t = translations[s.language];
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    const outcome = s.getMatchOutcome() || { winner: 'draw', reason: 'draw' };
    const hero = document.getElementById('victory-hero');
    if (hero) {
      hero.className = `victory-hero winner-${outcome.winner}`;
    }

    setText('victory-kicker', t.victoryKicker);
    if (outcome.winner === 'draw') {
      setText('victory-headline', t.victoryDrawTitle);
    } else {
      const winnerName = outcome.winner === 'white' ? t.whiteTeam : t.greyTeam;
      setText('victory-headline', t.victoryWinnerTitle.replace('{team}', winnerName));
    }

    const reasonMap = {
      intercepts: t.victoryReasonIntercepts,
      opponentMiss: t.victoryReasonOpponentMiss,
      tiebreak: t.victoryReasonTiebreak,
      draw: t.victoryReasonDraw
    };
    setText('victory-reason', reasonMap[outcome.reason] || t.victoryReasonDraw);

    // Tabs
    const tabsWrap = document.getElementById('victory-tabs');
    const ovBtn = document.getElementById('victory-tab-overview');
    const wdBtn = document.getElementById('victory-tab-words');
    if (tabsWrap) tabsWrap.classList.toggle('words-active', s.victoryTab === 'words');
    if (ovBtn) {
      ovBtn.textContent = t.victoryTabOverview;
      ovBtn.classList.toggle('active', s.victoryTab === 'overview');
    }
    if (wdBtn) {
      wdBtn.textContent = t.victoryTabWords;
      wdBtn.classList.toggle('active', s.victoryTab === 'words');
    }

    const ovPanel = document.getElementById('victory-panel-overview');
    const wdPanel = document.getElementById('victory-panel-words');
    if (ovPanel) ovPanel.classList.toggle('active', s.victoryTab === 'overview');
    if (wdPanel) wdPanel.classList.toggle('active', s.victoryTab === 'words');

    const getAvgTime = (team) => {
      const times = s.associationTimes[team] || [];
      if (times.length === 0) return 0;
      return Math.round(times.reduce((acc, item) => acc + item.time, 0) / times.length / 1000);
    };

    // Overview Panel Content
    if (ovPanel) {
      const renderTeamTile = (team) => {
        const isWin = outcome.winner === team;
        const name = team === 'white' ? t.whiteShort : t.greyShort;
        const sc = s.scores[team];
        return `
          <div class="victory-team-tile ${isWin ? 'winner' : ''}">
            <div class="victory-tile-head">
              <span class="victory-tile-name">
                <span class="team-swatch ${team}" aria-hidden="true"></span>
                <span>${escapeHtml(name)}</span>
              </span>
              ${isWin ? '<i data-lucide="crown" class="victory-tile-crown"></i>' : ''}
            </div>
            <div class="victory-tile-stats">
              <div class="victory-tile-row">
                <span>${escapeHtml(t.intercepts)}</span>
                <span class="victory-tile-num">${sc.intercept}</span>
              </div>
              <div class="victory-tile-row">
                <span>${escapeHtml(t.miscommunications)}</span>
                <span class="victory-tile-num">${sc.miss}</span>
              </div>
            </div>
          </div>
        `;
      };

      let ovHtml = `
        <div class="victory-scoreboard">
          ${renderTeamTile('white')}
          ${renderTeamTile('grey')}
        </div>
        <div class="victory-metrics-strip">
          <div class="victory-metric-box">
            <div class="victory-metric-val">${s.round}</div>
            <div class="victory-metric-lbl">${escapeHtml(t.victoryRoundsLabel)}</div>
          </div>
          <div class="victory-metric-box">
            <div class="victory-metric-val">${getAvgTime('white')}${escapeHtml(t.sec)}</div>
            <div class="victory-metric-lbl">${escapeHtml(t.whiteShort)} · ${escapeHtml(t.avgTime)}</div>
          </div>
          <div class="victory-metric-box">
            <div class="victory-metric-val">${getAvgTime('grey')}${escapeHtml(t.sec)}</div>
            <div class="victory-metric-lbl">${escapeHtml(t.greyShort)} · ${escapeHtml(t.avgTime)}</div>
          </div>
        </div>
      `;

      if (s.gameLog.length > 0) {
        ovHtml += `
          <div class="summary-log-list">
            ${s.gameLog.map(entry => {
              const teamName = entry.team === 'white' ? t.whiteTeam : t.greyTeam;
              const eventText = entry.type === 'intercept' ? t.interceptEvent : t.missEvent;
              return `
                <div class="summary-log-row">
                  <strong style="font-family: var(--font-mono); color: var(--accent);">R${entry.round}</strong>
                  <span><strong>${escapeHtml(teamName)}</strong> ${escapeHtml(eventText)}</span>
                </div>
              `;
            }).join('')}
          </div>
        `;
      }
      ovPanel.innerHTML = ovHtml;
    }

    // Words Panel Content (reveals both teams' 4 secret words cleanly!)
    if (wdPanel) {
      const wordsByLang = s.getCurrentTeamWords();
      wdPanel.innerHTML = ['white', 'grey'].map(team => {
        const teamName = team === 'white' ? t.whiteTeam : t.greyTeam;
        const teamWords = wordsByLang[team] || [];
        return `
          <div class="summary-team-card">
            <div class="summary-team-head">
              <span style="display:flex;align-items:center;gap:0.45rem;">
                <span class="team-swatch ${team}" aria-hidden="true"></span>
                ${escapeHtml(teamName)}
              </span>
              <span style="font-family: var(--font-mono); color: var(--text-muted);">${s.scores[team].intercept} / ${s.scores[team].miss}</span>
            </div>
            <div class="summary-words-grid">
              ${teamWords.map((word, i) => {
                const clues = s.teamClues[team]?.[i + 1] || [];
                const clueLine = clues.length > 0
                  ? `<div class="summary-clue-inline">${escapeHtml(clues.map(c => (typeof c === 'string' ? c : c.text)).join(', '))}</div>`
                  : '';
                return `
                  <div class="summary-word-block">
                    <div class="summary-word-title">#${i + 1} ${escapeHtml(word)}</div>
                    ${clueLine}
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      }).join('');
    }

    setText('victory-home-label', t.victoryHomeBtn);
    setText('victory-new-game-label', t.victoryNewGameBtn);
  },

  stopVictoryCelebration() {
    if (this.victoryAnimFrame) {
      cancelAnimationFrame(this.victoryAnimFrame);
      this.victoryAnimFrame = null;
    }
    const canvas = document.getElementById('victory-canvas');
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  },

  triggerVictoryCelebration() {
    this.stopVictoryCelebration();
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const canvas = document.getElementById('victory-canvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = rect.width || window.innerWidth;
    const height = rect.height || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const outcome = this.state.getMatchOutcome();
    const palette = outcome?.winner === 'grey'
      ? ['#10b981', '#34d399', '#fbbf24', '#e4e4e7', '#a1a1aa']
      : ['#fbbf24', '#f59e0b', '#10b981', '#ffffff', '#34d399'];

    const cx = width * 0.5;
    const cy = Math.min(height * 0.2, 130);
    const particles = [];

    for (let i = 0; i < 68; i++) {
      const angle = (Math.random() * Math.PI * 2);
      const speed = 2.4 + Math.random() * 6.2;
      particles.push({
        x: cx + (Math.random() - 0.5) * 32,
        y: cy + (Math.random() - 0.5) * 20,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.8,
        gravity: 0.14 + Math.random() * 0.06,
        drag: 0.985,
        size: 5 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.22,
        shape: i % 3,
        color: palette[i % palette.length],
        alpha: 1,
        life: 0,
        maxLife: 115 + Math.random() * 65
      });
    }

    const step = () => {
      ctx.clearRect(0, 0, width, height);
      let alive = 0;

      for (const p of particles) {
        p.life++;
        if (p.life >= p.maxLife) continue;
        alive++;
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;
        p.alpha = p.life > p.maxLife * 0.65
          ? Math.max(0, 1 - (p.life - p.maxLife * 0.65) / (p.maxLife * 0.35))
          : 1;

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;

        if (p.shape === 0) {
          ctx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.55);
        } else if (p.shape === 1) {
          ctx.beginPath();
          ctx.moveTo(0, -p.size * 0.55);
          ctx.lineTo(p.size * 0.48, 0);
          ctx.lineTo(0, p.size * 0.55);
          ctx.lineTo(-p.size * 0.48, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.32, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (alive > 0) {
        this.victoryAnimFrame = requestAnimationFrame(step);
      } else {
        this.victoryAnimFrame = null;
        ctx.clearRect(0, 0, width, height);
      }
    };

    this.victoryAnimFrame = requestAnimationFrame(step);
  },

  renderPeekModal() {
    const s = this.state;
    const t = translations[s.language];
    const team = s.peekTeam;
    const teamName = team === 'white' ? t.whiteTeam : t.greyTeam;
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    setText('peek-modal-title', t.peekSecretTitle);
    setText(
      'peek-modal-sub',
      t.peekSecretTeam.replace('{team}', teamName).replace('{round}', s.round)
    );
    const peekBanner = document.getElementById('peek-team-banner');
    if (peekBanner) peekBanner.className = `briefing-team-banner compact ${team}`;
    const peekSwatch = document.getElementById('peek-team-swatch');
    if (peekSwatch) peekSwatch.className = `team-swatch ${team}`;
    setText('peek-team-banner-name', teamName);

    setText('peek-code-label', t.currentRoundCode);
    setText('peek-words-label', t.teamKeywordsTitle);
    setText(
      'hold-peek-modal-label',
      s.isPeekModalRevealed ? t.holdingReleaseToHide : t.holdToPeekSecret
    );

    const codeSection = document.getElementById('peek-code-section');
    const codeValEl = document.getElementById('peek-code-value');
    if (codeSection && codeValEl) {
      codeSection.style.display = s.peekIncludeCode ? 'flex' : 'none';
      const deck = team === 'white' ? s.whiteDeck : s.greyDeck;
      const code = deck[s.round - 1] || '';
      codeValEl.textContent = s.isPeekModalRevealed ? code.replace(/\./g, ' · ') : '• · • · •';
      codeValEl.classList.toggle('masked', !s.isPeekModalRevealed);
    }

    const wordsList = document.getElementById('peek-words-list');
    if (wordsList) {
      wordsList.className = `peek-words-list team-${team}`;
      const words = s.getCurrentTeamWords()[team] || ['', '', '', ''];
      const maskWidths = ['58%', '44%', '64%', '50%'];
      wordsList.innerHTML = [0, 1, 2, 3].map(i => {
        if (!s.isPeekModalRevealed) {
          return `
            <div class="peek-word-row">
              <span class="keyword-slot-num">#${i + 1}</span>
              <div class="keyword-mask" style="width: ${maskWidths[i]};">
                <span class="keyword-mask-bar" style="width: 100%;"></span>
              </div>
            </div>
          `;
        }
        return `
          <div class="peek-word-row revealed">
            <span class="keyword-slot-num">#${i + 1}</span>
            <span class="keyword-slot-word">${escapeHtml(words[i] || '—')}</span>
          </div>
        `;
      }).join('');
    }
  },

  renderArchiveModal() {
    const s = this.state;
    const t = translations[s.language];
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    setText('archive-modal-title', t.archive);
    setText('hold-archive-label', s.isArchivePeeking ? t.holdingReleaseToHide : t.holdToViewArchive);

    const switcher = document.getElementById('archive-team-switcher');
    const wBtn = document.getElementById('archive-team-white-btn');
    const gBtn = document.getElementById('archive-team-grey-btn');
    if (switcher) switcher.classList.toggle('grey-active', s.archiveTeam === 'grey');
    if (wBtn) {
      wBtn.textContent = t.whiteTeam;
      wBtn.classList.toggle('active', s.archiveTeam === 'white');
    }
    if (gBtn) {
      gBtn.textContent = t.greyTeam;
      gBtn.classList.toggle('active', s.archiveTeam === 'grey');
    }

    const list = document.getElementById('history-list');
    if (!list) return;

    const deck = s.archiveTeam === 'white' ? s.whiteDeck : s.greyDeck;
    const history = deck.slice(0, s.round);

    if (history.length === 0) {
      list.innerHTML = `<div class="clues-empty">${escapeHtml(t.noArchive)}</div>`;
      return;
    }

    list.innerHTML = history.map((code, idx) => {
      const roundNum = idx + 1;
      const isCurrent = roundNum === s.round;
      const shownCode = s.isArchivePeeking ? code.replace(/\./g, ' · ') : '• · • · •';
      return `
        <div class="history-item">
          <div class="history-round-info">
            <span class="history-round-label">${escapeHtml(t.round)} ${roundNum}</span>
            <span class="history-status ${isCurrent ? 'current' : ''}">${escapeHtml(isCurrent ? t.current : t.completed)}</span>
          </div>
          <span class="history-code ${s.isArchivePeeking ? '' : 'masked'}">${shownCode}</span>
        </div>
      `;
    }).reverse().join('');
  },

  updateInstallUI() {
    const s = this.state;
    const t = translations[s.language];
    const { isStandalone } = this.pwaMeta;

    const homeInstallBtn = document.getElementById('home-install-btn');
    const homeInstallTitle = document.getElementById('home-install-title');
    const homeInstallDesc = document.getElementById('home-install-desc');

    if (homeInstallBtn) {
      homeInstallBtn.style.display = isStandalone ? 'none' : 'flex';
    }
    if (homeInstallTitle) homeInstallTitle.textContent = t.installApp;
    if (homeInstallDesc) homeInstallDesc.textContent = t.installAppDesc;

    const settingsInstallLabel = document.getElementById('settings-install-label');
    const settingsInstallDesc = document.getElementById('settings-install-desc');
    const settingsInstallChevron = document.getElementById('settings-install-chevron');
    if (settingsInstallLabel) {
      settingsInstallLabel.textContent = isStandalone ? t.installAppReady : t.installApp;
    }
    if (settingsInstallDesc) {
      settingsInstallDesc.textContent = isStandalone ? t.offlineBadge : t.installAppDesc;
    }
    if (settingsInstallChevron) {
      settingsInstallChevron.style.display = isStandalone ? 'none' : 'block';
    }
  },

  updateOfflineUI() {
    const s = this.state;
    const t = translations[s.language];
    const el = document.getElementById('offline-indicator');
    if (!el) return;
    if (!navigator.onLine) {
      el.style.display = 'inline';
      el.textContent = `· ${t.offlineBadge}`;
    } else {
      el.style.display = 'none';
      el.textContent = '';
    }
  },

  updateModalsUI() {
    const s = this.state;
    const t = translations[s.language];
    const stats = s.getDeckStats();

    // Exit Modal
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    setText('exit-modal-title', t.exitModalTitle);
    setText('exit-modal-text', t.exitModalText);
    setText('exit-to-home-label', t.returnToHome);
    setText('exit-new-game-label', t.newGame);
    setText('exit-delete-game-label', t.deleteGame);

    // Delete Match Confirmation
    setText('delete-game-title', t.deleteGameTitle);
    setText('delete-game-text', t.deleteGameText);
    setText('delete-cancel-btn', t.cancel);
    setText('delete-confirm-btn', t.deleteConfirm);

    // Reset / New Game Confirmation
    setText('reset-title', t.newGameTitle);
    setText('reset-text', t.newGameText);
    setText('reset-cancel-btn', t.cancel);
    setText('reset-confirm-btn', t.start);

    // Settings Modal
    setText('settings-title', t.settingsTitle);
    setText('settings-wakelock-label', t.keepScreenAwake);
    setText('settings-wakelock-desc', t.keepScreenAwakeDesc);
    setText('settings-sound-label', t.soundAndHaptics);
    setText('settings-sound-desc', t.soundAndHapticsDesc);
    setText('settings-keywords-label', t.genWords);
    setText('settings-deck-sub', t.deckStatusShort.replace('{left}', stats.remaining).replace('{total}', stats.total));
    setText('settings-challenge-label', t.challengeMode);
    setText('settings-challenge-sub', s.challengeMode ? t.on : t.off);
    setText('settings-theme-label', t.themeTitle);
    const themeNames = {
      'theme-modern': t.themeModern,
      'theme-crt': t.themeCRT,
      'theme-paper': t.themePaper,
      'theme-paper-plus': t.themePaperPlus
    };
    setText('settings-theme-sub', themeNames[s.theme] || t.themeModern);
    setText('settings-rules-label', t.rulesTitle);
    setText('settings-refresh-label', t.reinstallApp);
    setText('settings-refresh-desc', t.reinstallAppDesc);

    const wakeBtn = document.getElementById('wakelock-toggle-btn');
    if (wakeBtn) {
      wakeBtn.classList.toggle('active', s.keepScreenAwake);
      wakeBtn.setAttribute('aria-checked', String(s.keepScreenAwake));
    }

    const soundBtn = document.getElementById('sound-toggle-btn');
    if (soundBtn) {
      const soundOn = !audio.isMuted;
      soundBtn.classList.toggle('active', soundOn);
      soundBtn.setAttribute('aria-checked', String(soundOn));
    }

    // Timer Sheet
    setText('timer-modal-title', t.timerTitle);
    setText('timer-enabled-label', s.timer.enabled ? `${t.timerTitle}: ${t.on}` : `${t.timerTitle}: ${t.off}`);
    setText('timer-presets-label', t.roundTime);
    setText('timer-custom-label', t.customDuration);
    setText('set-custom-duration-btn', t.apply);
    setText('timer-sound-label', t.timerSound);

    const timerEnabledToggle = document.getElementById('timer-enabled-toggle');
    if (timerEnabledToggle) {
      timerEnabledToggle.classList.toggle('active', s.timer.enabled);
      timerEnabledToggle.setAttribute('aria-checked', String(s.timer.enabled));
    }

    document.querySelectorAll('.preset-btn').forEach(btn => {
      const isCustom = s.timer.customDuration !== null;
      btn.classList.toggle('active', s.timer.enabled && !isCustom && Number(btn.dataset.duration) === s.timer.duration);
    });
    const customInput = document.getElementById('custom-duration-input');
    if (customInput) customInput.value = s.timer.customDuration || '';
    const timerSoundToggle = document.getElementById('timer-sound-toggle');
    if (timerSoundToggle) {
      timerSoundToggle.classList.toggle('active', s.timer.alertEnabled);
      timerSoundToggle.setAttribute('aria-checked', String(s.timer.alertEnabled));
    }

    // Challenge Detail Modal
    const detailTeam = s.challengeDetailTeam || this.getCodePhaseTeam();
    const activeChallengeKey = s.getChallengeForTeam(detailTeam) || s.getCurrentChallenge();
    if (activeChallengeKey && t.challenges[activeChallengeKey]) {
      const detailTeamName = detailTeam === 'white' ? t.whiteTeam : t.greyTeam;
      const bothSame = s.getChallengeForTeam('white') === s.getChallengeForTeam('grey');
      setText('challenge-detail-kicker', bothSame ? t.challengeActive : `${t.challengeActive} · ${detailTeamName}`);
      setText('challenge-detail-title', t.challenges[activeChallengeKey].title);
      setText('challenge-detail-desc', t.challenges[activeChallengeKey].desc);
    }

    // Rules Modal
    setText('rules-title', t.rulesTitle);
    const rulesContent = document.getElementById('rules-content');
    if (rulesContent) {
      const r = t.rules;
      rulesContent.innerHTML = `
        <div>
          <h3>${escapeHtml(r.goalTitle)}</h3>
          <p>${escapeHtml(r.goalText)}</p>
        </div>
        <div class="rules-outcomes">
          <div class="rules-outcome-card win">
            <strong>${escapeHtml(t.victory)}</strong>
            <span>${escapeHtml(r.victoryText)}</span>
          </div>
          <div class="rules-outcome-card lose">
            <strong>${escapeHtml(t.defeat)}</strong>
            <span>${escapeHtml(r.defeatText)}</span>
          </div>
        </div>
        <div>
          <h3>${escapeHtml(r.gameplayTitle)}</h3>
          <ul class="rules-steps">
            <li><strong>1. ${escapeHtml(r.step1Title)}</strong> ${escapeHtml(r.step1Text)}</li>
            <li><strong>2. ${escapeHtml(r.step2Title)}</strong> ${escapeHtml(r.step2Text)}</li>
            <li><strong>3. ${escapeHtml(r.step3Title)}</strong> ${escapeHtml(r.step3Text)}</li>
            <li><strong>4. ${escapeHtml(r.step4Title)}</strong> ${escapeHtml(r.step4Text)}</li>
            <li><strong>5. ${escapeHtml(r.step5Title)}</strong> ${escapeHtml(r.step5Text)}</li>
          </ul>
        </div>
      `;
    }

    // Dictionaries & Deck Modal
    setText('keyword-gen-title', t.genWords);
    setText('keyword-gen-text', t.genWordsText);
    setText('deck-meter-label', t.deckRemaining);
    setText('deck-meter-numbers', `${stats.remaining} / ${stats.total}`);
    setText('reset-deck-label', t.resetDeckBtn);
    setText('dictionaries-title', t.dictionariesTitle);
    const isInMatch = s.hasActiveGame && (s.screen === 'briefing' || s.screen === 'play');
    setText('keyword-gen-confirm-btn', isInMatch ? t.confirm : t.save);

    const meterFill = document.getElementById('deck-meter-fill');
    if (meterFill) {
      const pct = stats.total > 0 ? Math.round((stats.remaining / stats.total) * 100) : 100;
      meterFill.style.width = `${pct}%`;
    }

    const dictList = document.getElementById('dictionaries-list');
    const selectAllContainer = document.getElementById('select-all-container');
    if (dictList && selectAllContainer) {
      const allChecked = s.availableDictionaries.every(d => d.checked);
      selectAllContainer.innerHTML = `
        <button id="select-all-dicts" class="option-row ${allChecked ? 'selected' : ''}" type="button" style="margin-bottom: 0.45rem;">
          <span class="option-row-copy">
            <span class="option-row-title">${escapeHtml(t.selectAll)}</span>
          </span>
          <span class="option-check">${allChecked ? '<i data-lucide="check"></i>' : ''}</span>
        </button>
      `;

      dictList.innerHTML = s.availableDictionaries.map(dict => `
        <button class="option-row dictionary-item ${dict.checked ? 'selected' : ''}" type="button" data-id="${escapeHtml(dict.id)}">
          <span class="option-row-copy">
            <span class="option-row-title">${escapeHtml(s.language === 'ru' ? dict.nameRU : dict.nameEN)}</span>
            <span class="option-row-desc">${escapeHtml(s.language === 'ru' ? dict.descriptionRu : dict.descriptionEn)}</span>
          </span>
          <span class="option-check">${dict.checked ? '<i data-lucide="check"></i>' : ''}</span>
        </button>
      `).join('');
    }

    // Manual Word Editor Modal
    setText('word-selector-title', t.wordSelectorTitle);
    setText('word-selector-save-btn', t.save);

    // Theme Selector Modal
    setText('theme-title', t.themeTitle);
    const themeList = document.getElementById('theme-list');
    if (themeList) {
      const themes = [
        { id: 'theme-modern', name: t.themeModern },
        { id: 'theme-crt', name: t.themeCRT },
        { id: 'theme-paper', name: t.themePaper },
        { id: 'theme-paper-plus', name: t.themePaperPlus }
      ];
      themeList.innerHTML = themes.map(th => `
        <button class="option-row theme-item ${s.theme === th.id ? 'selected' : ''}" type="button" data-id="${th.id}">
          <span class="option-row-copy">
            <span class="option-row-title">${escapeHtml(th.name)}</span>
          </span>
          <span class="option-check">${s.theme === th.id ? '<i data-lucide="check"></i>' : ''}</span>
        </button>
      `).join('');
    }

    // Challenge Settings Modal
    setText('challenge-title', t.challengeMode);
    setText('challenge-toggle-label', s.challengeMode ? `${t.challengeMode}: ${t.on}` : `${t.challengeMode}: ${t.off}`);
    const chalMaster = document.getElementById('challenge-master-toggle');
    if (chalMaster) {
      chalMaster.classList.toggle('active', s.challengeMode);
      chalMaster.setAttribute('aria-checked', String(s.challengeMode));
    }

    const chalSettingsList = document.getElementById('challenge-settings-list');
    if (chalSettingsList) {
      const opts = [
        { id: 'bothTeams', name: t.challengeSettings.bothTeams },
        { id: 'eachTeam', name: t.challengeSettings.eachTeam },
        { id: 'probability30', name: t.challengeSettings.probability30 },
        { id: 'probability20Each', name: t.challengeSettings.probability20Each }
      ];
      chalSettingsList.innerHTML = opts.map(opt => `
        <button class="option-row challenge-setting-item ${s.challengeSetting === opt.id ? 'selected' : ''} ${s.challengeMode ? '' : 'disabled'}" type="button" data-id="${opt.id}">
          <span class="option-row-copy">
            <span class="option-row-title">${escapeHtml(opt.name)}</span>
          </span>
          <span class="option-check">${s.challengeSetting === opt.id ? '<i data-lucide="check"></i>' : ''}</span>
        </button>
      `).join('');
    }

    setText('challenges-pool-title', t.challengePool);
    const chalSelectAllBtn = document.getElementById('challenge-select-all-btn');
    if (chalSelectAllBtn) {
      const allKeys = Object.keys(t.challenges);
      chalSelectAllBtn.textContent = s.enabledChallenges.length === allKeys.length
        ? t.deselectAllChallenges
        : t.selectAllChallenges;
    }

    const chalPoolList = document.getElementById('challenge-pool-list');
    if (chalPoolList) {
      chalPoolList.innerHTML = Object.keys(t.challenges).map(key => {
        const isEnabled = s.enabledChallenges.includes(key);
        return `
          <button class="option-row challenge-pool-item ${isEnabled ? 'selected' : ''} ${s.challengeMode ? '' : 'disabled'}" type="button" data-id="${key}">
            <span class="option-row-copy">
              <span class="option-row-title">${escapeHtml(t.challenges[key].title)}</span>
              <span class="option-row-desc">${escapeHtml(t.challenges[key].desc)}</span>
            </span>
            <span class="option-check">${isEnabled ? '<i data-lucide="check"></i>' : ''}</span>
          </button>
        `;
      }).join('');
    }

    // Install Guide Modal
    setText('install-guide-title', t.installGuideTitle);
    setText('install-guide-close-btn', t.close);
    const installGuideBody = document.getElementById('install-guide-body');
    if (installGuideBody) {
      if (this.pwaMeta.isIOS) {
        installGuideBody.innerHTML = `
          <div class="install-step-row"><span class="install-step-num">1</span><span>${escapeHtml(t.installIosStep1)}</span></div>
          <div class="install-step-row"><span class="install-step-num">2</span><span>${escapeHtml(t.installIosStep2)}</span></div>
          <div class="install-step-row"><span class="install-step-num">3</span><span>${escapeHtml(t.installIosStep3)}</span></div>
        `;
      } else {
        installGuideBody.innerHTML = `
          <div class="install-step-row"><span class="install-step-num">1</span><span>${escapeHtml(t.installGenericHint)}</span></div>
        `;
      }
    }

    // Reinstall Confirmation Modal
    setText('reinstall-modal-title', t.reinstallTitle);
    setText('reinstall-modal-text', t.reinstallText);
    setText('reinstall-cancel-btn', t.cancel);
    setText('reinstall-confirm-btn', t.reinstallConfirm);

    // Summary Modal
    setText('summary-title', t.summaryTitle);
    setText('summary-reset-btn', t.start);
    this.renderSummary();
  },

  renderSummary() {
    const s = this.state;
    const t = translations[s.language];
    const container = document.getElementById('summary-content');
    if (!container) return;

    const outcome = s.getMatchOutcome();
    const getAvgTime = (team) => {
      const times = s.associationTimes[team] || [];
      if (times.length === 0) return 0;
      return Math.round(times.reduce((acc, item) => acc + item.time, 0) / times.length / 1000);
    };

    let html = '';

    if (outcome) {
      const winnerLabel = outcome.winner === 'draw'
        ? t.victoryDrawTitle
        : (outcome.winner === 'white' ? t.whiteTeam : t.greyTeam);
      html += `
        <div class="summary-winner-card">
          <div class="summary-winner-kicker">${escapeHtml(t.winner)}</div>
          <div class="summary-winner-name">${escapeHtml(winnerLabel)}</div>
        </div>
      `;
    }

    html += `
      <div class="summary-stats-grid">
        <div class="summary-stat-box">
          <div class="summary-stat-label">${escapeHtml(t.whiteShort)} · ${escapeHtml(t.avgTime)}</div>
          <div class="summary-stat-val">${getAvgTime('white')}${escapeHtml(t.sec)}</div>
        </div>
        <div class="summary-stat-box">
          <div class="summary-stat-label">${escapeHtml(t.greyShort)} · ${escapeHtml(t.avgTime)}</div>
          <div class="summary-stat-val">${getAvgTime('grey')}${escapeHtml(t.sec)}</div>
        </div>
      </div>
    `;

    if (s.gameLog.length > 0) {
      html += `
        <h3 class="section-subhead">${escapeHtml(t.gameLog)}</h3>
        <div class="summary-log-list">
          ${s.gameLog.map(entry => {
            const teamName = entry.team === 'white' ? t.whiteTeam : t.greyTeam;
            const eventText = entry.type === 'intercept' ? t.interceptEvent : t.missEvent;
            return `
              <div class="summary-log-row">
                <strong style="font-family: var(--font-mono); color: var(--accent);">R${entry.round}</strong>
                <span><strong>${escapeHtml(teamName)}</strong> ${escapeHtml(eventText)}</span>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    if (s.isGameOver) {
      const wordsByLang = s.getCurrentTeamWords();
      ['white', 'grey'].forEach(team => {
        const teamName = team === 'white' ? t.whiteTeam : t.greyTeam;
        const teamWords = wordsByLang[team] || [];
        html += `
          <div class="summary-team-card">
            <div class="summary-team-head">
              <span>${escapeHtml(teamName)}</span>
              <span style="font-family: var(--font-mono); color: var(--text-muted);">${s.scores[team].intercept} / ${s.scores[team].miss}</span>
            </div>
            <div class="summary-words-grid">
              ${teamWords.map((word, i) => {
                const clues = s.teamClues[team]?.[i + 1] || [];
                const clueLine = clues.length > 0
                  ? `<div class="summary-clue-inline">${escapeHtml(clues.map(c => (typeof c === 'string' ? c : c.text)).join(', '))}</div>`
                  : '';
                return `
                  <div class="summary-word-block">
                    <div class="summary-word-title">#${i + 1} ${escapeHtml(word)}</div>
                    ${clueLine}
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      });
    } else {
      html += `<p class="modal-desc" style="text-align:center;margin-top:0.5rem;">${escapeHtml(t.secretWordsHiddenMidGame)}</p>`;
    }

    container.innerHTML = html;
  },

  showModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    this.updateModalsUI();
    if (window.lucide) window.lucide.createIcons();
    modal.style.display = 'flex';
    requestAnimationFrame(() => modal.classList.add('show'));
  },

  hideModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.remove('show');
    setTimeout(() => {
      if (!modal.classList.contains('show')) {
        modal.style.display = 'none';
      }
    }, 260);
  },

  getOpenModalId() {
    const open = document.querySelector('.modal-overlay.show');
    return open ? open.id : null;
  },

  animateCardTransition(stateUpdateFn) {
    const card = document.getElementById('code-card');
    const isCodePhase = this.state.screen === 'play' &&
      ['paper-white-code', 'paper-grey-code', 'digital-code'].includes(this.state.roundPhase);
    if (card && isCodePhase) {
      card.classList.remove('card-enter');
      card.classList.add('card-exit');
      setTimeout(() => {
        stateUpdateFn();
        this.updateUI();
        const freshCard = document.getElementById('code-card');
        if (freshCard) {
          freshCard.classList.remove('card-exit');
          void freshCard.offsetWidth;
          freshCard.classList.add('card-enter');
        }
      }, 170);
    } else {
      stateUpdateFn();
      this.updateUI();
    }
  }
};
