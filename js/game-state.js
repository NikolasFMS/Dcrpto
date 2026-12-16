import { allDictionaries } from './DictionarysFolder/index.js';
import { audio } from './audio.js';
import { translations } from './constants.js';

// Strict namespace prefix so sibling GitHub Pages apps on the same origin never collide.
export const APP_NAMESPACE = 'dicrip-decoder-companion-v1';
export const STORAGE_PREFIX = 'dicrip_decoder_companion_v1_';

export const storage = {
  getItem(key) {
    try {
      return localStorage.getItem(STORAGE_PREFIX + key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      localStorage.setItem(STORAGE_PREFIX + key, String(value));
    } catch (err) {
      console.warn('Storage write failed:', key, err);
    }
  },
  removeItem(key) {
    try {
      localStorage.removeItem(STORAGE_PREFIX + key);
    } catch {
      // Ignore storage errors
    }
  }
};

function safeParseJSON(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function normalizeWordKey(wordRU, wordEN) {
  return `${String(wordRU || '').trim().toLowerCase()}|${String(wordEN || '').trim().toLowerCase()}`;
}

export const gameState = {
  language: storage.getItem('language') || 'ru',
  theme: storage.getItem('theme') || 'theme-modern',
  keepScreenAwake: storage.getItem('keep_screen_awake') !== 'false',

  // Guided step-by-step navigation state
  screen: 'home', // 'home' | 'setup' | 'briefing' | 'play' | 'victory'
  savedScreen: 'play', // 'briefing' | 'play' — where Continue resumes
  playMode: storage.getItem('play_mode') || 'paper', // 'paper' | 'digital'
  briefingTeam: 'white', // 'white' | 'grey'
  briefingStage: 'handoff', // 'handoff' | 'reveal'
  roundPhase: 'paper-white-code', // 'paper-white-code' | 'paper-grey-code' | 'paper-parallel' | 'paper-score' | 'digital-code' | 'digital-clues' | 'digital-score'
  victoryTab: 'overview', // 'overview' | 'words'
  notebookTeam: 'grey',
  notebookSlot: 1, // 1..4
  archiveTeam: 'white',
  hasActiveGame: false,

  // Hold-to-reveal & transient privacy states (never persisted as revealed!)
  isRevealed: false,
  isBriefingPeeking: false,
  isBriefingEditUnlocked: false,
  isPeekModalRevealed: false,
  peekTeam: 'white',
  peekIncludeCode: false,
  isArchivePeeking: false,
  challengeDetailTeam: null,

  // Core match state
  round: 1,
  whiteDeck: [],
  greyDeck: [],
  currentTeam: 'white',
  scores: {
    white: { intercept: 0, miss: 0 },
    grey: { intercept: 0, miss: 0 }
  },
  interceptRounds: { white: [], grey: [] },
  isGameOver: false,
  securityAlert: false,
  lastPoint: null,
  gameLog: [],
  associationTimes: { white: [], grey: [] },
  roundStartTime: null,
  teamWords: { white: [], grey: [] },
  teamWordsEn: { white: [], grey: [] },
  currentWordIndices: [],
  teamClues: {
    white: { 1: [], 2: [], 3: [], 4: [] },
    grey: { 1: [], 2: [], 3: [], 4: [] }
  },
  timer: {
    enabled: storage.getItem('timer_enabled') !== 'false',
    timeLeft: Number(storage.getItem('timer_duration')) || 60,
    duration: Number(storage.getItem('timer_duration')) || 60,
    customDuration: storage.getItem('timer_custom') ? Number(storage.getItem('timer_custom')) : null,
    isActive: false,
    showSettings: false,
    interval: null,
    alertEnabled: storage.getItem('timer_alert') !== 'false'
  },

  // Dictionaries & non-repeating drawn-words memory
  availableDictionaries: [],
  usedWordKeys: [], // Persisted list of already drawn words so they never repeat until exhausted
  lastDeckReshuffled: false,

  // Challenge Mode
  challengeMode: storage.getItem('challenge_mode') === 'true',
  challengeSetting: storage.getItem('challenge_setting') || 'bothTeams',
  enabledChallenges: safeParseJSON(storage.getItem('enabled_challenges'), null) || [
    'doubleIntercept', 'suddenDeath', 'backupChannel', 'adjectivesOnly',
    'blindGuess', 'blitz', 'antonymsOnly', 'rhymeTime', 'noVowels', 'actionOnly',
    'mirrorHints', 'shortWords', 'alliteration', 'echoSynonyms', 'movieMode',
    'sameLetter', 'doubleWord', 'questionMode', 'soundAlike', 'categoryMode',
    'metaphorMode', 'storyMode', 'alphabetOrder', 'growingWords', 'shrinkingWords'
  ],
  roundChallenges: {},

  init() {
    this.loadDictionarySettings();
    this.loadUsedWords();
    const hasProgress = this.loadGameProgress();
    this.hasActiveGame = hasProgress;

    if (hasProgress) {
      this.loadTeamWords();
      this.loadTeamClues();
      if (this.challengeMode && !this.roundChallenges[this.round]) {
        this.generateChallengesForRound(this.round);
      }
      // Restore screen if we just returned from an in-app reinstall
      const resumeFlag = sessionStorage.getItem(STORAGE_PREFIX + 'reinstall_resume');
      if (resumeFlag) {
        sessionStorage.removeItem(STORAGE_PREFIX + 'reinstall_resume');
        const resumeData = safeParseJSON(resumeFlag, null);
        if (resumeData && ['setup', 'briefing', 'play'].includes(resumeData.screen)) {
          this.screen = resumeData.screen;
          if (resumeData.briefingTeam) this.briefingTeam = resumeData.briefingTeam;
          if (resumeData.briefingStage) this.briefingStage = resumeData.briefingStage;
          if (resumeData.roundPhase) this.roundPhase = resumeData.roundPhase;
        } else {
          this.screen = 'home';
        }
      } else {
        // Default landing is the Home screen with Continue / New / Delete buttons
        this.screen = 'home';
      }
    } else {
      const resumeFlag = sessionStorage.getItem(STORAGE_PREFIX + 'reinstall_resume');
      if (resumeFlag) {
        sessionStorage.removeItem(STORAGE_PREFIX + 'reinstall_resume');
        const resumeData = safeParseJSON(resumeFlag, null);
        this.screen = resumeData?.screen === 'setup' ? 'setup' : 'home';
      } else {
        this.screen = 'home';
      }
    }
  },

  hideAllSecrets() {
    this.isRevealed = false;
    this.isBriefingPeeking = false;
    this.isBriefingEditUnlocked = false;
    this.isPeekModalRevealed = false;
    this.isArchivePeeking = false;
  },

  setPlayMode(mode) {
    if (mode !== 'paper' && mode !== 'digital') return;
    this.playMode = mode;
    storage.setItem('play_mode', mode);
  },

  setTimerEnabled(enabled) {
    this.timer.enabled = Boolean(enabled);
    storage.setItem('timer_enabled', String(this.timer.enabled));
    if (!this.timer.enabled) {
      this.resetTimer();
    } else if (this.hasActiveGame) {
      this.saveGameProgress();
    }
  },

  setTimerDuration(seconds, isCustom = false) {
    this.timer.enabled = true;
    this.timer.duration = seconds;
    this.timer.customDuration = isCustom ? seconds : null;
    storage.setItem('timer_enabled', 'true');
    storage.setItem('timer_duration', String(seconds));
    if (isCustom) storage.setItem('timer_custom', String(seconds));
    else storage.removeItem('timer_custom');
    this.resetTimer();
  },

  setTimerAlertEnabled(enabled) {
    this.timer.alertEnabled = Boolean(enabled);
    storage.setItem('timer_alert', String(this.timer.alertEnabled));
    if (this.hasActiveGame) this.saveGameProgress();
  },

  addBonusTime(seconds) {
    if (!this.timer.enabled) return;
    this.timer.timeLeft = Math.min(600, this.timer.timeLeft + seconds);
    const alertOverlay = document.getElementById('timer-alert-overlay');
    if (alertOverlay && this.timer.timeLeft > 0) alertOverlay.classList.remove('active');
    if (this.hasActiveGame) this.saveGameProgress();
  },

  saveGameProgress() {
    if (!this.hasActiveGame || this.screen === 'victory') return;
    const activeScreen = ['briefing', 'play'].includes(this.screen) ? this.screen : this.savedScreen;
    this.savedScreen = ['briefing', 'play'].includes(activeScreen) ? activeScreen : 'play';

    const data = {
      round: this.round,
      playMode: this.playMode,
      savedScreen: this.savedScreen,
      briefingTeam: this.briefingTeam,
      briefingStage: this.briefingStage,
      roundPhase: this.roundPhase,
      scores: this.scores,
      interceptRounds: this.interceptRounds,
      gameLog: this.gameLog,
      associationTimes: this.associationTimes,
      isGameOver: this.isGameOver,
      currentTeam: this.currentTeam,
      roundChallenges: this.roundChallenges,
      whiteDeck: this.whiteDeck,
      greyDeck: this.greyDeck,
      notebookTeam: this.notebookTeam,
      notebookSlot: this.notebookSlot,
      savedAt: Date.now(),
      roundStartTime: this.roundStartTime,
      timer: {
        enabled: this.timer.enabled,
        timeLeft: this.timer.timeLeft,
        duration: this.timer.duration,
        customDuration: this.timer.customDuration,
        isActive: this.timer.isActive,
        alertEnabled: this.timer.alertEnabled,
        deadline: this.timer.isActive ? Date.now() + this.timer.timeLeft * 1000 : null
      }
    };
    storage.setItem('game_progress', JSON.stringify(data));
  },

  loadGameProgress() {
    const saved = storage.getItem('game_progress');
    if (!saved) return false;
    const data = safeParseJSON(saved, null);
    if (!data || !Array.isArray(data.whiteDeck) || data.whiteDeck.length === 0) {
      return false;
    }

    this.round = data.round || 1;
    this.playMode = (data.playMode === 'paper' || data.playMode === 'digital') ? data.playMode : this.playMode;
    this.savedScreen = ['briefing', 'play'].includes(data.savedScreen) ? data.savedScreen : 'play';
    this.briefingTeam = data.briefingTeam === 'grey' ? 'grey' : 'white';
    this.briefingStage = data.briefingStage === 'reveal' ? 'reveal' : 'handoff';
    this.scores = data.scores || {
      white: { intercept: 0, miss: 0 },
      grey: { intercept: 0, miss: 0 }
    };
    this.interceptRounds = data.interceptRounds || { white: [], grey: [] };
    this.gameLog = data.gameLog || [];
    this.associationTimes = data.associationTimes || { white: [], grey: [] };
    this.isGameOver = Boolean(data.isGameOver);
    this.currentTeam = data.currentTeam === 'grey' ? 'grey' : 'white';
    this.roundChallenges = data.roundChallenges || {};
    this.whiteDeck = data.whiteDeck;
    this.greyDeck = Array.isArray(data.greyDeck) && data.greyDeck.length > 0 ? data.greyDeck : this.generateDeck();
    this.notebookTeam = data.notebookTeam || (this.currentTeam === 'white' ? 'grey' : 'white');
    this.notebookSlot = data.notebookSlot || 1;

    const validPaperPhases = ['paper-white-code', 'paper-grey-code', 'paper-parallel', 'paper-score'];
    const validDigitalPhases = ['digital-code', 'digital-clues', 'digital-score'];
    if (this.playMode === 'paper') {
      this.roundPhase = validPaperPhases.includes(data.roundPhase) ? data.roundPhase : 'paper-white-code';
    } else {
      this.roundPhase = validDigitalPhases.includes(data.roundPhase) ? data.roundPhase : 'digital-code';
    }

    this.hideAllSecrets();
    this.roundStartTime = data.roundStartTime || Date.now();

    if (data.timer) {
      this.timer.enabled = data.timer.enabled !== false;
      this.timer.duration = data.timer.duration || 60;
      this.timer.customDuration = data.timer.customDuration ?? null;
      this.timer.alertEnabled = data.timer.alertEnabled !== false;
      this.timer.timeLeft = typeof data.timer.timeLeft === 'number' ? data.timer.timeLeft : this.timer.duration;
      this.timer.isActive = false;
      this.timer.interval = null;
      if (this.timer.enabled && data.timer.isActive && data.timer.deadline) {
        this.timer.timeLeft = Math.max(0, Math.ceil((data.timer.deadline - Date.now()) / 1000));
        this.timer.isActive = this.timer.timeLeft > 0;
      }
    }

    return true;
  },

  clearSavedMatchStorage() {
    // Remove ONLY active match keys (keep settings, dictionaries, and used words deck!)
    storage.removeItem('game_progress');
    storage.removeItem('team_words_ru');
    storage.removeItem('team_words_en');
    storage.removeItem('word_indices');
    storage.removeItem('team_clues');
  },

  deleteSavedGame() {
    this.resetTimer();
    this.hasActiveGame = false;
    this.screen = 'home';
    this.savedScreen = 'play';
    this.briefingTeam = 'white';
    this.briefingStage = 'handoff';
    this.roundPhase = this.playMode === 'paper' ? 'paper-white-code' : 'digital-code';
    this.round = 1;
    this.currentTeam = 'white';
    this.whiteDeck = [];
    this.greyDeck = [];
    this.hideAllSecrets();
    this.isGameOver = false;
    this.securityAlert = false;
    this.lastPoint = null;
    this.gameLog = [];
    this.associationTimes = { white: [], grey: [] };
    this.scores = {
      white: { intercept: 0, miss: 0 },
      grey: { intercept: 0, miss: 0 }
    };
    this.interceptRounds = { white: [], grey: [] };
    this.teamWords = { white: [], grey: [] };
    this.teamWordsEn = { white: [], grey: [] };
    this.currentWordIndices = [];
    this.teamClues = {
      white: { 1: [], 2: [], 3: [], 4: [] },
      grey: { 1: [], 2: [], 3: [], 4: [] }
    };
    this.roundChallenges = {};

    this.clearSavedMatchStorage();
  },

  // --- Used Words Non-Repeating Deck ---

  loadUsedWords() {
    const saved = safeParseJSON(storage.getItem('used_words'), []);
    this.usedWordKeys = Array.isArray(saved) ? saved : [];
  },

  saveUsedWords() {
    storage.setItem('used_words', JSON.stringify(this.usedWordKeys));
  },

  resetUsedWords() {
    // Keep currently active table words in used set only if an active game is running,
    // or clear completely so the entire deck is fresh.
    this.usedWordKeys = [];
    if (this.hasActiveGame) {
      this.getCurrentTableWordKeys().forEach(k => this.usedWordKeys.push(k));
    }
    this.saveUsedWords();
  },

  getCurrentTableWordKeys() {
    const keys = new Set();
    ['white', 'grey'].forEach(team => {
      const ruList = this.teamWords[team] || [];
      const enList = this.teamWordsEn[team] || [];
      for (let i = 0; i < ruList.length; i++) {
        const k = normalizeWordKey(ruList[i], enList[i]);
        if (k !== '|') keys.add(k);
      }
    });
    return keys;
  },

  buildActiveDictionaryPool() {
    const seen = new Set();
    const pool = [];

    const addFromDict = (dict) => {
      const count = Math.min(dict.keywords.ru.length, dict.keywords.en.length);
      for (let i = 0; i < count; i++) {
        const wordRU = dict.keywords.ru[i];
        const wordEN = dict.keywords.en[i];
        const key = normalizeWordKey(wordRU, wordEN);
        if (!seen.has(key)) {
          seen.add(key);
          pool.push({ dictId: dict.id, index: i, wordRU, wordEN, key });
        }
      }
    };

    this.availableDictionaries.forEach(dict => {
      if (dict.checked) addFromDict(dict);
    });

    if (pool.length === 0) {
      const fallback = this.availableDictionaries.find(d => d.id === 'decrypto_base_en_set') || this.availableDictionaries[0];
      if (fallback) addFromDict(fallback);
    }

    return pool;
  },

  getDeckStats() {
    const pool = this.buildActiveDictionaryPool();
    const usedSet = new Set(this.usedWordKeys);
    let usedInActive = 0;
    for (const item of pool) {
      if (usedSet.has(item.key)) usedInActive++;
    }
    const total = pool.length;
    const remaining = Math.max(0, total - usedInActive);
    return { total, used: usedInActive, remaining };
  },

  drawUniqueFromDeck(count, excludeKeys = new Set()) {
    const pool = this.buildActiveDictionaryPool();
    if (pool.length === 0) return { items: [], reshuffled: false };

    const usedSet = new Set(this.usedWordKeys);
    const chosen = [];
    const chosenKeys = new Set(excludeKeys);
    let reshuffled = false;

    const pickFrom = (candidates) => {
      shuffleInPlace(candidates);
      for (const item of candidates) {
        if (chosen.length >= count) break;
        if (!chosenKeys.has(item.key)) {
          chosen.push(item);
          chosenKeys.add(item.key);
        }
      }
    };

    // 1. First draw strictly from unused words
    const unused = pool.filter(item => !usedSet.has(item.key) && !chosenKeys.has(item.key));
    pickFrom(unused);

    // 2. If deck ran out before reaching count, reshuffle the active pool and continue
    if (chosen.length < count) {
      reshuffled = true;
      // Remove all active pool keys from usedWordKeys so the deck starts fresh
      const activePoolKeys = new Set(pool.map(p => p.key));
      this.usedWordKeys = this.usedWordKeys.filter(k => !activePoolKeys.has(k));

      const freshPool = pool.filter(item => !chosenKeys.has(item.key));
      pickFrom(freshPool);
    }

    // Record newly drawn words as used so they won't repeat
    const updatedUsedSet = new Set(this.usedWordKeys);
    chosen.forEach(item => updatedUsedSet.add(item.key));
    this.usedWordKeys = Array.from(updatedUsedSet);
    this.saveUsedWords();
    this.lastDeckReshuffled = reshuffled;

    return { items: chosen, reshuffled };
  },

  // --- Keywords ---

  loadTeamWords() {
    const savedRu = safeParseJSON(storage.getItem('team_words_ru'), null);
    const savedEn = safeParseJSON(storage.getItem('team_words_en'), null);
    const savedIndices = safeParseJSON(storage.getItem('word_indices'), null);

    if (savedRu && Array.isArray(savedRu.white) && savedRu.white.length === 4) {
      this.teamWords = savedRu;
      this.teamWordsEn = (savedEn && Array.isArray(savedEn.white) && savedEn.white.length === 4)
        ? savedEn
        : savedRu;
      this.currentWordIndices = Array.isArray(savedIndices) ? savedIndices : [];
    } else if (Array.isArray(savedIndices) && savedIndices.length === 8) {
      this.currentWordIndices = savedIndices;
      this.updateTeamWordsFromIndices();
    } else {
      this.generateNewKeywords();
    }
  },

  saveTeamWords() {
    storage.setItem('team_words_ru', JSON.stringify(this.teamWords));
    storage.setItem('team_words_en', JSON.stringify(this.teamWordsEn));
    storage.setItem('word_indices', JSON.stringify(this.currentWordIndices));
  },

  generateNewKeywords() {
    const { items, reshuffled } = this.drawUniqueFromDeck(8, new Set());
    this.currentWordIndices = items.map(item => ({ dictId: item.dictId, index: item.index }));
    this.teamWords = {
      white: items.slice(0, 4).map(i => i.wordRU),
      grey: items.slice(4, 8).map(i => i.wordRU)
    };
    this.teamWordsEn = {
      white: items.slice(0, 4).map(i => i.wordEN),
      grey: items.slice(4, 8).map(i => i.wordEN)
    };
    this.saveTeamWords();
    return { reshuffled };
  },

  replaceSingleWord(team, index) {
    const excludeKeys = this.getCurrentTableWordKeys();
    const { items, reshuffled } = this.drawUniqueFromDeck(1, excludeKeys);
    if (items.length === 0) return { replaced: false, reshuffled: false };

    const picked = items[0];
    if (!this.teamWords[team]) this.teamWords[team] = ['', '', '', ''];
    if (!this.teamWordsEn[team]) this.teamWordsEn[team] = ['', '', '', ''];

    this.teamWords[team][index] = picked.wordRU;
    this.teamWordsEn[team][index] = picked.wordEN;

    const globalIdx = team === 'white' ? index : index + 4;
    if (!Array.isArray(this.currentWordIndices)) this.currentWordIndices = [];
    this.currentWordIndices[globalIdx] = { dictId: picked.dictId, index: picked.index };

    this.saveTeamWords();
    return { replaced: true, reshuffled };
  },

  updateTeamWordsFromIndices() {
    const getWord = (idxObj, lang) => {
      const dict = this.availableDictionaries.find(d => d.id === idxObj.dictId);
      return dict ? (dict.keywords[lang][idxObj.index] || '') : '';
    };

    this.teamWords = {
      white: this.currentWordIndices.slice(0, 4).map(idx => getWord(idx, 'ru')),
      grey: this.currentWordIndices.slice(4, 8).map(idx => getWord(idx, 'ru'))
    };
    this.teamWordsEn = {
      white: this.currentWordIndices.slice(0, 4).map(idx => getWord(idx, 'en')),
      grey: this.currentWordIndices.slice(4, 8).map(idx => getWord(idx, 'en'))
    };
  },

  getCurrentTeamWords() {
    return this.language === 'ru' ? this.teamWords : this.teamWordsEn;
  },

  // --- Challenge Mode ---

  toggleChallenge(challengeKey) {
    const index = this.enabledChallenges.indexOf(challengeKey);
    if (index === -1) {
      this.enabledChallenges.push(challengeKey);
    } else if (this.enabledChallenges.length > 1) {
      this.enabledChallenges.splice(index, 1);
    }
    storage.setItem('enabled_challenges', JSON.stringify(this.enabledChallenges));
    if (this.challengeMode && this.hasActiveGame) {
      this.generateChallengesForRound(this.round);
    }
  },

  toggleChallengeMode() {
    this.challengeMode = !this.challengeMode;
    storage.setItem('challenge_mode', this.challengeMode);
    if (this.challengeMode && this.hasActiveGame) {
      this.generateChallengesForRound(this.round);
    } else {
      this.roundChallenges = {};
      if (this.hasActiveGame) this.saveGameProgress();
    }
  },

  setChallengeSetting(setting) {
    this.challengeSetting = setting;
    storage.setItem('challenge_setting', setting);
    if (this.challengeMode && this.hasActiveGame) {
      this.generateChallengesForRound(this.round);
    }
  },

  generateChallengesForRound(round) {
    const pool = this.enabledChallenges.length > 0 ? this.enabledChallenges : [
      'doubleIntercept', 'suddenDeath', 'backupChannel', 'adjectivesOnly',
      'blindGuess', 'blitz', 'antonymsOnly', 'rhymeTime', 'noVowels', 'actionOnly'
    ];
    const getRandom = () => pool[Math.floor(Math.random() * pool.length)];

    if (!this.roundChallenges[round]) {
      this.roundChallenges[round] = { white: null, grey: null };
    }

    switch (this.challengeSetting) {
      case 'eachTeam':
        this.roundChallenges[round].white = getRandom();
        this.roundChallenges[round].grey = getRandom();
        break;
      case 'bothTeams': {
        const common = getRandom();
        this.roundChallenges[round].white = common;
        this.roundChallenges[round].grey = common;
        break;
      }
      case 'probability30':
        if (Math.random() < 0.3) {
          const commonProb = getRandom();
          this.roundChallenges[round].white = commonProb;
          this.roundChallenges[round].grey = commonProb;
        } else {
          this.roundChallenges[round].white = null;
          this.roundChallenges[round].grey = null;
        }
        break;
      case 'probability20Each':
        this.roundChallenges[round].white = Math.random() < 0.2 ? getRandom() : null;
        this.roundChallenges[round].grey = Math.random() < 0.2 ? getRandom() : null;
        break;
    }
    this.saveGameProgress();
  },

  getChallengeForTeam(team) {
    if (!this.challengeMode || !this.roundChallenges[this.round]) return null;
    return this.roundChallenges[this.round][team] || null;
  },

  getCurrentChallenge() {
    return this.getChallengeForTeam(this.currentTeam);
  },

  // --- Clues / Notebook ---

  loadTeamClues() {
    const saved = storage.getItem('team_clues');
    if (saved) {
      const parsed = safeParseJSON(saved, null);
      if (parsed && parsed.white && parsed.grey) {
        ['white', 'grey'].forEach(team => {
          [1, 2, 3, 4].forEach(num => {
            if (Array.isArray(parsed[team][num])) {
              parsed[team][num] = parsed[team][num].map(clue =>
                typeof clue === 'string' ? { text: clue, round: 1, status: 'normal' } : clue
              );
            } else {
              parsed[team][num] = [];
            }
          });
        });
        this.teamClues = parsed;
      }
    }
  },

  saveTeamClues() {
    storage.setItem('team_clues', JSON.stringify(this.teamClues));
  },

  addClue(team, number, text) {
    if (!text || !text.trim()) return;
    this.teamClues[team][number].push({
      text: text.trim(),
      round: this.round,
      status: 'normal'
    });
    this.saveTeamClues();
  },

  toggleClueStatus(team, number, index, status) {
    const clue = this.teamClues[team][number][index];
    if (clue) {
      clue.status = clue.status === status ? 'normal' : status;
      this.saveTeamClues();
    }
  },

  removeClue(team, number, index) {
    this.teamClues[team][number].splice(index, 1);
    this.saveTeamClues();
  },

  // --- Dictionaries ---

  loadDictionarySettings() {
    this.availableDictionaries = JSON.parse(JSON.stringify(allDictionaries));
    const savedSettings = safeParseJSON(storage.getItem('dictionary_settings'), null);
    if (savedSettings) {
      this.availableDictionaries.forEach(dict => {
        if (Object.prototype.hasOwnProperty.call(savedSettings, dict.id)) {
          dict.checked = Boolean(savedSettings[dict.id]);
        }
      });
    }
  },

  saveDictionarySettings() {
    const settings = {};
    this.availableDictionaries.forEach(dict => {
      settings[dict.id] = dict.checked;
    });
    storage.setItem('dictionary_settings', JSON.stringify(settings));
  },

  toggleDictionary(id) {
    const dict = this.availableDictionaries.find(d => d.id === id);
    if (dict) {
      dict.checked = !dict.checked;
      this.saveDictionarySettings();
    }
  },

  ensureAtLeastOneDictionary() {
    const checkedCount = this.availableDictionaries.filter(d => d.checked).length;
    if (checkedCount === 0) {
      const baseDict = this.availableDictionaries.find(d => d.id === 'decrypto_base_en_set') || this.availableDictionaries[0];
      if (baseDict) {
        baseDict.checked = true;
        this.saveDictionarySettings();
      }
    }
  },

  // --- Code Decks & Match Lifecycle ---

  generateDeck() {
    const digits = [1, 2, 3, 4];
    const permutations = [];
    for (let i = 0; i < digits.length; i++) {
      for (let j = 0; j < digits.length; j++) {
        for (let k = 0; k < digits.length; k++) {
          if (i !== j && i !== k && j !== k) {
            permutations.push(`${digits[i]}.${digits[j]}.${digits[k]}`);
          }
        }
      }
    }
    return shuffleInPlace(permutations);
  },

  startNewGame() {
    this.ensureAtLeastOneDictionary();
    this.whiteDeck = this.generateDeck();
    this.greyDeck = this.generateDeck();
    this.round = 1;
    this.currentTeam = 'white';
    this.briefingTeam = 'white';
    this.briefingStage = 'handoff';
    this.notebookTeam = 'grey';
    this.notebookSlot = 1;
    this.archiveTeam = 'white';
    this.hideAllSecrets();
    this.isGameOver = false;
    this.securityAlert = false;
    this.lastPoint = null;
    this.gameLog = [];
    this.associationTimes = { white: [], grey: [] };
    this.roundStartTime = Date.now();
    this.scores = {
      white: { intercept: 0, miss: 0 },
      grey: { intercept: 0, miss: 0 }
    };
    this.interceptRounds = { white: [], grey: [] };
    this.teamClues = {
      white: { 1: [], 2: [], 3: [], 4: [] },
      grey: { 1: [], 2: [], 3: [], 4: [] }
    };
    this.hasActiveGame = true;
    this.screen = 'briefing';
    this.savedScreen = 'briefing';
    this.victoryTab = 'overview';
    this.roundPhase = this.playMode === 'paper' ? 'paper-white-code' : 'digital-code';
    this.saveTeamClues();
    this.resetTimer();
    this.roundChallenges = {};
    if (this.challengeMode) this.generateChallengesForRound(this.round);
    const { reshuffled } = this.generateNewKeywords();
    this.saveGameProgress();
    return { reshuffled };
  },

  advanceToNextRound() {
    if (this.round >= 24) return false;
    this.round++;
    this.currentTeam = 'white';
    this.notebookTeam = 'grey';
    this.hideAllSecrets();
    this.roundStartTime = Date.now();
    this.roundPhase = this.playMode === 'paper' ? 'paper-white-code' : 'digital-code';
    this.resetTimer();
    if (this.challengeMode && !this.roundChallenges[this.round]) {
      this.generateChallengesForRound(this.round);
    }
    this.saveGameProgress();
    return true;
  },

  persist() {
    if (this.hasActiveGame && this.screen !== 'victory') {
      this.saveGameProgress();
      this.saveTeamWords();
      this.saveTeamClues();
    }
    this.saveUsedWords();
    this.saveDictionarySettings();
  },

  updateScore(team, type, delta) {
    const newVal = this.scores[team][type] + delta;
    if (newVal >= 0 && newVal <= 2) {
      this.scores[team][type] = newVal;

      if (delta > 0) {
        this.lastPoint = { team, type };
        this.gameLog.push({
          round: this.round,
          team,
          type,
          delta
        });
      } else {
        const logIdx = this.gameLog.findLastIndex(
          entry => entry.team === team && entry.type === type && entry.round === this.round
        );
        if (logIdx !== -1) this.gameLog.splice(logIdx, 1);
      }

      if (type === 'intercept') {
        if (delta > 0) {
          this.interceptRounds[team].push(this.round);
          audio.trigger('SUCCESS');
          audio.play('success');
        } else {
          const idx = this.interceptRounds[team].indexOf(this.round);
          if (idx !== -1) this.interceptRounds[team].splice(idx, 1);
        }
      } else if (type === 'miss' && delta > 0) {
        audio.trigger('ERROR');
        audio.play('error');
      }

      this.isGameOver = (
        this.scores.white.intercept >= 2 ||
        this.scores.grey.intercept >= 2 ||
        this.scores.white.miss >= 2 ||
        this.scores.grey.miss >= 2
      );
      this.saveGameProgress();
    }
  },

  getMatchOutcome() {
    const w = this.scores.white;
    const g = this.scores.grey;
    const wWin = w.intercept >= 2 || g.miss >= 2;
    const gWin = g.intercept >= 2 || w.miss >= 2;
    if (!wWin && !gWin) return null;

    if (wWin && !gWin) {
      return {
        winner: 'white',
        reason: w.intercept >= 2 ? 'intercepts' : 'opponentMiss'
      };
    }
    if (gWin && !wWin) {
      return {
        winner: 'grey',
        reason: g.intercept >= 2 ? 'intercepts' : 'opponentMiss'
      };
    }
    // Both teams reached a game-ending threshold in the same round -> Decrypto tiebreaker
    const wNet = w.intercept - w.miss;
    const gNet = g.intercept - g.miss;
    if (wNet > gNet) return { winner: 'white', reason: 'tiebreak' };
    if (gNet > wNet) return { winner: 'grey', reason: 'tiebreak' };
    return { winner: 'draw', reason: 'draw' };
  },

  undoGameOver() {
    if (this.lastPoint) {
      this.updateScore(this.lastPoint.team, this.lastPoint.type, -1);
      this.lastPoint = null;
    }
  },

  recordAssociationTime(team) {
    if (this.roundStartTime) {
      const duration = Date.now() - this.roundStartTime;
      const alreadyRecorded = this.associationTimes[team].some(t => t.round === this.round);
      if (duration > 1000 && !alreadyRecorded) {
        this.associationTimes[team].push({ round: this.round, time: duration });
      }
    }
  },

  resetTimer() {
    this.timer.isActive = false;
    if (this.timer.interval) {
      clearInterval(this.timer.interval);
      this.timer.interval = null;
    }
    this.timer.timeLeft = this.timer.duration;
    const alertOverlay = document.getElementById('timer-alert-overlay');
    if (alertOverlay) alertOverlay.classList.remove('active');
    if (this.hasActiveGame) this.saveGameProgress();
  },

  toggleLanguage() {
    this.language = this.language === 'ru' ? 'en' : 'ru';
    storage.setItem('language', this.language);
  },

  setTheme(themeName) {
    this.theme = themeName;
    storage.setItem('theme', themeName);
  },

  toggleKeepScreenAwake() {
    this.keepScreenAwake = !this.keepScreenAwake;
    storage.setItem('keep_screen_awake', String(this.keepScreenAwake));
    return this.keepScreenAwake;
  },

  toggleAllChallenges() {
    const t = translations[this.language];
    const allKeys = Object.keys(t.challenges);
    if (this.enabledChallenges.length === allKeys.length) {
      this.enabledChallenges = [allKeys[0]];
    } else {
      this.enabledChallenges = allKeys;
    }
    storage.setItem('enabled_challenges', JSON.stringify(this.enabledChallenges));
  }
};
