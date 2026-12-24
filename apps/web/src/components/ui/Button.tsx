import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'default' | 'primary' | 'danger' | 'ghost' | 'help';
export type ButtonSize = 'md' | 'sm' | 'xs';
export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; block?: boolean };

/**
 * Nút bấm chuẩn. variant: primary (việc chính của màn, mỗi vùng một nút) · danger (xoá, huỷ) · ghost (không viền) · help (hướng dẫn).
 * Nhận mọi thuộc tính của <button>. Như HTML: trong <form>, nút không khai type là nút gửi form.
 */
export function Button({ variant = 'default', size = 'md', block, className, ...rest }: ButtonProps) {
  const cls = ['btn', variant !== 'default' && `btn-${variant}`, size !== 'md' && `btn-${size}`, block && 'btn-block', className];
  return <button className={cls.filter(Boolean).join(' ')} {...rest} />;
}
