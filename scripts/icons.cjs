const sharp = require('sharp');
const fs = require('fs/promises');
const path = require('path');

// Ignore nearly transparent stray pixels when measuring the artwork. Never alter
// the source: the crop and the small optical inset only affect derived icons.
async function artworkBounds(source) {
  const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let left = info.width, top = info.height, right = -1, bottom = -1;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * info.channels + 3] >= 16) {
        left = Math.min(left, x); top = Math.min(top, y);
        right = Math.max(right, x); bottom = Math.max(bottom, y);
      }
    }
  }
  if (right < left || bottom < top) throw new Error('Source icon has no visible artwork');
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

(async () => {
  const pngToIco = (await import('png-to-ico')).default;
  await Promise.all(['assets/icons', 'build', 'public/assets/icons'].map(dir => fs.mkdir(dir, { recursive: true })));
  const source = path.resolve(__dirname, '../assets/brand/source-original.png');
  const bounds = await artworkBounds(source);
  const transparent = { r: 0, g: 0, b: 0, alpha: 0 };
  async function systemPng(size) {
    // At 32 px this yields a 31 px artwork box, close to Edge and Chrome.
    const inner = Math.max(1, Math.round(size * 0.96));
    const artwork = await sharp(source).extract(bounds)
      .resize(inner, inner, { fit: 'contain', background: transparent, kernel: 'lanczos3' })
      .png().toBuffer();
    return sharp({ create: { width: size, height: size, channels: 4, background: transparent } })
      .composite([{ input: artwork, gravity: 'centre' }]).png().toBuffer();
  }
  const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
  await fs.writeFile('build/icon.ico', await pngToIco(await Promise.all(sizes.map(systemPng))));
  // Keep the original framing of the larger in-app brand badge.
  const appIcon = await sharp(source).resize(512, 512, { fit: 'contain', background: transparent }).png().toBuffer();
  await Promise.all([
    fs.writeFile('assets/icons/app-512.png', appIcon),
    fs.writeFile('public/assets/icons/app-512.png', appIcon),
    fs.writeFile('assets/icons/tray.ico', await pngToIco(await Promise.all([16, 24, 32, 48, 64].map(systemPng))))
  ]);
  console.log('Icons generated from', path.resolve(source), 'visible bounds:', bounds);
})().catch(error => { console.error(error); process.exit(1); });
