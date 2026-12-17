// Pure data: view presets, shadow presets, output formats, backgrounds.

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
  // Longer lenses than the slab set (REVIEW 3): at fov 22 the base front rendered ~1.29x wider than the lid.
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
// The fit adds room below for dy + 1.3 * blur and half the blur on the other sides (stage.shadowAllowance).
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
  { id: 'appstore-iphone', label: 'App Store iPhone 6.9"', w: 1320, h: 2868, fixed: true },
  { id: 'appstore-ipad',   label: 'App Store iPad 13"',    w: 2064, h: 2752, fixed: true }
];

export const AUTO_LONG_EDGE = 1600;

export const SOLID_PRESETS = ['#FFFFFF', '#F4F3F0', '#E7E3DA', '#1B1C1E', '#2F5D7C', '#C8553D'];

export const GRADIENTS = [
  { id: 'mist',  label: 'Mist',  angle: 160, a: '#F4F3F0', b: '#D9DEE2' },
  { id: 'sand',  label: 'Sand',  angle: 160, a: '#F3E9DA', b: '#E2C9A8' },
  { id: 'fjord', label: 'Fjord', angle: 160, a: '#DCE8EE', b: '#8FB0C4' },
  { id: 'moss',  label: 'Moss',  angle: 160, a: '#E4ECE3', b: '#9DB8A0' },
  { id: 'clay',  label: 'Clay',  angle: 160, a: '#F3D9CF', b: '#D98C73' },
  { id: 'night', label: 'Night', angle: 160, a: '#2B2E36', b: '#121316' }
];

export function viewParams(viewSet, viewId) {
  const set = VIEWS[viewSet] || VIEWS.slab;
  return set[viewId] || null;
}
