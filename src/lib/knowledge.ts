// On-device object knowledge base and live scene context analyzer

import type { BBox, TrackedDetection } from '../types';

export interface ObjectInsight {
  category: string;
  summary: string;
  materialOrGroup: string;
  tip: string;
}

const KNOWLEDGE_MAP: Record<string, ObjectInsight> = {
  person: {
    category: 'People',
    summary: 'Human subject detected in frame.',
    materialOrGroup: 'Living subject',
    tip: 'Save a clear front-facing photo in Memory to recognize individuals locally.',
  },
  face: {
    category: 'People · Face',
    summary: 'Face localized via BlazeFace keypoints and matched with local embeddings.',
    materialOrGroup: 'Biometric embedding (local only)',
    tip: 'Good front lighting and 2–3 angles improve cosine similarity reliability.',
  },
  laptop: {
    category: 'Electronics · Computing',
    summary: 'Portable personal computer.',
    materialOrGroup: 'Electronics / Li-ion battery (e-waste)',
    tip: 'Keep intake vents unobstructed; recycle through certified e-waste channels.',
  },
  'cell phone': {
    category: 'Electronics · Mobile',
    summary: 'Handheld smartphone or mobile device.',
    materialOrGroup: 'Glass, aluminum & Li-ion battery',
    tip: 'Save your specific phone case as an Object sample to distinguish it from others.',
  },
  keyboard: {
    category: 'Electronics · Peripherals',
    summary: 'Input keyboard detected in workspace.',
    materialOrGroup: 'ABS/PBT polymer & PCB',
    tip: 'Common anchor for desk and workstation scene detection.',
  },
  mouse: {
    category: 'Electronics · Peripherals',
    summary: 'Pointing device.',
    materialOrGroup: 'Polymer & optical sensor',
    tip: 'Clean optical lens periodically if tracking stutters.',
  },
  tv: {
    category: 'Electronics · Display',
    summary: 'Monitor or television display panel.',
    materialOrGroup: 'Display panel & electronics',
    tip: 'Strong backlight from screens can reduce contrast on nearby objects.',
  },
  bottle: {
    category: 'Food & Drink · Container',
    summary: 'Beverage or liquid container.',
    materialOrGroup: 'PET plastic, glass, or stainless steel',
    tip: 'Save your personal bottle in Memory so Mneme recognizes it by visual appearance.',
  },
  cup: {
    category: 'Food & Drink · Drinkware',
    summary: 'Cup or mug.',
    materialOrGroup: 'Ceramic, glass, or insulated metal',
    tip: 'Distinctive mug artwork makes MobileNetV3 embedding matching very accurate.',
  },
  'wine glass': {
    category: 'Food & Drink · Drinkware',
    summary: 'Stemmed glassware.',
    materialOrGroup: 'Glass (fragile)',
    tip: 'Transparent glass can fluctuate in confidence under harsh glare.',
  },
  bowl: {
    category: 'Food & Drink · Tableware',
    summary: 'Dish or serving bowl.',
    materialOrGroup: 'Ceramic, glass, or polymer',
    tip: 'Overhead angles give the clearest silhouette for tableware.',
  },
  book: {
    category: 'Study & Media',
    summary: 'Printed book or notebook.',
    materialOrGroup: 'Paper / cardboard (recyclable)',
    tip: 'Cover graphics produce distinctive embeddings if saved to Memory.',
  },
  backpack: {
    category: 'Everyday Carry',
    summary: 'Personal backpack or daypack.',
    materialOrGroup: 'Nylon, canvas, or polyester textile',
    tip: 'Save your bag in Memory to spot it quickly in a cluttered room.',
  },
  handbag: {
    category: 'Everyday Carry',
    summary: 'Carry bag or tote.',
    materialOrGroup: 'Textile or leather',
    tip: 'Good lighting on logos or patterns improves sample recognition.',
  },
  chair: {
    category: 'Furniture',
    summary: 'Seating furniture.',
    materialOrGroup: 'Wood, metal, or mesh',
    tip: 'Chairs often overlap in rooms; adjust Max Boxes in Settings if cluttered.',
  },
  couch: {
    category: 'Furniture',
    summary: 'Sofa or multi-seat lounge.',
    materialOrGroup: 'Upholstered frame',
    tip: 'Large background objects occupy wide boxes; lower threshold if partially occluded.',
  },
  bed: {
    category: 'Furniture',
    summary: 'Sleeping furniture.',
    materialOrGroup: 'Frame & bedding textiles',
    tip: 'Helps Mneme classify indoor room scenes.',
  },
  'dining table': {
    category: 'Furniture',
    summary: 'Desk or dining surface.',
    materialOrGroup: 'Wood, glass, or laminate',
    tip: 'Frequently paired with laptops, cups, or books.',
  },
  'potted plant': {
    category: 'Nature & Decor',
    summary: 'Indoor or potted plant.',
    materialOrGroup: 'Organic foliage & planter',
    tip: 'Enable Fine-grained classification to identify specific plant types.',
  },
  dog: {
    category: 'Animals · Pet',
    summary: 'Canine detected.',
    materialOrGroup: 'Living animal',
    tip: 'With Fine-grained classification on, Mneme estimates the breed using EfficientNet.',
  },
  cat: {
    category: 'Animals · Pet',
    summary: 'Feline detected.',
    materialOrGroup: 'Living animal',
    tip: 'Save your pet in Memory to identify them individually by coat pattern.',
  },
  bird: {
    category: 'Animals · Wildlife',
    summary: 'Bird detected.',
    materialOrGroup: 'Living animal',
    tip: 'Fine-grained classification can distinguish common bird species.',
  },
  car: {
    category: 'Vehicles · Road',
    summary: 'Passenger automobile.',
    materialOrGroup: 'Metal & composite chassis',
    tip: 'Switch to EfficientDet-Lite2 in Settings for better distant vehicle detection.',
  },
  bicycle: {
    category: 'Vehicles · Micro-mobility',
    summary: 'Two-wheeled bicycle.',
    materialOrGroup: 'Aluminum, steel, or carbon frame',
    tip: 'Side profiles give the highest detection confidence.',
  },
  motorcycle: {
    category: 'Vehicles · Road',
    summary: 'Motorized two-wheeler.',
    materialOrGroup: 'Metal & engine assembly',
    tip: 'Fast movement benefits from the Responsive speed preset.',
  },
  clock: {
    category: 'Home & Utility',
    summary: 'Analog or digital timepiece.',
    materialOrGroup: 'Glass, metal, or polymer',
    tip: 'Wall and desk clocks are reliably spotted even at modest resolution.',
  },
  remote: {
    category: 'Electronics · Control',
    summary: 'Infrared or Bluetooth remote control.',
    materialOrGroup: 'ABS plastic & batteries',
    tip: 'Small dark remotes are easier to spot with good overhead light.',
  },
  scissors: {
    category: 'Tools & Stationery',
    summary: 'Cutting shears or scissors.',
    materialOrGroup: 'Stainless steel & polymer handle',
    tip: 'Keep blades flat against a contrasting desk for cleaner detection.',
  },
  banana: {
    category: 'Food · Produce',
    summary: 'Fresh banana.',
    materialOrGroup: 'Organic produce (compostable)',
    tip: 'Distinct yellow curve makes it one of the highest-confidence COCO items.',
  },
  apple: {
    category: 'Food · Produce',
    summary: 'Fresh apple.',
    materialOrGroup: 'Organic produce (compostable)',
    tip: 'Fine-grained classification can often distinguish apple varieties.',
  },
  orange: {
    category: 'Food · Produce',
    summary: 'Citrus fruit.',
    materialOrGroup: 'Organic produce (compostable)',
    tip: 'Bright matte lighting avoids specular reflections on citrus peel.',
  },
};

export function getObjectInsight(baseClass: string, fineLabel?: string): ObjectInsight {
  const key = baseClass.toLowerCase();
  const base = KNOWLEDGE_MAP[key];
  if (base) {
    if (fineLabel && fineLabel.toLowerCase() !== key) {
      return {
        ...base,
        summary: `${base.summary} Fine-grained match suggests "${fineLabel}".`,
      };
    }
    return base;
  }
  return {
    category: 'General Object',
    summary: fineLabel
      ? `Detected as ${baseClass}, refined visually as "${fineLabel}".`
      : `Recognized in the 80-class COCO visual vocabulary as "${baseClass}".`,
    materialOrGroup: 'Everyday item',
    tip: 'Tap "Save to Memory" below to teach Mneme your specific instance of this item.',
  };
}

export function describePosition(bbox: BBox, frameW: number, frameH: number): string {
  if (frameW <= 0 || frameH <= 0) return 'In frame';
  const cx = (bbox.x + bbox.w / 2) / frameW;
  const cy = (bbox.y + bbox.h / 2) / frameH;
  const areaPct = Math.round(((bbox.w * bbox.h) / (frameW * frameH)) * 100);

  const horiz = cx < 0.35 ? 'Left' : cx > 0.65 ? 'Right' : 'Center';
  const vert = cy < 0.35 ? 'Upper' : cy > 0.65 ? 'Lower' : 'Mid';
  const depth = areaPct >= 22 ? 'Close foreground' : areaPct >= 7 ? 'Midground' : 'Background';
  return `${vert} ${horiz.toLowerCase()} · ${depth} (${Math.max(areaPct, 1)}% of frame)`;
}

export function summarizeScene(tracks: TrackedDetection[]): { title: string; counts: string } {
  if (tracks.length === 0) {
    return { title: 'Scanning frame', counts: 'Point the camera at objects or people' };
  }

  const classes = new Set(tracks.map((t) => t.baseClass.toLowerCase()));
  const memoryHits = tracks.filter((t) => Boolean(t.memoryMatch));

  let scene = 'Live scene';
  if (memoryHits.length > 0) {
    const names = [...new Set(memoryHits.map((t) => t.memoryMatch!.name))].slice(0, 2).join(', ');
    scene = `Recognized: ${names}`;
  } else if (classes.has('laptop') || classes.has('keyboard') || classes.has('mouse')) {
    scene = 'Workspace setup';
  } else if (classes.has('cup') || classes.has('bottle') || classes.has('bowl') || classes.has('banana') || classes.has('apple')) {
    scene = 'Table & refreshments';
  } else if (classes.has('car') || classes.has('bicycle') || classes.has('motorcycle') || classes.has('bus')) {
    scene = 'Street & transit';
  } else if (classes.has('dog') || classes.has('cat') || classes.has('bird')) {
    scene = 'Pets & wildlife';
  } else if (classes.has('couch') || classes.has('bed') || classes.has('chair') || classes.has('tv')) {
    scene = 'Indoor living space';
  } else if (classes.has('person') || classes.has('face')) {
    scene = 'People in view';
  }

  const tally = new Map<string, number>();
  for (const t of tracks) {
    const label = t.memoryMatch?.name ?? t.fineLabel?.name ?? t.label;
    tally.set(label, (tally.get(label) || 0) + 1);
  }
  const counts = [...tally.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([label, n]) => (n > 1 ? `${n}× ${label}` : label))
    .join(' · ');

  return { title: scene, counts };
}
