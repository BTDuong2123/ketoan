/** Các chỉ tiêu của Báo cáo tình hình tài chính và tài khoản lấy số. */

type Kind = 'debit' | 'credit' | 'contra' | 'debitByPartner' | 'creditByPartner';

export interface LineDef {
  code: string;
  name: string;
  /** Cấp trình bày: 0 tổng cộng, 1 mục A/B/C/D, 2 mục I/II, 3 chỉ tiêu, 4 chỉ tiêu con. */
  level: 0 | 1 | 2 | 3 | 4;
  kind?: Kind;
  accounts?: string[];
  /** Đầu số loại ra khỏi `accounts` (ví dụ 338 trừ 3387). */
  exclude?: string[];
  formula?: [string, 1 | -1][];
  /** Chỉ tiêu nhận thêm lãi lỗ chưa kết chuyển. */
  addUnclosedProfit?: boolean;
}

const sum = (...codes: string[]): [string, 1][] => codes.map((c) => [c, 1]);

/**
 * Chỉ tiêu theo mẫu B01-DN của Thông tư 99/2025/TT-BTC ("Báo cáo tình hình tài chính").
 * Chỉ tiêu lấy số khai trước chỉ tiêu công thức dùng tới nó là không bắt buộc: bảng được tính nhiều lượt.
 *
 * Số dư phải thu, phải trả, vay… mặc định trình bày ở chỉ tiêu NGẮN HẠN; phần dài hạn lấy từ màn "Phân loại dài hạn"
 * (xem TERM_MAP). Chi phí chờ phân bổ tách theo 2421 / 2422 và theo lịch phân bổ của thẻ tài sản.
 * Chỉ tiêu có accounts rỗng: phần mềm chưa có nghiệp vụ sinh số (luôn 0) nhưng vẫn in để đúng mẫu.
 */
export const BALANCE_SHEET_LINES: LineDef[] = [
  { code: '100', name: 'A. TÀI SẢN NGẮN HẠN', level: 1, formula: sum('110', '120', '130', '140', '150', '160') },
  { code: '110', name: 'I. Tiền và các khoản tương đương tiền', level: 2, formula: sum('111', '112') },
  { code: '111', name: '1. Tiền', level: 3, kind: 'debit', accounts: ['111', '112', '113'] },
  { code: '112', name: '2. Các khoản tương đương tiền', level: 3, kind: 'debit', accounts: ['1281'] },
  { code: '120', name: 'II. Đầu tư tài chính ngắn hạn', level: 2, formula: sum('121', '122', '123', '124', '125', '126') },
  { code: '121', name: '1. Chứng khoán kinh doanh', level: 3, kind: 'debit', accounts: ['121'] },
  { code: '122', name: '2. Dự phòng giảm giá chứng khoán kinh doanh (*)', level: 3, kind: 'contra', accounts: ['2291'] },
  { code: '123', name: '3. Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn', level: 3, kind: 'debit', accounts: ['128'], exclude: ['1281'] },
  { code: '124', name: '4. Dự phòng đầu tư nắm giữ đến ngày đáo hạn ngắn hạn (*)', level: 3, kind: 'contra', accounts: [] },
  { code: '125', name: '5. Đầu tư ngắn hạn khác', level: 3, kind: 'debit', accounts: [] },
  { code: '126', name: '6. Dự phòng tổn thất các khoản đầu tư ngắn hạn khác (*)', level: 3, kind: 'contra', accounts: [] },
  { code: '130', name: 'III. Các khoản phải thu ngắn hạn', level: 2, formula: sum('131', '132', '133', '134', '135', '136', '137') },
  { code: '131', name: '1. Phải thu ngắn hạn của khách hàng', level: 3, kind: 'debitByPartner', accounts: ['131'] },
  { code: '132', name: '2. Trả trước cho người bán ngắn hạn', level: 3, kind: 'debitByPartner', accounts: ['331'] },
  { code: '133', name: '3. Phải thu nội bộ ngắn hạn', level: 3, kind: 'debitByPartner', accounts: ['1362', '1363', '1368', '336'], exclude: ['3361'] },
  { code: '134', name: '4. Phải thu theo tiến độ hợp đồng xây dựng', level: 3, kind: 'debitByPartner', accounts: ['337'] },
  { code: '135', name: '5. Phải thu ngắn hạn khác', level: 3, kind: 'debitByPartner', accounts: ['138', '141', '244', '334', '335', '338', '344'], exclude: ['1381', '1383', '3387'] },
  { code: '136', name: '6. Dự phòng phải thu ngắn hạn khó đòi (*)', level: 3, kind: 'contra', accounts: ['2293'] },
  { code: '137', name: '7. Tài sản thiếu chờ xử lý', level: 3, kind: 'debit', accounts: ['1381'] },
  { code: '140', name: 'IV. Hàng tồn kho', level: 2, formula: sum('141', '142') },
  { code: '141', name: '1. Hàng tồn kho', level: 3, kind: 'debit', accounts: ['151', '152', '153', '154', '155', '156', '157', '158'] },
  { code: '142', name: '2. Dự phòng giảm giá hàng tồn kho (*)', level: 3, kind: 'contra', accounts: ['2294'] },
  { code: '150', name: 'V. Tài sản sinh học ngắn hạn', level: 2, formula: sum('151', '152', '153') },
  { code: '151', name: '1. Súc vật nuôi lấy sản phẩm một lần ngắn hạn', level: 3, kind: 'debit', accounts: [] },
  { code: '152', name: '2. Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần ngắn hạn', level: 3, kind: 'debit', accounts: [] },
  { code: '153', name: '3. Dự phòng tổn thất tài sản sinh học ngắn hạn (*)', level: 3, kind: 'contra', accounts: [] },
  { code: '160', name: 'VI. Tài sản ngắn hạn khác', level: 2, formula: sum('161', '162', '163', '164', '165') },
  { code: '161', name: '1. Chi phí chờ phân bổ ngắn hạn', level: 3, kind: 'debit', accounts: ['242'], exclude: ['2422'] },
  { code: '162', name: '2. Thuế giá trị gia tăng được khấu trừ', level: 3, kind: 'debit', accounts: ['133'] },
  { code: '163', name: '3. Thuế và các khoản khác phải thu Nhà nước', level: 3, kind: 'debitByPartner', accounts: ['333', '1383'] },
  { code: '164', name: '4. Giao dịch mua bán lại trái phiếu Chính phủ', level: 3, kind: 'debit', accounts: ['171'] },
  { code: '165', name: '5. Tài sản ngắn hạn khác', level: 3, kind: 'debit', accounts: [] },

  { code: '200', name: 'B. TÀI SẢN DÀI HẠN', level: 1, formula: sum('210', '220', '230', '240', '250', '260', '270') },
  { code: '210', name: 'I. Các khoản phải thu dài hạn', level: 2, formula: sum('211', '212', '213', '214', '215', '216') },
  { code: '211', name: '1. Phải thu dài hạn của khách hàng', level: 3, kind: 'debit', accounts: [] },
  { code: '212', name: '2. Trả trước cho người bán dài hạn', level: 3, kind: 'debit', accounts: [] },
  { code: '213', name: '3. Vốn kinh doanh ở đơn vị trực thuộc', level: 3, kind: 'debit', accounts: ['1361'] },
  { code: '214', name: '4. Phải thu nội bộ dài hạn', level: 3, kind: 'debit', accounts: [] },
  { code: '215', name: '5. Phải thu dài hạn khác', level: 3, kind: 'debit', accounts: [] },
  { code: '216', name: '6. Dự phòng phải thu dài hạn khó đòi (*)', level: 3, kind: 'contra', accounts: [] },
  { code: '220', name: 'II. Tài sản cố định', level: 2, formula: sum('221', '224', '227') },
  { code: '221', name: '1. Tài sản cố định hữu hình', level: 3, formula: sum('222', '223') },
  { code: '222', name: '- Nguyên giá', level: 4, kind: 'debit', accounts: ['211'] },
  { code: '223', name: '- Giá trị hao mòn luỹ kế (*)', level: 4, kind: 'contra', accounts: ['2141'] },
  { code: '224', name: '2. Tài sản cố định thuê tài chính', level: 3, formula: sum('225', '226') },
  { code: '225', name: '- Nguyên giá', level: 4, kind: 'debit', accounts: ['212'] },
  { code: '226', name: '- Giá trị hao mòn luỹ kế (*)', level: 4, kind: 'contra', accounts: ['2142'] },
  { code: '227', name: '3. Tài sản cố định vô hình', level: 3, formula: sum('228', '229') },
  { code: '228', name: '- Nguyên giá', level: 4, kind: 'debit', accounts: ['213'] },
  { code: '229', name: '- Giá trị hao mòn luỹ kế (*)', level: 4, kind: 'contra', accounts: ['2143'] },
  { code: '230', name: 'III. Tài sản sinh học dài hạn', level: 2, formula: sum('231', '236', '237', '238') },
  { code: '231', name: '1. Súc vật nuôi cho sản phẩm định kỳ dài hạn', level: 3, kind: 'debit', accounts: ['215'] },
  { code: '236', name: '2. Súc vật nuôi lấy sản phẩm một lần dài hạn', level: 3, kind: 'debit', accounts: [] },
  { code: '237', name: '3. Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần dài hạn', level: 3, kind: 'debit', accounts: [] },
  { code: '238', name: '4. Dự phòng tổn thất tài sản sinh học dài hạn (*)', level: 3, kind: 'contra', accounts: ['2295'] },
  { code: '240', name: 'IV. Bất động sản đầu tư', level: 2, formula: sum('241', '242') },
  { code: '241', name: '- Nguyên giá', level: 4, kind: 'debit', accounts: ['217'] },
  { code: '242', name: '- Giá trị hao mòn luỹ kế (*)', level: 4, kind: 'contra', accounts: ['2147'] },
  { code: '250', name: 'V. Tài sản dở dang dài hạn', level: 2, formula: sum('251', '252') },
  { code: '251', name: '1. Chi phí sản xuất, kinh doanh dở dang dài hạn', level: 3, kind: 'debit', accounts: [] },
  { code: '252', name: '2. Chi phí xây dựng cơ bản dở dang', level: 3, kind: 'debit', accounts: ['241'] },
  { code: '260', name: 'VI. Đầu tư tài chính dài hạn', level: 2, formula: sum('261', '262', '263', '264', '265', '266') },
  { code: '261', name: '1. Đầu tư vào công ty con', level: 3, kind: 'debit', accounts: ['221'] },
  { code: '262', name: '2. Đầu tư vào công ty liên doanh, liên kết', level: 3, kind: 'debit', accounts: ['222'] },
  { code: '263', name: '3. Đầu tư góp vốn vào đơn vị khác', level: 3, kind: 'debit', accounts: ['2281'] },
  { code: '264', name: '4. Dự phòng tổn thất đầu tư vào đơn vị khác dài hạn (*)', level: 3, kind: 'contra', accounts: ['2292'] },
  { code: '265', name: '5. Đầu tư nắm giữ đến ngày đáo hạn dài hạn', level: 3, kind: 'debit', accounts: [] },
  { code: '266', name: '6. Dự phòng tổn thất đầu tư nắm giữ đến ngày đáo hạn dài hạn (*)', level: 3, kind: 'contra', accounts: [] },
  { code: '270', name: 'VII. Tài sản dài hạn khác', level: 2, formula: sum('271', '272', '273', '274') },
  { code: '271', name: '1. Chi phí chờ phân bổ dài hạn', level: 3, kind: 'debit', accounts: ['2422'] },
  { code: '272', name: '2. Tài sản thuế thu nhập hoãn lại', level: 3, kind: 'debit', accounts: ['243'] },
  { code: '273', name: '3. Thiết bị, vật tư, phụ tùng thay thế dài hạn', level: 3, kind: 'debit', accounts: [] },
  { code: '274', name: '4. Tài sản dài hạn khác', level: 3, kind: 'debit', accounts: ['2288'] },
  { code: '280', name: 'TỔNG CỘNG TÀI SẢN (280 = 100 + 200)', level: 0, formula: sum('100', '200') },

  { code: '300', name: 'C. NỢ PHẢI TRẢ', level: 1, formula: sum('310', '330') },
  { code: '310', name: 'I. Nợ ngắn hạn', level: 2, formula: sum('311', '312', '313', '314', '315', '316', '317', '318', '319', '320', '321', '322', '323', '324', '325') },
  { code: '311', name: '1. Phải trả người bán ngắn hạn', level: 3, kind: 'creditByPartner', accounts: ['331'] },
  { code: '312', name: '2. Người mua trả tiền trước ngắn hạn', level: 3, kind: 'creditByPartner', accounts: ['131'] },
  { code: '313', name: '3. Phải trả cổ tức, lợi nhuận', level: 3, kind: 'credit', accounts: ['332'] },
  { code: '314', name: '4. Thuế và các khoản phải nộp Nhà nước ngắn hạn', level: 3, kind: 'creditByPartner', accounts: ['333'] },
  { code: '315', name: '5. Phải trả người lao động', level: 3, kind: 'creditByPartner', accounts: ['334'] },
  { code: '316', name: '6. Chi phí phải trả ngắn hạn', level: 3, kind: 'creditByPartner', accounts: ['335'] },
  { code: '317', name: '7. Phải trả nội bộ ngắn hạn', level: 3, kind: 'creditByPartner', accounts: ['336', '1362', '1363', '1368'], exclude: ['3361'] },
  { code: '318', name: '8. Phải trả theo tiến độ hợp đồng xây dựng', level: 3, kind: 'creditByPartner', accounts: ['337'] },
  { code: '319', name: '9. Doanh thu chờ phân bổ ngắn hạn', level: 3, kind: 'credit', accounts: ['3387'] },
  { code: '320', name: '10. Phải trả ngắn hạn khác', level: 3, kind: 'creditByPartner', accounts: ['338', '138', '141', '244', '344'], exclude: ['3387', '1381', '1383'] },
  { code: '321', name: '11. Vay và nợ thuê tài chính ngắn hạn', level: 3, kind: 'credit', accounts: ['341', '3431'], exclude: ['34112'] },
  { code: '322', name: '12. Dự phòng phải trả ngắn hạn', level: 3, kind: 'credit', accounts: ['352'] },
  { code: '323', name: '13. Quỹ khen thưởng, phúc lợi', level: 3, kind: 'credit', accounts: ['353'] },
  { code: '324', name: '14. Quỹ bình ổn giá', level: 3, kind: 'credit', accounts: ['357'] },
  { code: '325', name: '15. Giao dịch mua bán lại trái phiếu Chính phủ', level: 3, kind: 'credit', accounts: [] },
  { code: '330', name: 'II. Nợ dài hạn', level: 2, formula: sum('331', '332', '333', '334', '335', '336', '337', '338', '339', '340', '341', '342', '343', '344') },
  { code: '331', name: '1. Phải trả người bán dài hạn', level: 3, kind: 'credit', accounts: [] },
  { code: '332', name: '2. Người mua trả tiền trước dài hạn', level: 3, kind: 'credit', accounts: [] },
  { code: '333', name: '3. Thuế và các khoản phải nộp Nhà nước dài hạn', level: 3, kind: 'credit', accounts: [] },
  { code: '334', name: '4. Chi phí phải trả dài hạn', level: 3, kind: 'credit', accounts: [] },
  { code: '335', name: '5. Phải trả nội bộ về vốn kinh doanh', level: 3, kind: 'credit', accounts: ['3361'] },
  { code: '336', name: '6. Phải trả nội bộ dài hạn', level: 3, kind: 'credit', accounts: [] },
  { code: '337', name: '7. Doanh thu chờ phân bổ dài hạn', level: 3, kind: 'credit', accounts: [] },
  { code: '338', name: '8. Phải trả dài hạn khác', level: 3, kind: 'credit', accounts: [] },
  { code: '339', name: '9. Vay và nợ thuê tài chính dài hạn', level: 3, kind: 'credit', accounts: ['34112'] },
  { code: '340', name: '10. Trái phiếu chuyển đổi', level: 3, kind: 'credit', accounts: ['3432'] },
  { code: '341', name: '11. Cổ phiếu ưu đãi', level: 3, kind: 'credit', accounts: [] },
  { code: '342', name: '12. Thuế thu nhập hoãn lại phải trả', level: 3, kind: 'credit', accounts: ['347'] },
  { code: '343', name: '13. Dự phòng phải trả dài hạn', level: 3, kind: 'credit', accounts: [] },
  { code: '344', name: '14. Quỹ phát triển khoa học và công nghệ', level: 3, kind: 'credit', accounts: ['356'] },

  { code: '400', name: 'D. VỐN CHỦ SỞ HỮU', level: 1, formula: sum('411', '412', '413', '414', '415', '416', '417', '418', '419', '420') },
  { code: '411', name: '1. Vốn góp của chủ sở hữu', level: 3, kind: 'credit', accounts: ['4111'] },
  { code: '412', name: '2. Thặng dư vốn', level: 3, kind: 'credit', accounts: ['4112'] },
  { code: '413', name: '3. Quyền chọn chuyển đổi trái phiếu', level: 3, kind: 'credit', accounts: ['4113'] },
  { code: '414', name: '4. Vốn khác của chủ sở hữu', level: 3, kind: 'credit', accounts: ['411'], exclude: ['4111', '4112', '4113'] },
  { code: '415', name: '5. Cổ phiếu mua lại của chính mình (*)', level: 3, kind: 'credit', accounts: ['419'] },
  { code: '416', name: '6. Chênh lệch đánh giá lại tài sản', level: 3, kind: 'credit', accounts: ['412'] },
  { code: '417', name: '7. Chênh lệch tỷ giá hối đoái', level: 3, kind: 'credit', accounts: ['413'] },
  { code: '418', name: '8. Quỹ đầu tư phát triển', level: 3, kind: 'credit', accounts: ['414'] },
  { code: '419', name: '9. Quỹ khác thuộc vốn chủ sở hữu', level: 3, kind: 'credit', accounts: ['418'] },
  { code: '420', name: '10. Lợi nhuận sau thuế chưa phân phối', level: 3, formula: sum('420a', '420b') },
  { code: '420a', name: '- LNST chưa phân phối luỹ kế đến cuối kỳ trước', level: 4, kind: 'credit', accounts: ['4211'] },
  { code: '420b', name: '- LNST chưa phân phối kỳ này', level: 4, kind: 'credit', accounts: ['4212'], addUnclosedProfit: true },
  { code: '440', name: 'TỔNG CỘNG NGUỒN VỐN (440 = 300 + 400)', level: 0, formula: sum('300', '400') },
];
