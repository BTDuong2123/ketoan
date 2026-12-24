/** Ô chữ ký cuối trang, chỉ hiện khi in sổ / báo cáo. */
const SIGNERS = [['Người lập biểu', '(Ký, họ tên)'], ['Kế toán trưởng', '(Ký, họ tên)'], ['Giám đốc', '(Ký, họ tên, đóng dấu)']] as const;

export function PrintSign() {
  return <div className="print-sign">{SIGNERS.map(([who, note]) => <div key={who}><b>{who}</b><span>{note}</span></div>)}</div>;
}
