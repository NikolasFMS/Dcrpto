import { gameState as game, APP_NAMESPACE, STORAGE_PREFIX } from './game-state.js';
import { uiRender as ui } from './ui-render.js';
import { audio } from './audio.js';
import { translations } from './constants.js';

const HOLD_MS = 380;

const controller = {
  wakeLock: null,
  deferredInstallPrompt: null,
  isStandalone: false,
  isIOS: false,
  allowReload: false,
  historyGuardActive: false,

  init() {
    audio.init();
    ui.init(game);

    const cameFromReinstall = Boolean(sessionStorage.getItem(STORAGE_PREFIX + 'reinstall_resume'));
    game.init();

    this.initPWADetection();
    ui.updateUI();
    this.bindEvents();
    this.setupGuards();
    this.syncWakeLock();

    if (cameFromReinstall) {
      const t = translations[game.language];
      setTimeout(() => ui.showToast(t.reinstallDone, 'accent'), 250);
    }

    if (['setup', 'briefing', 'play', 'victory'].includes(game.screen)) {
      this.pushHistoryGuard();
    }
    if (game.screen === 'victory') {
      setTimeout(() => ui.triggerVictoryCelebration(), 220);
    }
  },

  vibrate(pattern) {
    if (!audio.isMuted && 'vibrate' in navigator) {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore vibration rejections
      }
    }
  },

  // ==================== WAKE LOCK ("Keep Screen Awake") ====================

  async syncWakeLock() {
    if (!('wakeLock' in navigator)) return;

    if (!game.keepScreenAwake) {
      if (this.wakeLock) {
        try {
          await this.wakeLock.release();
        } catch {
          // Already released
        }
        this.wakeLock = null;
      }
      return;
    }

    if (document.visibilityState !== 'visible') return;
    if (this.wakeLock && !this.wakeLock.released) return;

    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
      this.wakeLock.addEventListener('release', () => {
        this.wakeLock = null;
      });
    } catch {
      // Browser may require user gesture first; retried on first tap
    }
  },

  // ==================== PWA INSTALL & OFFLINE DETECTION ====================

  initPWADetection() {
    this.isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;

    const ua = window.navigator.userAgent.toLowerCase();
    this.isIOS = /iphone|ipad|ipod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    ui.setPWAMeta({
      isStandalone: this.isStandalone,
      isIOS: this.isIOS,
      canPrompt: false
    });

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstallPrompt = e;
      ui.setPWAMeta({ canPrompt: true });
    });

    window.addEventListener('appinstalled', () => {
      this.deferredInstallPrompt = null;
      this.isStandalone = true;
      ui.setPWAMeta({ isStandalone: true, canPrompt: false });
      const t = translations[game.language];
      ui.showToast(t.installAppReady, 'accent');
    });

    window.addEventListener('online', () => ui.updateOfflineUI());
    window.addEventListener('offline', () => ui.updateOfflineUI());
  },

  async triggerInstallFlow() {
    const t = translations[game.language];
    if (this.isStandalone) {
      ui.showToast(t.installAppReady, 'accent');
      return;
    }

    if (this.deferredInstallPrompt) {
      try {
        await this.deferredInstallPrompt.prompt();
        const choice = await this.deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          this.deferredInstallPrompt = null;
          this.isStandalone = true;
          ui.setPWAMeta({ isStandalone: true, canPrompt: false });
        }
        return;
      } catch {
        // Fallback to manual install guide modal
      }
    }

    ui.showModal('install-modal');
  },

  // ==================== SAFE REINSTALL (KEEP SAVES & SIBLING APPS) ====================

  async executeSafeReinstall() {
    const t = translations[game.language];

    if (!navigator.onLine) {
      ui.hideModal('reinstall-modal');
      ui.showToast(t.reinstallOfflineError, 'danger');
      return;
    }

    const confirmBtn = document.getElementById('reinstall-confirm-btn');
    if (confirmBtn) {
      confirmBtn.disabled = true;
      confirmBtn.textContent = t.reinstalling;
    }

    // 1. Persist every piece of game & deck state before refreshing cache
    game.persist();
    try {
      sessionStorage.setItem(
        STORAGE_PREFIX + 'reinstall_resume',
        JSON.stringify({
          screen: game.screen,
          briefingTeam: game.briefingTeam,
          briefingStage: game.briefingStage,
          roundPhase: game.roundPhase
        })
      );
    } catch {
      // Ignore sessionStorage restrictions
    }

    try {
      // 2. Unregister ONLY this app's scoped Service Worker (never sibling GitHub Pages apps)
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration('./');
        if (reg) {
          await reg.unregister();
        }
      }

      // 3. Delete ONLY this app's prefixed caches
      if ('caches' in window) {
        const ownPrefix = `${APP_NAMESPACE}-`;
        const keys = await caches.keys();
        await Promise.all(
          keys.filter(key => key.startsWith(ownPrefix)).map(key => caches.delete(key))
        );
      }
    } catch (error) {
      console.warn('Cache refresh error:', error);
    }

    // 4. Bypass accidental-reload guard and reload cleanly
    this.allowReload = true;
    window.location.reload();
  },

  // ==================== ACCIDENTAL RELOAD & BACK-SWIPE GUARDS ====================

  pushHistoryGuard() {
    if (this.historyGuardActive) return;
    try {
      window.history.pushState({ decryptoGuard: true }, '', window.location.href);
      this.historyGuardActive = true;
    } catch {
      // Ignore history API errors
    }
  },

  setupGuards() {
    const hideSecretsIfAny = () => {
      if (
        game.isRevealed ||
        game.isBriefingPeeking ||
        game.isPeekModalRevealed ||
        game.isArchivePeeking
      ) {
        game.isRevealed = false;
        game.isBriefingPeeking = false;
        game.isPeekModalRevealed = false;
        game.isArchivePeeking = false;
        this.clearAllHoldVisuals();
        ui.updateUI();
      }
    };

    const persistAll = () => {
      hideSecretsIfAny();
      game.persist();
    };

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.syncWakeLock();
      } else {
        persistAll();
      }
    });

    // Retry Wake Lock on first user touch (needed by iOS Safari)
    document.addEventListener('pointerdown', () => {
      if (game.keepScreenAwake && !this.wakeLock) {
        this.syncWakeLock();
      }
    }, { passive: true });

    window.addEventListener('pagehide', persistAll);
    window.addEventListener('blur', hideSecretsIfAny);

    // Accidental reload / close protection while actively playing
    window.addEventListener('beforeunload', (e) => {
      game.persist();
      if (game.hasActiveGame && ['briefing', 'play'].includes(game.screen) && !this.allowReload) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    // Intercept accidental Back button / edge-swipe while inside setup or a match
    window.addEventListener('popstate', () => {
      if (game.screen === 'home') return;

      const openModal = ui.getOpenModalId();
      if (openModal) {
        this.handleModalClose(openModal);
        this.historyGuardActive = false;
        this.pushHistoryGuard();
        return;
      }

      if (game.screen === 'setup') {
        this.returnToHome();
        return;
      }

      if (game.screen === 'victory') {
        this.returnFromVictoryToScore();
        this.historyGuardActive = false;
        this.pushHistoryGuard();
        return;
      }

      if (game.screen === 'briefing') {
        if (game.briefingTeam === 'white' && game.briefingStage === 'handoff') {
          ui.showModal('exit-modal');
        } else {
          this.goBriefingBack();
        }
        this.historyGuardActive = false;
        this.pushHistoryGuard();
        return;
      }

      if (game.screen === 'play') {
        if (game.roundPhase === 'paper-white-code' && game.round === 1) {
          ui.showModal('exit-modal');
        } else if (game.roundPhase === 'digital-code' && game.currentTeam === 'white' && game.round === 1) {
          ui.showModal('exit-modal');
        } else {
          this.handlePlayBack();
        }
        this.historyGuardActive = false;
        this.pushHistoryGuard();
      }
    });
  },

  // ==================== HOLD-TO-REVEAL ENGINE ====================

  clearAllHoldVisuals() {
    document.querySelectorAll('.holding, .unlocked').forEach(el => {
      el.classList.remove('holding', 'unlocked');
    });
  },

  attachHoldInteraction({ triggers, syncElements = [], releaseToHide = true, onUnlock, onRelease }) {
    let holdTimer = null;
    let isUnlocked = false;
    let isPointerActive = false;
    const allEls = Array.from(new Set([...triggers, ...syncElements].filter(Boolean)));

    const startHold = (e) => {
      if (e.type === 'pointerdown' && e.button !== 0 && e.pointerType === 'mouse') return;
      if (isPointerActive) return;
      isPointerActive = true;
      isUnlocked = false;

      allEls.forEach(el => el.classList.add('holding'));

      holdTimer = setTimeout(() => {
        if (!isPointerActive) return;
        isUnlocked = true;
        allEls.forEach(el => {
          el.classList.remove('holding');
          if (releaseToHide) el.classList.add('unlocked');
        });
        this.vibrate(30);
        audio.play('pickup');
        onUnlock();
      }, HOLD_MS);
    };

    const endHold = () => {
      if (!isPointerActive && !isUnlocked) return;
      isPointerActive = false;
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }

      allEls.forEach(el => {
        el.classList.remove('holding');
        el.classList.remove('unlocked');
      });

      if (isUnlocked && releaseToHide && onRelease) {
        isUnlocked = false;
        onRelease();
      } else {
        isUnlocked = false;
      }
    };

    triggers.filter(Boolean).forEach(el => {
      el.addEventListener('pointerdown', startHold);
      el.addEventListener('pointerup', endHold);
      el.addEventListener('pointercancel', endHold);
      el.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'mouse') endHold();
      });
      el.addEventListener('contextmenu', (e) => e.preventDefault());

      // Keyboard accessibility (Space / Enter hold)
      el.addEventListener('keydown', (e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          startHold(e);
        }
      });
      el.addEventListener('keyup', (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          endHold();
        }
      });
    });

    window.addEventListener('pointerup', endHold);
    window.addEventListener('pointercancel', endHold);
  },

  // ==================== NAVIGATION & MATCH ACTIONS ====================

  openSetup() {
    game.hideAllSecrets();
    game.screen = 'setup';
    this.pushHistoryGuard();
    ui.updateUI();
  },

  resumeGame() {
    if (!game.hasActiveGame) {
      this.openSetup();
      return;
    }
    game.hideAllSecrets();
    game.screen = ['briefing', 'play'].includes(game.savedScreen) ? game.savedScreen : 'play';
    game.persist();
    this.pushHistoryGuard();
    ui.updateUI();
  },

  returnToHome() {
    game.hideAllSecrets();
    this.pauseTimerQuietly();
    game.screen = 'home';
    game.persist();
    ui.hideModal('exit-modal');
    ui.updateUI();
  },

  startFreshGame() {
    const { reshuffled } = game.startNewGame();
    this.pushHistoryGuard();
    ui.updateUI();
    if (reshuffled) {
      ui.showToast(translations[game.language].deckReshuffled, 'accent');
    }
  },

  pauseTimerQuietly() {
    if (game.timer.isActive) {
      game.timer.isActive = false;
      if (game.timer.interval) {
        clearInterval(game.timer.interval);
        game.timer.interval = null;
      }
      game.persist();
    }
  },

  openPeekModal(team, includeCode) {
    this.vibrate(18);
    audio.play('click');
    game.peekTeam = team;
    game.peekIncludeCode = Boolean(includeCode);
    game.isPeekModalRevealed = false;
    this.clearAllHoldVisuals();
    ui.renderPeekModal();
    ui.showModal('peek-secret-modal');
  },

  openArchiveModal() {
    this.vibrate(18);
    audio.play('click');
    game.isArchivePeeking = false;
    this.clearAllHoldVisuals();
    ui.renderArchiveModal();
    ui.showModal('archive-modal');
  },

  openBriefingWords() {
    this.vibrate(20);
    audio.play('switch');
    game.hideAllSecrets();
    game.briefingStage = 'reveal';
    game.persist();
    ui.updateUI();
  },

  goBriefingBack() {
    this.vibrate(15);
    audio.play('click');
    game.hideAllSecrets();
    if (game.briefingStage === 'reveal') {
      game.briefingStage = 'handoff';
      game.persist();
      ui.updateUI();
    } else if (game.briefingTeam === 'grey') {
      game.briefingTeam = 'white';
      game.briefingStage = 'reveal';
      game.persist();
      ui.updateUI();
    } else {
      ui.showModal('exit-modal');
    }
  },

  goBriefingNext() {
    this.vibrate(22);
    audio.play('switch');
    game.hideAllSecrets();
    if (game.briefingStage === 'handoff') {
      game.briefingStage = 'reveal';
      game.persist();
      ui.updateUI();
    } else if (game.briefingTeam === 'white') {
      game.briefingTeam = 'grey';
      game.briefingStage = 'handoff';
      game.persist();
      ui.updateUI();
    } else {
      game.screen = 'play';
      game.savedScreen = 'play';
      game.currentTeam = 'white';
      game.roundPhase = game.playMode === 'paper' ? 'paper-white-code' : 'digital-code';
      game.roundStartTime = Date.now();
      game.persist();
      ui.updateUI();
    }
  },

  handleCodeNext() {
    this.vibrate(22);
    audio.play('switch');
    game.hideAllSecrets();

    if (game.playMode === 'paper') {
      if (game.roundPhase === 'paper-white-code') {
        ui.animateCardTransition(() => {
          game.currentTeam = 'grey';
          game.roundPhase = 'paper-grey-code';
          game.roundStartTime = Date.now();
          game.persist();
        });
      } else {
        game.roundPhase = 'paper-parallel';
        game.resetTimer();
        game.persist();
        ui.updateUI();
      }
    } else {
      // Digital mode: Code -> Notebook
      game.roundPhase = 'digital-clues';
      game.notebookTeam = game.currentTeam === 'white' ? 'grey' : 'white';
      game.persist();
      ui.updateUI();
    }
  },

  handleParallelToScore() {
    this.vibrate(22);
    audio.play('switch');
    game.hideAllSecrets();
    this.pauseTimerQuietly();
    game.roundPhase = 'paper-score';
    game.persist();
    ui.updateUI();
  },

  handlePlayBack() {
    this.vibrate(16);
    audio.play('click');
    game.hideAllSecrets();
    this.pauseTimerQuietly();

    if (game.playMode === 'paper') {
      if (game.roundPhase === 'paper-score') {
        game.roundPhase = 'paper-parallel';
      } else if (game.roundPhase === 'paper-parallel') {
        game.currentTeam = 'grey';
        game.roundPhase = 'paper-grey-code';
      } else if (game.roundPhase === 'paper-grey-code') {
        ui.animateCardTransition(() => {
          game.currentTeam = 'white';
          game.roundPhase = 'paper-white-code';
          game.persist();
        });
        return;
      } else if (game.roundPhase === 'paper-white-code') {
        if (game.round === 1) {
          game.screen = 'briefing';
          game.savedScreen = 'briefing';
          game.briefingTeam = 'grey';
          game.briefingStage = 'handoff';
        } else {
          game.round--;
          game.roundPhase = 'paper-score';
        }
      }
    } else {
      if (game.roundPhase === 'digital-score') {
        game.currentTeam = 'grey';
        game.roundPhase = 'digital-clues';
      } else if (game.roundPhase === 'digital-clues') {
        game.roundPhase = 'digital-code';
      } else if (game.roundPhase === 'digital-code') {
        if (game.currentTeam === 'grey') {
          game.currentTeam = 'white';
          game.roundPhase = 'digital-clues';
        } else if (game.round === 1) {
          game.screen = 'briefing';
          game.savedScreen = 'briefing';
          game.briefingTeam = 'grey';
          game.briefingStage = 'handoff';
        } else {
          game.round--;
          game.roundPhase = 'digital-score';
        }
      }
    }

    game.persist();
    ui.updateUI();
  },

  handleNotebookNext() {
    this.vibrate(22);
    audio.play('switch');
    game.hideAllSecrets();
    this.pauseTimerQuietly();

    if (game.currentTeam === 'white') {
      game.currentTeam = 'grey';
      game.roundPhase = 'digital-code';
      game.resetTimer();
      game.roundStartTime = Date.now();
    } else {
      game.roundPhase = 'digital-score';
    }
    game.persist();
    ui.updateUI();
  },

  enterVictoryStage() {
    this.vibrate([30, 45, 30, 45, 70]);
    audio.play('success');
    game.hideAllSecrets();
    this.pauseTimerQuietly();
    // Completed match is NOT kept as a saved active game on exit/reload.
    // Keep in-memory state alive while on Victory so Results/Words and Back-to-Score still work.
    game.screen = 'victory';
    game.hasActiveGame = false;
    game.victoryTab = 'overview';
    game.clearSavedMatchStorage();
    ui.updateUI();
    setTimeout(() => ui.triggerVictoryCelebration(), 160);
  },

  returnFromVictoryToScore() {
    this.vibrate(16);
    audio.play('click');
    ui.stopVictoryCelebration();
    game.hasActiveGame = true;
    game.screen = 'play';
    game.savedScreen = 'play';
    game.roundPhase = game.playMode === 'paper' ? 'paper-score' : 'digital-score';
    game.persist();
    ui.updateUI();
  },

  finishAndExitToHome() {
    ui.stopVictoryCelebration();
    game.deleteSavedGame();
    ui.hideModal('exit-modal');
    ui.updateUI();
  },

  finishAndOpenSetup() {
    ui.stopVictoryCelebration();
    game.deleteSavedGame();
    this.openSetup();
  },

  handleScoreNext() {
    if (game.getMatchOutcome()) {
      this.enterVictoryStage();
      return;
    }
    this.handleNextRound();
  },

  handleNextRound() {
    if (game.round >= 24) return;
    this.vibrate(25);
    audio.play('switch');
    game.advanceToNextRound();
    ui.updateUI();
  },

  // ==================== EVENT BINDING ====================

  bindEvents() {
    // --- Minimal Header (ONLY 3 items: Logo Exit Modal, Language, Settings) ---
    const brandLogoBtn = document.getElementById('brand-logo-btn');
    if (brandLogoBtn) {
      brandLogoBtn.onclick = () => {
        this.vibrate(18);
        audio.play('click');
        if (game.screen === 'victory') {
          this.finishAndExitToHome();
        } else if (['briefing', 'play'].includes(game.screen)) {
          ui.showModal('exit-modal');
        } else if (game.screen === 'setup') {
          this.returnToHome();
        }
      };
    }

    const langBtn = document.getElementById('lang-btn');
    if (langBtn) {
      langBtn.onclick = () => {
        this.vibrate(18);
        game.toggleLanguage();
        audio.play('switch');
        ui.updateUI();
      };
    }

    const settingsBtn = document.getElementById('settings-btn');
    if (settingsBtn) {
      settingsBtn.onclick = () => {
        this.vibrate(18);
        audio.play('click');
        ui.showModal('settings-modal');
      };
    }

    // --- Home Screen ---
    const homeContinueBtn = document.getElementById('home-continue-btn');
    if (homeContinueBtn) {
      homeContinueBtn.onclick = () => {
        this.vibrate(25);
        audio.play('click');
        this.resumeGame();
      };
    }

    const homeNewGameBtn = document.getElementById('home-new-game-btn');
    if (homeNewGameBtn) {
      homeNewGameBtn.onclick = () => {
        this.vibrate(25);
        audio.play('click');
        this.openSetup();
      };
    }

    const homeDeleteBtn = document.getElementById('home-delete-btn');
    if (homeDeleteBtn) {
      homeDeleteBtn.onclick = () => {
        this.vibrate(20);
        audio.play('click');
        ui.showModal('delete-game-modal');
      };
    }

    const homeInstallBtn = document.getElementById('home-install-btn');
    if (homeInstallBtn) {
      homeInstallBtn.onclick = () => {
        this.vibrate(20);
        audio.play('click');
        this.triggerInstallFlow();
      };
    }

    // --- Match Setup Screen ---
    document.querySelectorAll('[data-play-mode]').forEach(btn => {
      btn.onclick = () => {
        this.vibrate(18);
        audio.play('switch');
        game.setPlayMode(btn.dataset.playMode);
        ui.renderSetup();
      };
    });

    const setupDeckBtn = document.getElementById('setup-deck-btn');
    if (setupDeckBtn) {
      setupDeckBtn.onclick = () => {
        this.vibrate(18);
        audio.play('click');
        ui.showModal('keyword-gen-modal');
      };
    }

    const setupChallengeOpenBtn = document.getElementById('setup-challenge-open-btn');
    if (setupChallengeOpenBtn) {
      setupChallengeOpenBtn.onclick = () => {
        this.vibrate(18);
        audio.play('click');
        ui.showModal('challenge-modal');
      };
    }

    const setupChallengeToggle = document.getElementById('setup-challenge-toggle');
    if (setupChallengeToggle) {
      setupChallengeToggle.onclick = () => {
        this.vibrate(18);
        audio.play('switch');
        game.toggleChallengeMode();
        ui.updateUI();
      };
    }

    document.querySelectorAll('[data-setup-timer]').forEach(btn => {
      btn.onclick = () => {
        this.vibrate(15);
        audio.play('click');
        const val = btn.dataset.setupTimer;
        if (val === 'off') {
          game.setTimerEnabled(false);
        } else {
          game.setTimerDuration(Number(val), false);
        }
        ui.updateUI();
      };
    });

    const setupTimerCustomBtn = document.getElementById('setup-timer-custom-btn');
    if (setupTimerCustomBtn) {
      setupTimerCustomBtn.onclick = () => {
        this.vibrate(18);
        audio.play('click');
        ui.showModal('timer-modal');
      };
    }

    const setupBackBtn = document.getElementById('setup-back-btn');
    if (setupBackBtn) {
      setupBackBtn.onclick = () => {
        this.vibrate(15);
        audio.play('click');
        this.returnToHome();
      };
    }

    const setupStartBtn = document.getElementById('setup-start-btn');
    if (setupStartBtn) {
      setupStartBtn.onclick = () => {
        this.vibrate(25);
        audio.play('click');
        if (game.hasActiveGame) {
          ui.showModal('reset-modal');
        } else {
          this.startFreshGame();
        }
      };
    }

    // --- Briefing Screen ---
    const briefingHandoffBackBtn = document.getElementById('briefing-handoff-back-btn');
    const briefingOpenWordsBtn = document.getElementById('briefing-open-words-btn');
    const briefingBackBtn = document.getElementById('briefing-back-btn');
    const briefingNextBtn = document.getElementById('briefing-next-btn');
    if (briefingHandoffBackBtn) briefingHandoffBackBtn.onclick = () => this.goBriefingBack();
    if (briefingOpenWordsBtn) briefingOpenWordsBtn.onclick = () => this.openBriefingWords();
    if (briefingBackBtn) briefingBackBtn.onclick = () => this.goBriefingBack();
    if (briefingNextBtn) briefingNextBtn.onclick = () => this.goBriefingNext();

    const holdBriefingWordsBtn = document.getElementById('hold-briefing-words-btn');
    this.attachHoldInteraction({
      triggers: [holdBriefingWordsBtn],
      releaseToHide: true,
      onUnlock: () => {
        game.isBriefingPeeking = true;
        ui.renderBriefing();
        if (window.lucide) window.lucide.createIcons();
      },
      onRelease: () => {
        game.isBriefingPeeking = false;
        ui.renderBriefing();
        if (window.lucide) window.lucide.createIcons();
      }
    });

    const holdBriefingEditBtn = document.getElementById('hold-briefing-edit-btn');
    this.attachHoldInteraction({
      triggers: [holdBriefingEditBtn],
      releaseToHide: false,
      onUnlock: () => {
        game.isBriefingEditUnlocked = true;
        ui.renderBriefing();
        if (window.lucide) window.lucide.createIcons();
      }
    });

    const lockBriefingWordsBtn = document.getElementById('lock-briefing-words-btn');
    if (lockBriefingWordsBtn) {
      lockBriefingWordsBtn.onclick = () => {
        this.vibrate(15);
        audio.play('click');
        game.isBriefingEditUnlocked = false;
        game.isBriefingPeeking = false;
        ui.renderBriefing();
        if (window.lucide) window.lucide.createIcons();
      };
    }

    const manualSelectBtn = document.getElementById('manual-select-btn');
    if (manualSelectBtn) {
      manualSelectBtn.onclick = () => {
        this.vibrate(18);
        audio.play('click');
        this.showWordSelector(game.briefingTeam);
      };
    }

    const briefingGrid = document.getElementById('briefing-keywords-grid');
    if (briefingGrid) {
      briefingGrid.onclick = (e) => {
        const replaceBtn = e.target.closest('.replace-word-btn');
        if (replaceBtn) {
          this.replaceWord(game.briefingTeam, Number(replaceBtn.dataset.replaceIndex));
        }
      };
    }

    // --- Exit Modal ---
    const exitToHomeBtn = document.getElementById('exit-to-home-btn');
    if (exitToHomeBtn) {
      exitToHomeBtn.onclick = () => {
        this.vibrate(20);
        audio.play('click');
        this.returnToHome();
      };
    }

    const exitNewGameBtn = document.getElementById('exit-new-game-btn');
    if (exitNewGameBtn) {
      exitNewGameBtn.onclick = () => {
        this.vibrate(20);
        audio.play('click');
        ui.hideModal('exit-modal');
        this.openSetup();
      };
    }

    const exitDeleteGameBtn = document.getElementById('exit-delete-game-btn');
    if (exitDeleteGameBtn) {
      exitDeleteGameBtn.onclick = () => {
        this.vibrate(20);
        audio.play('click');
        ui.hideModal('exit-modal');
        ui.showModal('delete-game-modal');
      };
    }

    // --- Delete Saved Match Confirmation ---
    const deleteCancelBtn = document.getElementById('delete-cancel-btn');
    const deleteConfirmBtn = document.getElementById('delete-confirm-btn');
    if (deleteCancelBtn) {
      deleteCancelBtn.onclick = () => {
        this.vibrate(15);
        ui.hideModal('delete-game-modal');
      };
    }
    if (deleteConfirmBtn) {
      deleteConfirmBtn.onclick = () => {
        this.vibrate([30, 20, 30]);
        audio.play('click');
        game.deleteSavedGame();
        ui.hideModal('delete-game-modal');
        ui.updateUI();
        ui.showToast(translations[game.language].gameDeleted, 'accent');
      };
    }

    // --- New Game Confirmation ---
    const resetCancelBtn = document.getElementById('reset-cancel-btn');
    const resetConfirmBtn = document.getElementById('reset-confirm-btn');
    if (resetCancelBtn) {
      resetCancelBtn.onclick = () => {
        this.vibrate(15);
        ui.hideModal('reset-modal');
      };
    }
    if (resetConfirmBtn) {
      resetConfirmBtn.onclick = () => {
        this.vibrate([30, 20, 30]);
        audio.play('click');
        ui.hideModal('reset-modal');
        this.startFreshGame();
      };
    }

    // --- PHASE A: CODE PHASE ---
    const codeCardEl = document.getElementById('code-card');
    const holdCodeBtn = document.getElementById('hold-code-btn');
    this.attachHoldInteraction({
      triggers: [codeCardEl, holdCodeBtn],
      syncElements: [codeCardEl, holdCodeBtn],
      releaseToHide: true,
      onUnlock: () => {
        const team = ui.getCodePhaseTeam();
        game.recordAssociationTime(team);
        game.isRevealed = true;
        if (codeCardEl) {
          codeCardEl.classList.remove('revealing');
          void codeCardEl.offsetWidth;
          codeCardEl.classList.add('revealing');
        }
        ui.renderCodePhase();
        if (window.lucide) window.lucide.createIcons();
      },
      onRelease: () => {
        game.isRevealed = false;
        if (codeCardEl) codeCardEl.classList.remove('revealing');
        ui.renderCodePhase();
        if (window.lucide) window.lucide.createIcons();
      }
    });

    const codePeekWordsBtn = document.getElementById('code-peek-words-btn');
    if (codePeekWordsBtn) {
      codePeekWordsBtn.onclick = () => {
        this.openPeekModal(ui.getCodePhaseTeam(), false);
      };
    }

    const codeTimerBtn = document.getElementById('code-timer-btn');
    if (codeTimerBtn) codeTimerBtn.onclick = () => this.toggleTimer();

    const challengeBannerBtn = document.getElementById('challenge-banner-btn');
    if (challengeBannerBtn) {
      challengeBannerBtn.onclick = () => {
        this.vibrate(18);
        audio.play('click');
        game.challengeDetailTeam = ui.getCodePhaseTeam();
        ui.showModal('challenge-detail-modal');
      };
    }

    const codeBackBtn = document.getElementById('code-back-btn');
    const codeNextBtn = document.getElementById('code-next-btn');
    if (codeBackBtn) codeBackBtn.onclick = () => this.handlePlayBack();
    if (codeNextBtn) codeNextBtn.onclick = () => this.handleCodeNext();

    // --- PHASE B: PAPER PARALLEL HUB ---
    const parallelChWrap = document.getElementById('parallel-challenges-wrap');
    if (parallelChWrap) {
      parallelChWrap.onclick = (e) => {
        const btn = e.target.closest('.parallel-ch-btn');
        if (!btn) return;
        this.vibrate(18);
        audio.play('click');
        game.challengeDetailTeam = btn.dataset.challengeTeam || 'white';
        ui.showModal('challenge-detail-modal');
      };
    }

    const parallelTimerRing = document.getElementById('parallel-timer-ring-btn');
    const parallelTimerToggle = document.getElementById('parallel-timer-toggle-btn');
    const parallelTimerReset = document.getElementById('parallel-timer-reset-btn');
    const parallelTimerPlus = document.getElementById('parallel-timer-plus-btn');
    const parallelTimerGear = document.getElementById('parallel-timer-gear-btn');
    const parallelEnableTimer = document.getElementById('parallel-enable-timer-btn');

    if (parallelTimerRing) parallelTimerRing.onclick = () => this.toggleTimer();
    if (parallelTimerToggle) parallelTimerToggle.onclick = () => this.toggleTimer();
    if (parallelTimerPlus) {
      parallelTimerPlus.onclick = () => {
        this.vibrate(15);
        audio.play('click');
        game.addBonusTime(30);
        ui.updateTimerUI();
      };
    }
    if (parallelTimerReset) {
      parallelTimerReset.onclick = () => {
        this.vibrate(18);
        audio.play('click');
        game.resetTimer();
        ui.renderParallelPhase();
        if (window.lucide) window.lucide.createIcons();
      };
    }
    [parallelTimerGear, parallelEnableTimer].forEach(btn => {
      if (btn) {
        btn.onclick = () => {
          this.vibrate(18);
          audio.play('click');
          ui.showModal('timer-modal');
        };
      }
    });

    const peekWhiteBtn = document.getElementById('peek-white-secret-btn');
    const peekGreyBtn = document.getElementById('peek-grey-secret-btn');
    if (peekWhiteBtn) peekWhiteBtn.onclick = () => this.openPeekModal('white', true);
    if (peekGreyBtn) peekGreyBtn.onclick = () => this.openPeekModal('grey', true);

    const parallelArchiveBtn = document.getElementById('parallel-archive-btn');
    if (parallelArchiveBtn) parallelArchiveBtn.onclick = () => this.openArchiveModal();

    const parallelSummaryBtn = document.getElementById('parallel-summary-btn');
    if (parallelSummaryBtn) {
      parallelSummaryBtn.onclick = () => {
        this.vibrate(18);
        audio.play('click');
        ui.showModal('summary-modal');
      };
    }

    const parallelBackBtn = document.getElementById('parallel-back-btn');
    const parallelToScoreBtn = document.getElementById('parallel-to-score-btn');
    if (parallelBackBtn) parallelBackBtn.onclick = () => this.handlePlayBack();
    if (parallelToScoreBtn) parallelToScoreBtn.onclick = () => this.handleParallelToScore();

    // --- PHASE C: DIGITAL NOTEBOOK ---
    const nbTimerBtn = document.getElementById('nb-timer-btn');
    if (nbTimerBtn) nbTimerBtn.onclick = () => this.toggleTimer();

    const nbPeekWordsBtn = document.getElementById('nb-peek-words-btn');
    if (nbPeekWordsBtn) {
      nbPeekWordsBtn.onclick = () => this.openPeekModal(game.currentTeam, true);
    }

    const nbWhiteBtn = document.getElementById('nb-team-white-btn');
    const nbGreyBtn = document.getElementById('nb-team-grey-btn');
    const switchNbTeam = (team) => {
      if (game.notebookTeam === team) return;
      this.vibrate(15);
      audio.play('switch');
      game.notebookTeam = team;
      game.persist();
      ui.renderNotebookPhase();
      if (window.lucide) window.lucide.createIcons();
    };
    if (nbWhiteBtn) nbWhiteBtn.onclick = () => switchNbTeam('white');
    if (nbGreyBtn) nbGreyBtn.onclick = () => switchNbTeam('grey');

    document.querySelectorAll('#nb-slot-tabs .slot-tab').forEach(tab => {
      tab.onclick = () => {
        const slot = Number(tab.dataset.slot);
        if (game.notebookSlot === slot) return;
        this.vibrate(12);
        audio.play('click');
        game.notebookSlot = slot;
        game.persist();
        ui.renderNotebookPhase();
        if (window.lucide) window.lucide.createIcons();
      };
    });

    const nbForm = document.getElementById('notebook-form');
    const nbInput = document.getElementById('notebook-input');
    if (nbForm && nbInput) {
      nbForm.onsubmit = (e) => {
        e.preventDefault();
        const val = nbInput.value.trim();
        if (!val) return;
        this.vibrate(15);
        audio.play('click');
        game.addClue(game.notebookTeam, game.notebookSlot, val);
        nbInput.value = '';
        ui.renderNotebookPhase();
        if (window.lucide) window.lucide.createIcons();
      };
    }

    const nbCluesList = document.getElementById('notebook-clues-list');
    if (nbCluesList) {
      nbCluesList.onclick = (e) => {
        const statusBtn = e.target.closest('.status-clue-btn');
        if (statusBtn) {
          this.vibrate(15);
          audio.play('click');
          game.toggleClueStatus(
            game.notebookTeam,
            game.notebookSlot,
            Number(statusBtn.dataset.idx),
            statusBtn.dataset.status
          );
          ui.renderNotebookPhase();
          if (window.lucide) window.lucide.createIcons();
          return;
        }
        const removeBtn = e.target.closest('.remove-clue-btn');
        if (removeBtn) {
          this.vibrate(15);
          audio.play('click');
          game.removeClue(game.notebookTeam, game.notebookSlot, Number(removeBtn.dataset.idx));
          ui.renderNotebookPhase();
          if (window.lucide) window.lucide.createIcons();
        }
      };
    }

    const nbBackBtn = document.getElementById('nb-back-btn');
    const nbNextBtn = document.getElementById('nb-next-btn');
    if (nbBackBtn) nbBackBtn.onclick = () => this.handlePlayBack();
    if (nbNextBtn) nbNextBtn.onclick = () => this.handleNotebookNext();

    // --- PHASE D: DIGITAL ROUND SCORE ---
    const scoreArchiveBtn = document.getElementById('score-archive-btn');
    if (scoreArchiveBtn) scoreArchiveBtn.onclick = () => this.openArchiveModal();

    const openSummaryBtn = document.getElementById('open-summary-btn');
    if (openSummaryBtn) {
      openSummaryBtn.onclick = () => {
        this.vibrate(18);
        audio.play('click');
        ui.showModal('summary-modal');
      };
    }

    const scoreBackBtn = document.getElementById('score-back-btn');
    const scoreNextRoundBtn = document.getElementById('score-next-round-btn');
    if (scoreBackBtn) scoreBackBtn.onclick = () => this.handlePlayBack();
    if (scoreNextRoundBtn) scoreNextRoundBtn.onclick = () => this.handleScoreNext();

    // --- SCREEN 4: VICTORY STAGE ---
    document.querySelectorAll('[data-victory-tab]').forEach(btn => {
      btn.onclick = () => {
        const nextTab = btn.dataset.victoryTab;
        if (game.victoryTab === nextTab) return;
        this.vibrate(14);
        audio.play('switch');
        game.victoryTab = nextTab;
        ui.renderVictory();
        if (window.lucide) window.lucide.createIcons();
      };
    });

    const victoryBackBtn = document.getElementById('victory-back-btn');
    const victoryHomeBtn = document.getElementById('victory-home-btn');
    const victoryNewGameBtn = document.getElementById('victory-new-game-btn');
    if (victoryBackBtn) victoryBackBtn.onclick = () => this.returnFromVictoryToScore();
    if (victoryHomeBtn) {
      victoryHomeBtn.onclick = () => {
        this.vibrate(18);
        audio.play('click');
        this.finishAndExitToHome();
      };
    }
    if (victoryNewGameBtn) {
      victoryNewGameBtn.onclick = () => {
        this.vibrate(25);
        audio.play('click');
        this.finishAndOpenSetup();
      };
    }

    // --- Score Steppers ---
    document.querySelectorAll('.score-adjust-btn').forEach(btn => {
      btn.onclick = () => {
        const team = btn.dataset.scoreTeam;
        const type = btn.dataset.scoreType;
        const delta = Number(btn.dataset.delta);
        this.vibrate(delta > 0 ? 30 : 15);
        game.updateScore(team, type, delta);
        ui.updateUI();
      };
    });

    // --- HOLD-TO-PEEK SECRET MODAL ---
    const holdPeekModalBtn = document.getElementById('hold-peek-modal-btn');
    this.attachHoldInteraction({
      triggers: [holdPeekModalBtn],
      releaseToHide: true,
      onUnlock: () => {
        game.isPeekModalRevealed = true;
        ui.renderPeekModal();
        if (window.lucide) window.lucide.createIcons();
      },
      onRelease: () => {
        game.isPeekModalRevealed = false;
        ui.renderPeekModal();
        if (window.lucide) window.lucide.createIcons();
      }
    });

    // --- ARCHIVE MODAL ---
    const archiveWhiteBtn = document.getElementById('archive-team-white-btn');
    const archiveGreyBtn = document.getElementById('archive-team-grey-btn');
    const switchArchiveTeam = (team) => {
      if (game.archiveTeam === team) return;
      this.vibrate(15);
      audio.play('switch');
      game.archiveTeam = team;
      game.isArchivePeeking = false;
      ui.renderArchiveModal();
    };
    if (archiveWhiteBtn) archiveWhiteBtn.onclick = () => switchArchiveTeam('white');
    if (archiveGreyBtn) archiveGreyBtn.onclick = () => switchArchiveTeam('grey');

    const holdArchiveBtn = document.getElementById('hold-archive-btn');
    this.attachHoldInteraction({
      triggers: [holdArchiveBtn],
      releaseToHide: true,
      onUnlock: () => {
        game.isArchivePeeking = true;
        ui.renderArchiveModal();
      },
      onRelease: () => {
        game.isArchivePeeking = false;
        ui.renderArchiveModal();
      }
    });

    // --- Timer Settings Sheet Controls ---
    const timerEnabledToggle = document.getElementById('timer-enabled-toggle');
    if (timerEnabledToggle) {
      timerEnabledToggle.onclick = () => {
        this.vibrate(15);
        audio.play('switch');
        game.setTimerEnabled(!game.timer.enabled);
        ui.updateUI();
      };
    }

    document.querySelectorAll('.preset-btn').forEach(btn => {
      btn.onclick = () => {
        const d = Number(btn.dataset.duration);
        this.vibrate(18);
        audio.play('click');
        game.setTimerDuration(d, false);
        ui.updateUI();
        ui.hideModal('timer-modal');
      };
    });

    const customDurationInput = document.getElementById('custom-duration-input');
    const setCustomDurationBtn = document.getElementById('set-custom-duration-btn');
    if (setCustomDurationBtn && customDurationInput) {
      const applyCustom = () => {
        const val = Number(customDurationInput.value);
        if (val >= 5 && val <= 600) {
          this.vibrate(18);
          audio.play('click');
          game.setTimerDuration(val, true);
          ui.updateUI();
          ui.hideModal('timer-modal');
        } else {
          audio.play('alarm');
          ui.showToast(translations[game.language].timerInvalidRange, 'danger');
        }
      };
      setCustomDurationBtn.onclick = applyCustom;
      customDurationInput.onkeydown = (e) => {
        if (e.key === 'Enter') applyCustom();
      };
    }

    const timerSoundToggle = document.getElementById('timer-sound-toggle');
    if (timerSoundToggle) {
      timerSoundToggle.onclick = () => {
        this.vibrate(15);
        audio.play('click');
        game.setTimerAlertEnabled(!game.timer.alertEnabled);
        ui.updateModalsUI();
      };
    }

    // --- Settings Modal Controls ---
    const wakeToggle = document.getElementById('wakelock-toggle-btn');
    if (wakeToggle) {
      wakeToggle.onclick = () => {
        this.vibrate(18);
        audio.play('switch');
        game.toggleKeepScreenAwake();
        this.syncWakeLock();
        ui.updateModalsUI();
      };
    }

    const soundToggle = document.getElementById('sound-toggle-btn');
    if (soundToggle) {
      soundToggle.onclick = () => {
        audio.toggleMute();
        if (!audio.isMuted) audio.play('switch');
        ui.updateModalsUI();
      };
    }

    const openFromSettings = (btnId, modalId) => {
      const btn = document.getElementById(btnId);
      if (btn) {
        btn.onclick = () => {
          this.vibrate(18);
          audio.play('click');
          ui.hideModal('settings-modal');
          setTimeout(() => ui.showModal(modalId), 160);
        };
      }
    };

    openFromSettings('settings-keywords-btn', 'keyword-gen-modal');
    openFromSettings('settings-challenge-btn', 'challenge-modal');
    openFromSettings('settings-theme-btn', 'theme-modal');
    openFromSettings('settings-rules-btn', 'rules-modal');

    const settingsInstallBtn = document.getElementById('settings-install-btn');
    if (settingsInstallBtn) {
      settingsInstallBtn.onclick = () => {
        this.vibrate(18);
        audio.play('click');
        ui.hideModal('settings-modal');
        setTimeout(() => this.triggerInstallFlow(), 160);
      };
    }

    const reinstallBtn = document.getElementById('reinstall-app-btn');
    if (reinstallBtn) {
      reinstallBtn.onclick = () => {
        this.vibrate(18);
        audio.play('click');
        ui.hideModal('settings-modal');
        setTimeout(() => ui.showModal('reinstall-modal'), 160);
      };
    }

    const reinstallCancelBtn = document.getElementById('reinstall-cancel-btn');
    const reinstallConfirmBtn = document.getElementById('reinstall-confirm-btn');
    if (reinstallCancelBtn) reinstallCancelBtn.onclick = () => ui.hideModal('reinstall-modal');
    if (reinstallConfirmBtn) reinstallConfirmBtn.onclick = () => this.executeSafeReinstall();

    const installCloseBtn = document.getElementById('install-guide-close-btn');
    if (installCloseBtn) installCloseBtn.onclick = () => ui.hideModal('install-modal');

    // --- Dictionaries & Word Deck Modal ---
    const selectAllContainer = document.getElementById('select-all-container');
    if (selectAllContainer) {
      selectAllContainer.onclick = () => {
        this.vibrate(18);
        audio.play('click');
        const allChecked = game.availableDictionaries.every(d => d.checked);
        game.availableDictionaries.forEach(d => { d.checked = !allChecked; });
        game.saveDictionarySettings();
        ui.updateUI();
      };
    }

    const dictList = document.getElementById('dictionaries-list');
    if (dictList) {
      dictList.onclick = (e) => {
        const item = e.target.closest('.dictionary-item');
        if (item) {
          this.vibrate(15);
          audio.play('click');
          game.toggleDictionary(item.dataset.id);
          ui.updateUI();
        }
      };
    }

    const resetDeckBtn = document.getElementById('reset-deck-btn');
    if (resetDeckBtn) {
      resetDeckBtn.onclick = () => {
        this.vibrate(20);
        audio.play('click');
        game.resetUsedWords();
        ui.updateUI();
        ui.showToast(translations[game.language].resetDeckDone, 'accent');
      };
    }

    const genConfirmBtn = document.getElementById('keyword-gen-confirm-btn');
    if (genConfirmBtn) {
      genConfirmBtn.onclick = () => {
        this.vibrate(22);
        audio.play('click');
        game.ensureAtLeastOneDictionary();
        const isInMatch = game.hasActiveGame && (game.screen === 'briefing' || game.screen === 'play');
        if (isInMatch) {
          const { reshuffled } = game.generateNewKeywords();
          ui.hideModal('keyword-gen-modal');
          ui.updateUI();
          if (reshuffled) {
            ui.showToast(translations[game.language].deckReshuffled, 'accent');
          }
        } else {
          ui.hideModal('keyword-gen-modal');
          ui.updateUI();
        }
      };
    }

    // --- Theme Selector Modal ---
    const themeList = document.getElementById('theme-list');
    if (themeList) {
      themeList.onclick = (e) => {
        const item = e.target.closest('.theme-item');
        if (item) {
          this.vibrate(18);
          audio.play('click');
          game.setTheme(item.dataset.id);
          ui.updateUI();
          ui.hideModal('theme-modal');
        }
      };
    }

    // --- Challenge Settings Modal ---
    const chalMasterToggle = document.getElementById('challenge-master-toggle');
    if (chalMasterToggle) {
      chalMasterToggle.onclick = () => {
        this.vibrate(18);
        audio.play('switch');
        game.toggleChallengeMode();
        ui.updateUI();
      };
    }

    const chalSettingsList = document.getElementById('challenge-settings-list');
    if (chalSettingsList) {
      chalSettingsList.onclick = (e) => {
        const item = e.target.closest('.challenge-setting-item');
        if (item) {
          this.vibrate(15);
          audio.play('click');
          game.setChallengeSetting(item.dataset.id);
          ui.updateUI();
        }
      };
    }

    const chalPoolList = document.getElementById('challenge-pool-list');
    if (chalPoolList) {
      chalPoolList.onclick = (e) => {
        const item = e.target.closest('.challenge-pool-item');
        if (item) {
          this.vibrate(15);
          audio.play('click');
          game.toggleChallenge(item.dataset.id);
          ui.updateUI();
        }
      };
    }

    const chalSelectAllBtn = document.getElementById('challenge-select-all-btn');
    if (chalSelectAllBtn) {
      chalSelectAllBtn.onclick = () => {
        this.vibrate(18);
        audio.play('click');
        game.toggleAllChallenges();
        ui.updateUI();
      };
    }

    // --- Manual Word Editor Save ---
    const wordSelectorSaveBtn = document.getElementById('word-selector-save-btn');
    if (wordSelectorSaveBtn) {
      wordSelectorSaveBtn.onclick = () => this.saveManualWords();
    }

    // --- Summary Reset ---
    const summaryResetBtn = document.getElementById('summary-reset-btn');
    if (summaryResetBtn) {
      summaryResetBtn.onclick = () => {
        this.vibrate([30, 20, 30]);
        audio.play('click');
        ui.hideModal('summary-modal');
        this.openSetup();
      };
    }

    // --- Global Modal Close ---
    document.querySelectorAll('.modal-close-btn').forEach(btn => {
      btn.onclick = (e) => {
        this.vibrate(12);
        const modal = e.target.closest('.modal-overlay');
        if (!modal) return;
        this.handleModalClose(modal.id);
      };
    });

    document.querySelectorAll('.modal-overlay').forEach(modal => {
      modal.onclick = (e) => {
        if (e.target === modal) {
          this.vibrate(12);
          this.handleModalClose(modal.id);
        }
      };
    });
  },

  handleModalClose(modalId) {
    if (modalId === 'peek-secret-modal') {
      game.isPeekModalRevealed = false;
      this.clearAllHoldVisuals();
      ui.renderPeekModal();
    }
    if (modalId === 'archive-modal') {
      game.isArchivePeeking = false;
      this.clearAllHoldVisuals();
      ui.renderArchiveModal();
    }
    if (modalId === 'keyword-gen-modal') {
      game.ensureAtLeastOneDictionary();
      ui.updateUI();
    }
    ui.hideModal(modalId);
  },

  // ==================== TIMER ====================

  toggleTimer() {
    if (!game.timer.enabled) return;
    if (game.timer.timeLeft === 0) game.timer.timeLeft = game.timer.duration;
    game.timer.isActive = !game.timer.isActive;
    game.persist();

    if (game.timer.isActive) {
      audio.play('click');
      const alertOverlay = document.getElementById('timer-alert-overlay');
      if (alertOverlay) alertOverlay.classList.remove('active');

      game.timer.interval = setInterval(() => {
        if (game.timer.timeLeft > 0) {
          game.timer.timeLeft--;
          game.persist();
          if (game.timer.timeLeft < 10 && game.timer.timeLeft > 0) audio.play('hover');
          if (game.timer.timeLeft === 0) {
            audio.play('alarm');
            this.vibrate([120, 60, 120, 60, 240]);
            game.timer.isActive = false;
            if (game.timer.interval) {
              clearInterval(game.timer.interval);
              game.timer.interval = null;
            }
            if (game.timer.alertEnabled) {
              const overlay = document.getElementById('timer-alert-overlay');
              if (overlay) overlay.classList.add('active');
            }
            ui.renderParallelPhase();
            ui.updateTimerUI();
            if (window.lucide) window.lucide.createIcons();
          } else {
            ui.updateTimerUI();
          }
        }
      }, 1000);
    } else {
      audio.play('click');
      if (game.timer.interval) {
        clearInterval(game.timer.interval);
        game.timer.interval = null;
      }
    }
    ui.renderParallelPhase();
    ui.updateTimerUI();
    if (window.lucide) window.lucide.createIcons();
  },

  // ==================== WORD SWAP & MANUAL EDIT ====================

  wordEditorTeam: 'white',

  replaceWord(team, index) {
    this.vibrate(18);
    audio.play('click');
    const { replaced, reshuffled } = game.replaceSingleWord(team, index);
    if (replaced) {
      ui.renderBriefing();
      ui.renderHome();
      if (window.lucide) window.lucide.createIcons();
      if (reshuffled) {
        ui.showToast(translations[game.language].deckReshuffled, 'accent');
      } else {
        ui.showToast(translations[game.language].wordReplaced, 'accent');
      }
    }
  },

  showWordSelector(team = 'white') {
    this.wordEditorTeam = team;
    const container = document.getElementById('word-selector-list');
    if (!container) return;

    const lang = game.language;
    const t = translations[lang];
    const ruList = game.teamWords?.[team] || ['', '', '', ''];
    const enList = game.teamWordsEn?.[team] || ['', '', '', ''];

    container.innerHTML = [0, 1, 2, 3].map(i => `
      <div class="word-editor-card">
        <div class="word-editor-title">${t.wordLabel} #${i + 1}</div>
        <div class="word-editor-field">
          <label>${t.russianLabel}</label>
          <input type="text" class="text-input word-input-ru" data-index="${i}" value="${(ruList[i] || '').replace(/"/g, '&quot;')}" placeholder="${lang === 'ru' ? 'Слово на русском' : 'Russian word'}">
        </div>
        <div class="word-editor-field">
          <label>${t.englishLabel}</label>
          <input type="text" class="text-input word-input-en" data-index="${i}" value="${(enList[i] || '').replace(/"/g, '&quot;')}" placeholder="${lang === 'ru' ? 'Слово на английском' : 'English word'}">
        </div>
      </div>
    `).join('');

    ui.showModal('word-selector-modal');
  },

  saveManualWords() {
    this.vibrate(20);
    const team = this.wordEditorTeam || game.briefingTeam;
    const ruInputs = document.querySelectorAll('.word-input-ru');
    const enInputs = document.querySelectorAll('.word-input-en');
    const newWordsRu = Array.from(ruInputs).map(input => input.value.trim().toUpperCase());
    const newWordsEn = Array.from(enInputs).map(input => input.value.trim().toUpperCase());

    const ruValid = newWordsRu.every(w => w.length > 0);
    const enValid = newWordsEn.every(w => w.length > 0);
    const t = translations[game.language];

    if (ruValid && enValid) {
      game.teamWords[team] = newWordsRu;
      if (!game.teamWordsEn) game.teamWordsEn = { white: [], grey: [] };
      game.teamWordsEn[team] = newWordsEn;
      game.saveTeamWords();
      ui.hideModal('word-selector-modal');
      ui.updateUI();
      ui.showToast(t.wordsSaved, 'accent');
    } else if (!ruValid && !enValid) {
      ui.showToast(t.fillBothLanguages, 'danger');
    } else if (!ruValid) {
      ui.showToast(t.fillRussian, 'danger');
    } else {
      ui.showToast(t.fillEnglish, 'danger');
    }
  }
};

document.addEventListener('DOMContentLoaded', () => controller.init());
