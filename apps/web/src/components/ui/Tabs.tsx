import type { ButtonHTMLAttributes, HTMLAttributes } from 'react';

/** Dải thẻ xem trong một màn: <Tabs><Tab active={v === 'a'} onClick={…}>A</Tab>…</Tabs> */
export function Tabs({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div role="tablist" className={`tabs ${className ?? ''}`.trimEnd()} {...rest} />;
}

export function Tab({ active, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return <button type="button" role="tab" aria-selected={Boolean(active)} className={['tab', active && 'active', className].filter(Boolean).join(' ')} {...rest} />;
}
