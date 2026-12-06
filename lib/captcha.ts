import crypto from 'node:crypto';
import { config } from './config';
import { platform } from './db';
import { ApiError } from './errors';
import { log } from './log';
import { digits, randomToken, same, sha256 } from './util';
import { take } from './ratelimit';

/**
 * Number captcha drawn as an SVG made only of lines (no text a bot could read from the file).
 * Only a hash of the answer is stored; each captcha works once and expires in 3 minutes.
 */
const R = (n: number) => crypto.randomInt(Math.max(1, Math.floor(n)));
// 7-segment style strokes per digit, in a 20x34 box: a top, b top-right, c bottom-right, d bottom, e bottom-left, f top-left, g middle
const SEG: Record<string, [number, number, number, number]> = { a: [2, 2, 18, 2], b: [18, 2, 18, 17], c: [18, 17, 18, 32], d: [2, 32, 18, 32], e: [2, 17, 2, 32], f: [2, 2, 2, 17], g: [2, 17, 18, 17] };
const DIGIT: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg' };

function svg(code: string): string {
  const w = 44 + code.length * 30, h = 72;
  const parts: string[] = [`<rect width="${w}" height="${h}" fill="#f5f7fa"/>`];
  for (let i = 0; i < (w * h) / 60; i++) parts.push(`<rect x="${R(w)}" y="${R(h)}" width="2" height="2" fill="rgb(${150 + R(90)},${150 + R(90)},${150 + R(90)})"/>`);
  [...code].forEach((ch, i) => {
    const x0 = 18 + i * 30 + R(5), y0 = 16 + R(10), rot = R(31) - 15, sx = 0.9 + R(30) / 100;
    const col = `rgb(${20 + R(80)},${30 + R(80)},${90 + R(120)})`;
    const j = () => R(5) - 2; // small wobble so segments are never perfectly straight
    const d = [...DIGIT[ch]].map((s) => { const [x1, y1, x2, y2] = SEG[s]; const mx = (x1 + x2) / 2 + j(), my = (y1 + y2) / 2 + j(); return `M${x1 + j()} ${y1 + j()} Q${mx} ${my} ${x2 + j()} ${y2 + j()}`; }).join(' ');
    parts.push(`<path d="${d}" transform="translate(${x0} ${y0}) rotate(${rot} 10 17) scale(${sx} 1)" stroke="${col}" stroke-width="${3 + R(2)}" stroke-linecap="round" fill="none"/>`);
  });
  for (let i = 0; i < 4; i++) parts.push(`<path d="M${R(w / 3)} ${R(h)} Q${R(w)} ${R(h)} ${w - R(w / 3)} ${R(h)}" stroke="rgb(${60 + R(140)},${60 + R(140)},${60 + R(140)})" stroke-width="${1 + R(2)}" fill="none"/>`);
  return `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${parts.join('')}</svg>`).toString('base64')}`;
}

export async function createCaptcha(ip: string) {
  await take(`captcha:${ip}`, 60, 600, 'Too many captcha requests. Please wait a few minutes.');
  const id = randomToken(18);
  const code = digits(config().captcha.length);
  await platform((t) => t.query("insert into tuitionhub.captcha_challenges (id, code_hash, expires_at) values ($1, $2, now() + make_interval(secs => $3))",
    [id, sha256(`${id}:${code}`), config().captcha.ttlSec]));
  return { captchaId: id, image: svg(code), expiresInSeconds: config().captcha.ttlSec };
}

export async function verifyCaptcha(id?: unknown, answer?: unknown) {
  const err = (m: string, f: string) => ApiError.bad(m, 'captcha', f).with('captchaRequired', true);
  if (typeof id !== 'string' || !id || answer == null || String(answer).trim() === '') throw err('Please type the number shown in the picture', 'Required');
  // single use: delete and read in one step
  const row = await platform((t) => t.one<{ code_hash: string; expired: boolean }>(
    'delete from tuitionhub.captcha_challenges where id = $1 returning code_hash, expires_at < now() as expired', [id]));
  if (!row || row.expired) { log.info('CAPTCHA failed: expired or already used'); throw err('The picture expired. Please type the new number.', 'Expired'); }
  if (!same(row.code_hash, sha256(`${id}:${String(answer).trim()}`))) { log.info('CAPTCHA failed: wrong number'); throw err('The number does not match the picture. Please try again.', 'Wrong number'); }
  log.debug('CAPTCHA ok');
}
