import { SOUND_PATHS } from './constants.js';
const STORAGE_PREFIX = 'dicrip_decoder_companion_v1_';

const HAPTIC_PATTERNS = {
  SHORT: 20,
  MEDIUM: 50,
  SUCCESS: [50, 30, 50, 30, 150],
  ERROR: [200, 100, 200],
  ALARM: [100, 50, 100, 50, 200, 50, 500],
  TICK: 10
};

export const audio = {
  click: new Audio(SOUND_PATHS.CLICK),
  switch: new Audio(SOUND_PATHS.SWITCH),
  pickup: new Audio(SOUND_PATHS.PICKUP),
  hover: new Audio(SOUND_PATHS.HOVER),
  alarm: new Audio(SOUND_PATHS.ALARM),
  context: null,

  init() {
    Object.entries(this).forEach(([key, value]) => {
      if (value instanceof Audio) {
        value.preload = 'auto';
        value.addEventListener('error', () => console.error(`Audio asset failed: ${key}`, value.currentSrc || value.src));
      }
    });
  },
  
  isMuted: localStorage.getItem(STORAGE_PREFIX + 'muted') === 'true',

  play(name) {
    if (['click', 'switch', 'pickup'].includes(name)) {
      this.vibrate(HAPTIC_PATTERNS.SHORT);
    } else if (name === 'alarm') {
      this.vibrate(HAPTIC_PATTERNS.ALARM);
    }

    if (this.isMuted) return;

    if (name === 'success' || name === 'error') {
      this.playTone(name);
      return;
    }

    const s = this[name];
    if (s) {
      s.currentTime = 0;
      if (name === 'hover') {
        s.volume = 0.1;
        s.playbackRate = 4;
      } else {
        s.volume = 0.5;
      }
      s.play().catch(error => console.info(`Sound '${name}' could not play:`, error.message));
    }
  },

  playTone(kind) {
    if (this.isMuted) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      this.context ||= new AudioContextClass();
      if (this.context.state === 'suspended') this.context.resume();
      const notes = kind === 'success' ? [660, 880] : [220, 165];
      const now = this.context.currentTime;
      notes.forEach((frequency, index) => {
        const oscillator = this.context.createOscillator();
        const gain = this.context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, now + index * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.16, now + index * 0.11 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.11 + 0.16);
        oscillator.connect(gain).connect(this.context.destination);
        oscillator.start(now + index * 0.11);
        oscillator.stop(now + index * 0.11 + 0.17);
      });
    } catch (error) {
      console.info(`Sound '${kind}' could not play:`, error.message);
    }
  },

  vibrate(pattern) {
    if ('vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  },

  trigger(type) {
    if (HAPTIC_PATTERNS[type]) {
      this.vibrate(HAPTIC_PATTERNS[type]);
    }
  },

  toggleMute() {
    this.isMuted = !this.isMuted;
    localStorage.setItem(STORAGE_PREFIX + 'muted', this.isMuted);
    this.vibrate(HAPTIC_PATTERNS.MEDIUM);
    return this.isMuted;
  }
};
