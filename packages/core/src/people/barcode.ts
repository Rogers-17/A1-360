/**
 * Code 128 (set B) barcodes for staff IDs, drawn as SVG: the barcode on the
 * staff profile shows the staff ID in a form a barcode reader can type.
 * It holds the plain ID, so it is never accepted for check-in (the signed
 * QR code is).
 *
 * Each pattern lists the widths of bar, space, bar, space, bar, space in
 * modules; every symbol is 11 modules wide (the stop is 13).
 */
export const CODE128_PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232',
] as const;
export const CODE128_STOP = '2331112';
const START_B = 104;

/** The symbol values for `text` in set B, with start and checksum (no stop); null if a character is outside printable ASCII. */
export function code128Values(text: string): number[] | null {
  const values = [START_B];
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code < 32 || code > 126) return null;
    values.push(code - 32);
  }
  const checksum = values.reduce((sum, v, i) => sum + v * (i === 0 ? 1 : i), 0) % 103;
  return [...values, checksum];
}

/** The barcode as an SVG string, bars only (the page prints the text under it), or null if the text can't be encoded. */
export function code128Svg(text: string, options: { height?: number; module?: number } = {}): string | null {
  const values = text ? code128Values(text) : null;
  if (!values) return null;
  const height = options.height ?? 40;
  const unit = options.module ?? 1;
  const widths = [...values.map((v) => CODE128_PATTERNS[v]!).join(''), ...CODE128_STOP].map(Number);
  const quiet = 10;
  let x = quiet;
  const bars: string[] = [];
  widths.forEach((w, i) => {
    if (i % 2 === 0) bars.push(`M${x * unit} 0h${w * unit}v${height}h${-w * unit}z`);
    x += w;
  });
  const width = (x + quiet) * unit;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" shape-rendering="crispEdges"><path fill="#140F39" d="${bars.join('')}"/></svg>`;
}
