/**
 * equipment.js — Gözlem ekipmanı ön ayarları ve optik hesaplar.
 *
 * Temel formüller:
 *  - Büyütme            = teleskop odak uzunluğu / göz merceği odak uzunluğu
 *  - Gerçek görüş alanı = mercek görünür alanı (AFOV) / büyütme
 *  - Çıkış göz bebeği   = açıklık / büyütme (mm)
 *  - Dawes limiti       = 116 / açıklık(mm)  [yay saniyesi] → ayırabileceği en yakın çift yıldız
 *  - Maks. faydalı büyütme ≈ 2 × açıklık(mm)  (pratikte atmosfer çoğu gece 150×'i sınırlar)
 *  - Limit kadir kazancı ≈ 5·log10(D / 7mm)  (göz bebeği ~7 mm'ye göre topladığı ışık)
 */

import { t } from './i18n.js';
import { formatNumber } from './format.js';

/**
 * Hazır ekipmanlar. `omegon130` varsayılandır (yaygın bir başlangıç teleskobu).
 * `name` bir getter: seçili dile göre okunur ("Çıplak göz" / "Naked eye").
 */
export const EQUIPMENT_PRESETS = [
  {
    id: 'eye',
    get name() { return t('eq.eye'); },
    get short() { return t('eq.eye.short'); },
    kind: 'eye',
    aperture: 7,
  },
  {
    id: 'bino10x50',
    get name() { return t('eq.bino'); },
    short: '10×50',
    kind: 'binocular',
    aperture: 50,
    magnification: 10,
    fov: 6.5,
  },
  {
    id: 'refractor80',
    get name() { return t('eq.refractor'); },
    short: '80 mm',
    kind: 'refractor',
    aperture: 80,
    focalLength: 600,
    eyepieces: [25, 10],
  },
  {
    id: 'omegon130',
    name: 'Omegon N 130/920 EQ-2',
    short: '130/920',
    kind: 'newton',
    aperture: 130,
    focalLength: 920,
    eyepieces: [25, 10],
    mount: 'eq-manual',
  },
  {
    id: 'dob200',
    get name() { return t('eq.dobson'); },
    short: '200 mm',
    kind: 'dobson',
    aperture: 200,
    focalLength: 1200,
    eyepieces: [25, 10],
  },
];

export const DEFAULT_EQUIPMENT_ID = 'omegon130';

/** Set merceklerinin çoğu Plössl/Kellner türüdür: görünür alan ~52°. */
export const EYEPIECE_AFOV = 52;

/**
 * Kimliğe göre ekipmanı bulur. 'custom' için kullanıcı ayarlarındaki değerler kullanılır.
 * @param {string} id
 * @param {{aperture:number, focalLength:number, eyepieces:number[]}} [custom]
 */
export function resolveEquipment(id, custom) {
  if (id === 'custom' && custom && custom.aperture > 0) {
    return {
      id: 'custom',
      name: t('eq.custom.named', { aperture: custom.aperture, focal: custom.focalLength || '?' }),
      short: `${custom.aperture} mm`,
      kind: 'telescope',
      aperture: Number(custom.aperture),
      focalLength: Number(custom.focalLength) || Number(custom.aperture) * 7,
      eyepieces: (custom.eyepieces && custom.eyepieces.length ? custom.eyepieces : [25, 10]).map(Number),
    };
  }
  return EQUIPMENT_PRESETS.find((e) => e.id === id) || EQUIPMENT_PRESETS.find((e) => e.id === DEFAULT_EQUIPMENT_ID);
}

export function isTelescope(eq) {
  return eq.kind !== 'eye' && eq.kind !== 'binocular';
}

/**
 * Çıplak göze göre kaç kadir daha sönük yıldız gösterebilir?
 * Ayna/mercek kayıpları ve Newton'daki ikincil ayna gölgesi için küçük bir düşüş uygulanır.
 */
export function limitingMagnitudeGain(eq) {
  if (eq.kind === 'eye') return 0;
  const loss = eq.kind === 'binocular' ? 0.3 : 0.5;
  return 5 * Math.log10(eq.aperture / 7) - loss;
}

/**
 * Ayırma gücü (yay saniyesi). Çıplak göz için ~60" (keskin göz). Dürbünde büyütme düşük
 * olduğundan pratik sınır göz/büyütme ile belirlenir.
 */
export function resolutionLimitArcsec(eq) {
  if (eq.kind === 'eye') return 60;
  if (eq.kind === 'binocular') return Math.max(116 / eq.aperture, 60 / (eq.magnification || 10));
  return 116 / eq.aperture;
}

export function maxUsefulMagnification(eq) {
  return isTelescope(eq) ? 2 * eq.aperture : (eq.magnification || 1);
}

/**
 * Teleskobun her göz merceğiyle verdiği görüntü.
 * @returns {Array<{eyepiece:number, magnification:number, fovDeg:number, exitPupil:number}>}
 *          düşük büyütmeden yükseğe sıralı
 */
export function eyepieceViews(eq) {
  if (!isTelescope(eq)) return [];
  return eq.eyepieces
    .map((ep) => {
      const magnification = eq.focalLength / ep;
      return {
        eyepiece: ep,
        magnification,
        fovDeg: EYEPIECE_AFOV / magnification,
        exitPupil: eq.aperture / magnification,
      };
    })
    .sort((a, b) => a.magnification - b.magnification);
}

const HIGH_POWER_KINDS = new Set(['planet', 'moon', 'double', 'planetary']);

/**
 * Cisim için göz merceği önerisi metni üretir.
 * @param {object} eq ekipman
 * @param {{kind:string, size?:number[]}} target  size: [büyük eksen, küçük eksen] yay dakikası
 * @returns {{text:string, fits:boolean}|null}
 */
export function suggestEyepiece(eq, target) {
  if (eq.kind === 'eye') return null;
  const sizeDeg = target.size && target.size[0] ? target.size[0] / 60 : 0;

  if (eq.kind === 'binocular') {
    const fits = sizeDeg < eq.fov * 0.9;
    return {
      fits,
      text: fits
        ? t('ep.bino', { mag: eq.magnification, fov: eq.fov })
        : t('ep.binoTooBig', { fov: eq.fov }),
    };
  }

  const views = eyepieceViews(eq);
  if (!views.length) return null;
  const low = views[0];
  const high = views[views.length - 1];
  const fmt = (v) => `${v.eyepiece} mm (${Math.round(v.magnification)}×)`;
  const fmtDeg = (d) => formatNumber(d, 1);

  if (sizeDeg > low.fovDeg * 0.9) {
    return {
      fits: false,
      text: t('ep.tooBig', { size: fmtDeg(sizeDeg), fov: fmtDeg(low.fovDeg), low: fmt(low) }),
    };
  }

  if (HIGH_POWER_KINDS.has(target.kind) || (sizeDeg > 0 && sizeDeg < 4 / 60)) {
    const limit = maxUsefulMagnification(eq);
    const barlow = high.magnification * 2 <= limit ? Math.round(high.magnification * 2) : null;
    return {
      fits: true,
      text: t('ep.highPower', { low: fmt(low), high: fmt(high), barlow }),
    };
  }

  return {
    fits: true,
    text: t('ep.lowPower', { low: fmt(low), high: fmt(high) }),
  };
}
