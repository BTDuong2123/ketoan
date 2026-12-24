/**
 * Khung chặn lỗi của một màn: màn đó hỏng thì chỉ màn đó báo lỗi, menu và các thẻ khác vẫn dùng được.
 * Lỗi hay gặp: phần mềm vừa được cập nhật nên gói JS cũ không còn trên máy chủ: tải lại trang là hết.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Alert, Button } from '@/components/ui';

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) { return { error }; }

  override componentDidCatch(error: Error, info: ErrorInfo) { console.error('Màn hình gặp lỗi', error, info.componentStack); }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <Alert tone="bad">
        <p><b>Màn hình này gặp lỗi.</b> Các thẻ khác vẫn dùng được. Nếu phần mềm vừa cập nhật, hãy tải lại trang.</p>
        <p className="muted">{error.message}</p>
        <div className="row">
          <Button type="button" onClick={() => this.setState({ error: null })}>Thử lại</Button>
          <Button type="button" variant="primary" onClick={() => window.location.reload()}>Tải lại trang</Button>
        </div>
      </Alert>
    );
  }
}
