/**
 * Đọc số tiền thành chữ tiếng Việt (dùng trên phiếu thu, phiếu chi in ra).
 *   amountInWords(1250000) → "Một triệu hai trăm năm mươi nghìn đồng chẵn"
 */
const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const UNITS = ['', ' nghìn', ' triệu', ' tỷ', ' nghìn tỷ', ' triệu tỷ'];

/** Đọc một nhóm ba chữ số. `full`: nhóm không đứng đầu nên phải đọc đủ "không trăm", "lẻ". */
function readTriple(n: number, full: boolean): string {
  const hundreds = Math.floor(n / 100);
  const tens = Math.floor((n % 100) / 10);
  const ones = n % 10;
  const out: string[] = [];
  if (hundreds > 0 || full) out.push(`${DIGITS[hundreds]} trăm`);
  if (tens > 1) {
    out.push(`${DIGITS[tens]} mươi`);
    if (ones === 1) out.push('mốt');
    else if (ones === 4) out.push('tư');
    else if (ones === 5) out.push('lăm');
    else if (ones > 0) out.push(DIGITS[ones]!);
  } else if (tens === 1) {
    out.push('mười');
    if (ones === 5) out.push('lăm');
    else if (ones > 0) out.push(DIGITS[ones]!);
  } else if (ones > 0) {
    if (hundreds > 0 || full) out.push('lẻ');
    out.push(DIGITS[ones]!);
  }
  return out.join(' ');
}

export function amountInWords(amount: number): string {
  const n = Math.round(Math.abs(amount));
  if (n === 0) return 'Không đồng';
  const groups: number[] = [];
  for (let rest = n; rest > 0; rest = Math.floor(rest / 1000)) groups.push(rest % 1000);
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    if (groups[i] === 0) continue;
    parts.push(readTriple(groups[i]!, i < groups.length - 1) + UNITS[i]);
  }
  const text = `${amount < 0 ? 'âm ' : ''}${parts.join(' ')} đồng chẵn`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
