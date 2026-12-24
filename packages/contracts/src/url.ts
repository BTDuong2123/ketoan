/**
 * Đường dẫn an toàn để mở / gọi: chỉ http(s). Chặn "javascript:", "data:"… — bấm vào là chạy mã trong phiên của người xem.
 */
export const isHttpUrl = (u: string): boolean => /^https?:\/\/[^\s]+$/i.test(u.trim());
