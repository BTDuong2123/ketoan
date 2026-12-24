/** Bề rộng / trạng thái thu gọn của menu chức năng: kéo mép phải để đổi, nhớ theo máy. */
import { useState, type MouseEvent as ReactMouseEvent } from 'react';
import { readLocal, writeLocal } from '@/lib/localStore';

const WIDTH_KEY = 'ketoan.sidenav.width';
const COLLAPSED_KEY = 'ketoan.sidenav.collapsed';
const MIN = 200;
const MAX = 520;
const DEFAULT = 256;

export function useSideNavSize() {
  const [width, setWidth] = useState(() => { const w = readLocal<number>(WIDTH_KEY, DEFAULT); return w >= MIN && w <= MAX ? w : DEFAULT; });
  const [collapsed, setCollapsed] = useState(() => readLocal<boolean>(COLLAPSED_KEY, false));
  const collapse = (v: boolean) => { writeLocal(COLLAPSED_KEY, v); setCollapsed(v); };
  const startResize = (e: ReactMouseEvent) => {
    e.preventDefault();
    const x0 = e.clientX;
    let w = width;
    const move = (ev: MouseEvent) => { w = Math.min(MAX, Math.max(MIN, width + ev.clientX - x0)); setWidth(w); };
    const up = () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); document.body.style.cursor = ''; writeLocal(WIDTH_KEY, w); };
    document.body.style.cursor = 'col-resize';
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  };
  return { width, collapsed, collapse, startResize };
}
