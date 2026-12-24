/**
 * Câu báo lỗi kiểm tra dữ liệu (zod).
 *
 * zod 4 đổi câu tiếng Anh mặc định và bỏ `received` khỏi lỗi trả về; giá trị sai chỉ còn thấy được lúc zod dựng câu báo.
 * Nên đặt câu mặc định ở đây (`defaultMessage`), theo đúng lời của zod 3: nhiều chỗ ghép thẳng câu này vào thông báo cho
 * người dùng, và `issueText` dựa vào nó để biết trường bị thiếu hay sai kiểu. Câu viết riêng trong khuôn vẫn được ưu tiên.
 */
import { z } from 'zod';

const REQUIRED = 'Required';
const INVALID_ENUM = 'Invalid enum value.';

function typeOf(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isNaN(v) ? 'nan' : 'number';
  return typeof v;
}

const FORMAT_NAMES = new Set(['email', 'url', 'uuid']);
const EXPECTED_NAMES: Record<string, string> = { int: 'integer', record: 'object' };
const wrongType = (expected: string, received: string) => (received === 'undefined' ? REQUIRED : `Expected ${expected}, received ${received}`);

function sizeMessage(i: z.core.$ZodRawIssue<z.core.$ZodIssueTooSmall | z.core.$ZodIssueTooBig>): string | undefined {
  const { origin, inclusive = true } = i;
  const atLeast = i.code === 'too_small';
  const limit = String(i.code === 'too_small' ? i.minimum : i.maximum);
  const bound = i.exact ? 'exactly' : atLeast ? 'at least' : 'at most';
  if (origin === 'array') return `Array must contain ${bound} ${limit} element(s)`;
  if (origin === 'string') return `String must contain ${bound} ${limit} character(s)`;
  if (origin === 'number' || origin === 'int') return `Number must be ${atLeast ? 'greater' : 'less'} than ${inclusive ? 'or equal to ' : ''}${limit}`;
  return undefined;
}

/** Câu mặc định khi khuôn không tự đặt câu; undefined = để zod dùng câu của nó. */
function defaultMessage(i: z.core.$ZodRawIssue): string | undefined {
  switch (i.code) {
    case 'invalid_type': {
      const received = i.expected === 'int' && typeof i.input === 'number' ? 'float' : typeOf(i.input);
      return wrongType(EXPECTED_NAMES[i.expected] ?? i.expected, received);
    }
    case 'invalid_value': {
      if (i.inst instanceof z.ZodLiteral) return `Invalid literal value, expected ${JSON.stringify(i.values[0])}`;
      const options = i.values.map((v) => `'${String(v)}'`).join(' | ');
      return typeof i.input === 'string' ? `${INVALID_ENUM} Expected ${options}, received '${i.input}'` : wrongType(options, typeOf(i.input));
    }
    case 'invalid_format': return FORMAT_NAMES.has(i.format) ? `Invalid ${i.format}` : 'Invalid';
    case 'too_small':
    case 'too_big': return sizeMessage(i);
    case 'invalid_union': {
      const options = i.inst instanceof z.ZodDiscriminatedUnion ? i.inst._zod.propValues[i.inst.def.discriminator] : undefined;
      return options ? `Invalid discriminator value. Expected ${[...options].map((v) => `'${String(v)}'`).join(' | ')}` : 'Invalid input';
    }
    case 'unrecognized_keys': return `Unrecognized key(s) in object: ${i.keys.map((k) => `'${k}'`).join(', ')}`;
    default: return 'Invalid input';
  }
}

z.config({ customError: defaultMessage });

/** Tên tiếng Việt của các trường hay gặp trong lỗi kiểm tra dữ liệu. */
const FIELD_LABEL: Record<string, string> = {
  items: 'Danh sách', lines: 'Dòng phiếu', code: 'Mã', name: 'Tên', amount: 'Số tiền', note: 'Ghi chú', description: 'Diễn giải',
  period: 'Kỳ', from: 'Từ ngày', to: 'Đến ngày', docDate: 'Ngày chứng từ', branchCode: 'Chi nhánh', departmentCode: 'Bộ phận',
  costItemCode: 'Khoản mục', costItem: 'Khoản mục', accountCode: 'Tài khoản', debitAccount: 'TK Nợ', creditAccount: 'TK Có',
  partnerCode: 'Đối tượng', taxCode: 'Mã số thuế', quantity: 'Số lượng', price: 'Đơn giá', reasonCode: 'Lý do', sku: 'Mã hàng',
};

/** Lý do lỗi bằng tiếng Việt. */
function reasonText(i: z.core.$ZodIssue): string {
  switch (i.code) {
    case 'invalid_type':
    case 'invalid_value': {
      if (i.message === REQUIRED) return 'thiếu';
      const expected = /^Expected (.+), received \w+$/s.exec(i.message)?.[1];
      if (expected) return `sai kiểu (cần ${expected})`;
      if (i.code === 'invalid_value' && i.message.startsWith(INVALID_ENUM)) return `phải là một trong: ${i.values.join(', ')}`;
      break;
    }
    case 'too_small':
      if (i.origin === 'array') return `phải có ít nhất ${String(i.minimum)} dòng`;
      if (i.origin === 'string') return Number(i.minimum) <= 1 ? 'không được để trống' : `ít nhất ${String(i.minimum)} ký tự`;
      return `không được nhỏ hơn ${String(i.minimum)}`;
    case 'too_big':
      if (i.origin === 'array') return `tối đa ${String(i.maximum)} dòng`;
      return i.origin === 'string' ? `tối đa ${String(i.maximum)} ký tự` : `không được lớn hơn ${String(i.maximum)}`;
  }
  return /^[ -~]*$/.test(i.message) ? 'không hợp lệ' : i.message; // toàn ký tự ASCII = câu tiếng Anh mặc định của zod
}

/** Câu tiếng Việt cho một lỗi kiểm tra dữ liệu của zod (đường dẫn trường + lý do). */
function issueText(i: z.core.$ZodIssue): string {
  const where = i.path.map((p) => (typeof p === 'number' ? `dòng ${p + 1}` : FIELD_LABEL[String(p)] ?? String(p))).join(' › ');
  return `${where || 'dữ liệu'}: ${reasonText(i)}`;
}

/**
 * Các câu tiếng Việt cho một lần kiểm. zod 4 vẫn đo độ dài của giá trị sai kiểu (vd gửi mảng rỗng vào ô chữ): trường đã báo
 * sai kiểu thì bỏ các lỗi sau của chính nó.
 */
export function issueTexts(issues: readonly z.core.$ZodIssue[]): string[] {
  const wrong = new Set<string>();
  return issues.flatMap((i) => {
    const at = JSON.stringify(i.path);
    if (wrong.has(at)) return [];
    if (i.code === 'invalid_type') wrong.add(at);
    return [issueText(i)];
  });
}
