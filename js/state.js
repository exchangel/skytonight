// settings stay in this browser. in a private tab localStorage may be blocked, then the defaults are
// used

import { DEFAULT_EQUIPMENT_ID } from '../core/equipment.js';

const STORAGE_KEY = 'skytonight:prefs:v1';

export const DEFAULT_PREFS = {
  locations: [], // [{ id, name, lat, lon, elevation, bortle, timezone }]
  activeLocationId: null,
  equipmentId: DEFAULT_EQUIPMENT_ID,
  customEquipment: { aperture: 150, focalLength: 750, eyepieces: [25, 10] },
  untilHour: null, // null = sabaha kadar
  theme: 'dark', // 'dark' | 'red'
  lang: null, // null: the language of the browser
  list: { category: 'all', onlyVisible: true, sort: 'best' },
  notify: { name: '', email: '', threshold: 75, aurora: 'eye' }, // aurora: 'eye' | 'camera' | 'off'
  reminders: [], // [{ id, time (ISO), title }]
  subscription: { token: '', email: '', settings: null }, // what the subscription server knows
};

export function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_PREFS);
    const saved = JSON.parse(raw);
    // fills in fields that are new. ntfy is no longer used
    const { ntfy, ...notify } = saved.notify || {};
    return {
      ...structuredClone(DEFAULT_PREFS),
      ...saved,
      list: { ...DEFAULT_PREFS.list, ...(saved.list || {}) },
      notify: { ...DEFAULT_PREFS.notify, ...notify },
      customEquipment: { ...DEFAULT_PREFS.customEquipment, ...(saved.customEquipment || {}) },
      reminders: Array.isArray(saved.reminders) ? saved.reminders : [],
      subscription: { ...DEFAULT_PREFS.subscription, ...(saved.subscription || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_PREFS);
  }
}

export function savePrefs(prefs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // storage is full or blocked
  }
}

export function makeId() {
  return Math.random().toString(36).slice(2, 10);
}
