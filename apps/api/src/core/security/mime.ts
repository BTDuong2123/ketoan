/**
 * Loại tệp trả về cho tệp người dùng tải lên. Loại do người tải lên tự khai nên chỉ trả các loại trình duyệt không chạy mã được;
 * còn lại (HTML, SVG, XML…) trả dạng tệp nhị phân để không thành trang web chạy trong phiên của người xem.
 */
const SAFE = /^(application\/pdf|image\/(png|jpeg|gif|webp|bmp)|text\/(plain|csv)|application\/(msword|vnd\.ms-excel|vnd\.openxmlformats-officedocument\.[a-z.]+))$/;

export const safeMime = (mime: string): string => (SAFE.test(mime) ? mime : 'application/octet-stream');
