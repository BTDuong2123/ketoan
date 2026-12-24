/**
 * Nhóm menu của phân hệ Quỹ (thanh bên trái + trang chủ phân hệ). Mục có path mở màn; mục không path = chưa làm.
 * Mã chức năng (ACC.., DM..) và khoá mục giữ nguyên (màn đã ghim không mất). Muốn nhóm hiện thêm ở phân hệ khác: thêm khoá
 * nhóm vào manifest của phân hệ đó.
 */
import type { MenuItem } from '@ketoan/contracts';

export const cashMenu: MenuItem[] = [
  // Phân hệ Quỹ: như nhóm Quỹ của phần mềm cũ (Q1 Số dư quỹ, Q2 Phiếu chuyển tiền, NH1 Số dư ngân hàng). Kế toán xác nhận
  // phiếu chuyển tiền ở đây; phiếu thu / chi / báo nợ / báo có và báo cáo quỹ là lối tắt (vẫn nằm ở phân hệ Kế toán).
  {
    key: 'cash-operations',
    label: 'Nghiệp vụ quỹ',
    children: [
      { key: 'cash-transfers', label: 'Phiếu chuyển tiền', path: '/cash/cash-transfers', code: 'Q2' },
      { key: 'cash-cash-receipts', label: 'Phiếu thu', path: '/operations/cash-receipts', code: 'ACC51' },
      { key: 'cash-cash-payments', label: 'Phiếu chi', path: '/operations/cash-payments', code: 'ACC52' },
      { key: 'cash-bank-payments', label: 'Phiếu báo nợ', path: '/operations/bank-payments', code: 'ACC53' },
      { key: 'cash-bank-receipts', label: 'Phiếu báo có', path: '/operations/bank-receipts', code: 'ACC54' },
    ],
  },
  {
    key: 'cash-reports',
    label: 'BC Quỹ & ngân hàng',
    children: [
      { key: 'cash-cash-balances', label: 'Bảng kê số dư tiền', path: '/cash/cash-balances', code: 'ACC80' },
      { key: 'cash-cash-book', label: 'BC Sổ quỹ tiền mặt', path: '/cash/cash-book', code: 'ACC55' },
      { key: 'cash-bank-deposits', label: 'BC Tiền gửi ngân hàng', path: '/cash/bank-deposits', code: 'ACC56' },
      { key: 'cash-receipt-journal', label: 'Sổ nhật ký thu tiền', path: '/cash/cash-receipt-journal', code: 'ACC72' },
      { key: 'cash-payment-journal', label: 'Sổ nhật ký chi tiền', path: '/cash/cash-payment-journal', code: 'ACC73' },
      { key: 'cash-cash-detail', label: 'Sổ kế toán chi tiết quỹ TM', path: '/cash/cash-detail', code: 'ACC76' },
    ],
  },
];
