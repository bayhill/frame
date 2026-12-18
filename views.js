// Pure data: view presets, shadow presets, output formats, backgrounds, studio lights.

export const VIEW_ORDER = ['front', 'tilt-left', 'tilt-right', 'isometric', 'hero', 'flat', 'free'];

export const VIEW_LABELS = {
  front: 'Front',
  'tilt-left': 'Angled left',
  'tilt-right': 'Angled right',
  isometric: 'Isometric',
  hero: 'Floating',
  flat: 'Flat lay',
  free: 'Free orbit'
};

// Angles in degrees. pad = minimum padding fraction.
export const VIEWS = {
  slab: {
    front:        { rx: 0,   az: 0,   el: 0,     roll: 0,  fov: 22, shadow: 'soft',     pad: 0.10 },
    'tilt-left':  { rx: 0,   az: -26, el: 8,     roll: -3, fov: 22, shadow: 'soft',     pad: 0.10 },
    'tilt-right': { rx: 0,   az: 26,  el: 8,     roll: 3,  fov: 22, shadow: 'soft',     pad: 0.10 },
    isometric:    { rx: -90, az: 45,  el: 35.26, roll: 0,  fov: 10, shadow: 'contact',  pad: 0.10 },
    hero:         { rx: 0,   az: -32, el: 12,    roll: -8, fov: 24, shadow: 'dramatic', pad: 0.14 },
    flat:         { rx: -90, az: -18, el: 58,    roll: 0,  fov: 22, shadow: 'contact',  pad: 0.10 }
  },
  // Longer lenses than the slab set: at fov 22 the base front rendered ~1.29x wider than the lid.
  laptop: {
    front:        { rx: 0, az: 0,   el: 9,  roll: 0, fov: 12, ground: 1.0, pad: 0.10 },
    'tilt-left':  { rx: 0, az: -28, el: 14, roll: 0, fov: 14, ground: 1.0, pad: 0.10 },
    'tilt-right': { rx: 0, az: 28,  el: 14, roll: 0, fov: 14, ground: 1.0, pad: 0.10 },
    isometric:    { rx: 0, az: 45,  el: 30, roll: 0, fov: 10, ground: 1.0, pad: 0.10 },
    hero:         { rx: 0, az: -36, el: 16, roll: 0, fov: 16, ground: 1.3, pad: 0.12 },
    flat:         { rx: 0, az: -20, el: 42, roll: 0, fov: 16, ground: 1.0, pad: 0.10 }
  }
};

export const PRESET_IDS = VIEW_ORDER.filter((v) => v !== 'free');

// Elevation limits for free orbit, degrees.
export const ORBIT_LIMITS = {
  slab: { min: -80, max: 80 },
  laptop: { min: -4, max: 85 }
};

// Drop shadow layers. dy, dx and blur are fractions of M = min(frameW, frameH); dx > 0 moves the
// shadow right, away from the key light (camera left). scale grows the layer about the frame centre.
// The fit adds room on every side for 1.45 * blur, shifted by dy and dx, plus any layer scale (stage.shadowAllowance).
export const SHADOWS = {
  soft:     [{ dy: 0.006, blur: 0.012, a: 0.22 }, { dy: 0.030, blur: 0.060, a: 0.26 }],
  contact:  [{ dy: 0.003, blur: 0.008, a: 0.28 }, { dy: 0.012, blur: 0.030, a: 0.22 }],
  dramatic: [{ dy: 0.008, blur: 0.016, a: 0.20 }, { dy: 0.070, dx: 0.02, scale: 1.04, blur: 0.110, a: 0.38 }]
};

export const FORMATS = [
  { id: 'auto',            label: 'Auto (tight)' },
  { id: '16:9',            label: '16:9 slide',            w: 1920, h: 1080 },
  { id: '4:3',             label: '4:3 slide',             w: 1600, h: 1200 },
  { id: '1:1',             label: 'Square',                w: 1600, h: 1600 },
  { id: '9:16',            label: 'Story',                 w: 1080, h: 1920 },
  { id: 'appstore-iphone', label: 'App Store iPhone 6.9"', w: 1320, h: 2868, fixed: true, opaque: true },
  { id: 'appstore-ipad',   label: 'App Store iPad 13"',    w: 2064, h: 2752, fixed: true, opaque: true },
  { id: 'store-set',       label: 'Store set (all sizes)', fixed: true, opaque: true }
];

export const STORE_SIZES = {
  iphone: [
    { name: 'iphone-6.9in', w: 1320, h: 2868 },
    { name: 'iphone-6.5in', w: 1284, h: 2778 },
    { name: 'iphone-6.3in', w: 1206, h: 2622 }
  ],
  ipad: [
    { name: 'ipad-13in', w: 2064, h: 2752 },
    { name: 'ipad-12.9in', w: 2048, h: 2732 }
  ],
  macbook: [
    { name: 'mac', w: 2880, h: 1800 },
    { name: 'mac', w: 1440, h: 900 }
  ],
  android: [
    { name: 'google-play-phone', w: 1080, h: 1920 }
  ],
  'android-tablet': [
    { name: 'google-play-tablet', w: 1200, h: 1920 }
  ]
};

export const AUTO_LONG_EDGE = 1600;

export const SOLID_PRESETS = ['#FFFFFF', '#F4F3F0', '#E7E3DA', '#1B1C1E', '#2F5D7C', '#C8553D'];

const GRADIENT_ANGLE = 160;

export const GRADIENTS = [
  { id: 'mist',  label: 'Mist',  angle: GRADIENT_ANGLE, a: '#F4F3F0', b: '#D9DEE2' },
  { id: 'sand',  label: 'Sand',  angle: GRADIENT_ANGLE, a: '#F3E9DA', b: '#E2C9A8' },
  { id: 'fjord', label: 'Fjord', angle: GRADIENT_ANGLE, a: '#DCE8EE', b: '#8FB0C4' },
  { id: 'moss',  label: 'Moss',  angle: GRADIENT_ANGLE, a: '#E4ECE3', b: '#9DB8A0' },
  { id: 'clay',  label: 'Clay',  angle: GRADIENT_ANGLE, a: '#F3D9CF', b: '#D98C73' },
  { id: 'night', label: 'Night', angle: GRADIENT_ANGLE, a: '#2B2E36', b: '#121316' }
];

export function resolveGradient(background) {
  if (background.gradientId === 'custom') return { angle: GRADIENT_ANGLE, a: background.from, b: background.to };
  return GRADIENTS.find((g) => g.id === background.gradientId) || GRADIENTS[0];
}

export const PANORAMA = { shift: 0.33, drift: 0.01, angle: 105 };

export function panoramaSlots(count) {
  const middle = (count - 1) / 2;
  const steps = Array.from({ length: count }, (_, i) => Math.max(-1, Math.min(1, i - middle)));
  const first = Math.min(...steps);
  return steps.map((step) => ({ x: -step * PANORAMA.shift, y: (step - first) * PANORAMA.drift }));
}

export function panoramaGradientAt(count, aspect, frame) {
  const angle = (PANORAMA.angle * Math.PI) / 180;
  const width = count * aspect;
  const length = Math.abs(width * Math.sin(angle)) + Math.abs(Math.cos(angle));
  const x = (frame + 0.5) * aspect - width / 2;
  return Math.max(0, Math.min(1, 0.5 + (x * Math.sin(angle) + 0.5 * Math.cos(angle)) / length));
}

export function panoramaTouches(slots, device, frame) {
  const left = device + slots[device].x;
  return left < frame + 1 && left + 1 > frame;
}

export function panoramaLayout(count, w, h) {
  return panoramaSlots(count).map((slot, i) => ({ x: Math.round((i + slot.x) * w), y: Math.round(slot.y * h) }));
}

export function viewParams(viewSet, viewId) {
  const set = VIEWS[viewSet] || VIEWS.slab;
  return set[viewId] || null;
}

// ---------------------------------------------------------------------------
// Studio environment (camera-relative: rotated with the camera azimuth every render)
// Built in the frame of a camera at +Z looking at the origin. The key light is on the
// camera's left (-X), so the key strip is on -X and the kicker on +X.
// ---------------------------------------------------------------------------
export const STUDIO = {
  // mid-grey shell; the floor is a pale sweep so downward-facing metal (lid back seen from behind,
  // phone bottoms) is not black
  shell: { bottom: 0.45, horizon: 0.18, top: 0.26 },
  intensity: 1.1,
  // az/el in degrees (az 0 = towards the camera, negative = key side, 180 = behind the device),
  // w/h in units at distance dist, I = HDR radiance, grad = [bottom, top] multipliers.
  // glass = how much of the card the screen glare mirrors (default 1); metal always sees all of it.
  cards: [
    // overhead softbox, kept above el 60 so decks seen in the presets mirror the sweep, not this
    { name: 'softbox', az: 180, el: 78, dist: 7, w: 8, h: 4.5, I: 6.0, grad: [1, 1], glass: 0.2 },
    // narrow strips square to the camera's sides: crisp highlight lines on bevels and corners
    { name: 'key', az: -88, el: 8, dist: 7, w: 1.4, h: 8, I: 10.0, grad: [0.4, 1], glass: 0.12 },
    { name: 'kicker', az: 96, el: 10, dist: 7, w: 2.0, h: 7, I: 12.0, grad: [0.4, 1], glass: 0.1 },
    // broad rear-quarter cards: what the flat side bands of an angled slab mirror
    { name: 'key-side', az: -130, el: 10, dist: 7, w: 4.2, h: 7, I: 2.8, grad: [0.3, 1.2], glass: 0.3 },
    { name: 'kick-side', az: 130, el: 10, dist: 7, w: 4.2, h: 7, I: 2.8, grad: [0.3, 1.2], glass: 0.3 },
    // rear sweep behind the device: what a laptop deck and the top edges mirror
    { name: 'sweep', az: 180, el: 22, dist: 7, w: 9.8, h: 7, I: 0.95, grad: [0.6, 1.2], glass: 0.12 },
    // low front fill: front-facing bevels and edges
    { name: 'fill', az: 0, el: -16, dist: 7, w: 7, h: 2.2, I: 1.5, grad: [1, 1], glass: 0 },
    // wide soft bounce behind the camera: metal faces turned towards the camera (an iPad or phone
    // back, a lid seen from behind) read as their colour instead of a dark mirror. Black screen
    // glass reflects only a few per cent of it, which the tone curve's toe keeps black.
    { name: 'bounce', az: 0, el: 2, dist: 7, w: 22, h: 9, I: 1.25, grad: [0.8, 1.25], glass: 0.04 }
  ],
  // Window panels that only the screen glare mirrors, tilted so their edges fall diagonally across
  // the screen in the presets. roll in degrees; the metal is lit without them.
  panels: [
    { az: -8, el: 11, dist: 7, w: 5.6, h: 2.6, roll: 30, I: 1.5, grad: [1, 0.05] },
    { az: 53, el: 0, dist: 7, w: 5.6, h: 2.8, roll: 30, I: 1.5, grad: [1, 0.05] },
    { az: -53, el: 0, dist: 7, w: 5.6, h: 2.8, roll: -30, I: 1.5, grad: [1, 0.05] },
    { az: 176, el: 45, dist: 7, w: 9, h: 2.4, roll: 24, I: 1.4, grad: [1, 0.05] }
  ]
};
