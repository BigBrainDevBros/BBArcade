/* 新家具、新衣服和配饰的像素画（运行时画成 NearestFilter CanvasTexture 图集和 16×16 物品图标）。
   这样不用重跑 Python 美术管线，也能和 house.png / props.png 的粗描边暖色调保持一致。 */
import { THREE } from '../engine/gfx.js';

const INK = '#2B2228';

const FURN_SPECS = [
  ['f_bookshelf', 0, 0, 32, 26, 16, 24],
  ['f_teatable', 34, 0, 32, 18, 16, 16],
  ['f_lantern', 68, 0, 16, 22, 8, 20],
  ['f_tapestry', 86, 0, 32, 16, 16, 15],
];
const SHIRT_HEX = {
  shirt_8: ['#E89E3C', '#B87224'],
  shirt_9: ['#F2A7B8', '#C9768A'],
  shirt_10: ['#364D73', '#243554'],
  shirt_11: ['#3C7A5C', '#285842'],
};
const PANTS_HEX = {
  pants_6: ['#B5BCC4', '#87909B'],
  pants_7: ['#B87D4B', '#8A5A32'],
  pants_8: ['#3B5F8F', '#2A466E'],
};
const ACC_IDS = ['acc_glasses', 'acc_scarf', 'acc_bow', 'acc_pack', 'acc_badge'];
const EXTRA_ICONS = new Set([
  ...FURN_SPECS.map((s) => s[0]),
  ...Object.keys(SHIRT_HEX),
  ...Object.keys(PANTS_HEX),
  ...ACC_IDS,
]);

export const hasExtraItemIcon = (id) => EXTRA_ICONS.has(id);

function box(g, x, y, w, h, fill, edge = INK) {
  g.fillStyle = edge;
  g.fillRect(x, y, w, h);
  if (w > 2 && h > 2) {
    g.fillStyle = fill;
    g.fillRect(x + 1, y + 1, w - 2, h - 2);
  }
}

function drawFurnitureSprite(g, id, ox, oy) {
  if (id === 'f_bookshelf') {
    // 32×26 书架
    box(g, ox + 1, oy + 1, 30, 24, '#8A5A32');
    g.fillStyle = '#A87444'; g.fillRect(ox + 2, oy + 2, 28, 2);
    g.fillStyle = '#5C3A21';
    for (const sy of [6, 13, 20]) g.fillRect(ox + 3, oy + sy, 26, 4);
    const books = ['#D95B5B', '#4F88B8', '#E5B44A', '#62A86E', '#9C72B8', '#E0824F'];
    for (let row = 0; row < 3; row++) {
      const y = oy + 5 + row * 7;
      for (let i = 0; i < 6; i++) {
        g.fillStyle = books[(i * 2 + row) % books.length];
        g.fillRect(ox + 4 + i * 4, y + (i % 2), 3, 5 - (i % 2));
      }
    }
    return;
  }
  if (id === 'f_teatable') {
    // 32×18 茶几
    box(g, ox + 2, oy + 4, 28, 8, '#B8824D');
    g.fillStyle = '#D6A66F'; g.fillRect(ox + 3, oy + 5, 26, 3);
    box(g, ox + 4, oy + 11, 4, 6, '#7A4F2C');
    box(g, ox + 24, oy + 11, 4, 6, '#7A4F2C');
    // 茶壶与小茶杯
    box(g, ox + 10, oy + 1, 7, 6, '#EAE4D3');
    g.fillStyle = '#C46F2A'; g.fillRect(ox + 12, oy + 2, 3, 2);
    box(g, ox + 19, oy + 3, 4, 4, '#EAE4D3');
    g.fillStyle = '#7AA86E'; g.fillRect(ox + 20, oy + 4, 2, 1);
    return;
  }
  if (id === 'f_lantern') {
    // 16×22 纸灯笼
    box(g, ox + 6, oy + 17, 4, 4, '#5C3A21');
    g.fillStyle = INK; g.fillRect(ox + 7, oy + 13, 2, 5);
    box(g, ox + 3, oy + 2, 10, 12, '#FFF2CC');
    g.fillStyle = '#F5B84B'; g.fillRect(ox + 4, oy + 4, 8, 8);
    g.fillStyle = '#FFF9E2'; g.fillRect(ox + 6, oy + 5, 4, 6);
    g.fillStyle = '#C46F2A'; g.fillRect(ox + 4, oy + 3, 8, 1); g.fillRect(ox + 4, oy + 12, 8, 1);
    g.fillStyle = '#D95B5B'; g.fillRect(ox + 7, oy + 14, 2, 2);
    return;
  }
  if (id === 'f_tapestry') {
    // 32×16 挂毯
    box(g, ox + 1, oy + 1, 30, 2, '#6B4426');
    box(g, ox + 3, oy + 3, 26, 11, '#E8D8B8');
    g.fillStyle = '#C46F2A'; g.fillRect(ox + 4, oy + 4, 24, 2); g.fillRect(ox + 4, oy + 11, 24, 2);
    g.fillStyle = '#4F88B8'; g.fillRect(ox + 12, oy + 6, 8, 5);
    g.fillStyle = '#F0B24A'; g.fillRect(ox + 14, oy + 7, 4, 3);
    g.fillStyle = '#D95B5B';
    for (let x = 5; x < 28; x += 4) g.fillRect(ox + x, oy + 14, 2, 2);
  }
}

/** 在 world 的 art 对象上注册新家具的图集帧 */
export function registerExtraArt(art) {
  if (typeof document === 'undefined' || !art || !art.atlases || art.byName.home_extra) return;
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 32;
  const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
  const frames = {};
  for (const [name, x, y, w, h, ax, ay] of FURN_SPECS) {
    drawFurnitureSprite(g, name, x, y);
    frames[name] = { name, x, y, w, h, ax, ay };
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false; tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  const atlas = { name: 'home_extra', texture: tex, image: cv, size: [128, 32], frames, anims: {} };
  for (const k in frames) frames[k].atlas = atlas;
  art.atlases.push(atlas);
  art.byName.home_extra = atlas;
}

/** 16×16 像素小图标（UI 用） */
export function drawExtraItemIcon(id, scale) {
  const cv = document.createElement('canvas');
  cv.width = 16; cv.height = 16;
  cv.className = 'tn-item';
  const s = scale ? String(scale) : 'var(--px, 2)';
  cv.style.width = 'calc(16 * ' + s + ' * 1px)';
  cv.style.height = 'calc(16 * ' + s + ' * 1px)';
  cv.style.imageRendering = 'pixelated';
  const g = cv.getContext('2d');
  if (!g) return cv;
  g.imageSmoothingEnabled = false;
  if (SHIRT_HEX[id]) {
    const [hi, lo] = SHIRT_HEX[id];
    box(g, 3, 3, 10, 11, hi);
    box(g, 1, 4, 3, 6, hi);
    box(g, 12, 4, 3, 6, hi);
    g.fillStyle = lo; g.fillRect(4, 11, 8, 2);
    g.fillStyle = '#FFF4DF'; g.fillRect(6, 4, 4, 2);
  } else if (PANTS_HEX[id]) {
    const [hi, lo] = PANTS_HEX[id];
    box(g, 3, 2, 10, 5, hi);
    box(g, 3, 6, 4, 8, hi);
    box(g, 9, 6, 4, 8, hi);
    g.fillStyle = lo; g.fillRect(4, 11, 2, 2); g.fillRect(10, 11, 2, 2);
  } else if (id === 'acc_glasses') {
    box(g, 2, 6, 5, 5, '#DDF2FA');
    box(g, 9, 6, 5, 5, '#DDF2FA');
    g.fillStyle = INK; g.fillRect(7, 8, 2, 1); g.fillRect(1, 7, 1, 1); g.fillRect(14, 7, 1, 1);
  } else if (id === 'acc_scarf') {
    box(g, 2, 5, 12, 4, '#D9534F');
    box(g, 9, 8, 4, 6, '#B83C38');
    g.fillStyle = '#F28B82'; g.fillRect(4, 6, 8, 1);
  } else if (id === 'acc_bow') {
    box(g, 2, 5, 5, 6, '#5BA362');
    box(g, 9, 5, 5, 6, '#5BA362');
    box(g, 6, 6, 4, 4, '#8CD17D');
  } else if (id === 'acc_pack') {
    box(g, 3, 3, 10, 11, '#A67242');
    box(g, 5, 8, 6, 5, '#8A5A32');
    g.fillStyle = '#F0B24A'; g.fillRect(7, 6, 2, 2);
  } else if (id === 'acc_badge') {
    box(g, 4, 4, 8, 8, '#FBD457');
    g.fillStyle = '#FFF4C2'; g.fillRect(6, 6, 4, 4);
    g.fillStyle = '#C46F2A'; g.fillRect(7, 11, 2, 3);
  } else if (id === 'f_bookshelf') {
    box(g, 2, 1, 12, 14, '#8A5A32');
    g.fillStyle = '#5C3A21'; g.fillRect(3, 3, 10, 4); g.fillRect(3, 9, 10, 4);
    g.fillStyle = '#D95B5B'; g.fillRect(4, 4, 2, 3); g.fillRect(8, 10, 2, 3);
    g.fillStyle = '#4F88B8'; g.fillRect(7, 4, 2, 3); g.fillRect(4, 10, 3, 3);
    g.fillStyle = '#E5B44A'; g.fillRect(10, 4, 2, 3); g.fillRect(11, 10, 1, 3);
  } else if (id === 'f_teatable') {
    box(g, 1, 6, 14, 5, '#B8824D');
    g.fillStyle = '#7A4F2C'; g.fillRect(3, 11, 2, 3); g.fillRect(11, 11, 2, 3);
    box(g, 5, 3, 4, 4, '#EAE4D3'); g.fillStyle = '#7AA86E'; g.fillRect(10, 4, 3, 3);
  } else if (id === 'f_lantern') {
    box(g, 4, 2, 8, 9, '#F5B84B');
    g.fillStyle = '#FFF9E2'; g.fillRect(6, 4, 4, 5);
    g.fillStyle = INK; g.fillRect(7, 11, 2, 4); g.fillRect(5, 14, 6, 1);
  } else if (id === 'f_tapestry') {
    g.fillStyle = '#6B4426'; g.fillRect(1, 2, 14, 2);
    box(g, 2, 4, 12, 9, '#E8D8B8');
    g.fillStyle = '#C46F2A'; g.fillRect(3, 5, 10, 2); g.fillRect(3, 10, 10, 2);
    g.fillStyle = '#4F88B8'; g.fillRect(6, 7, 4, 3);
  }
  return cv;
}
