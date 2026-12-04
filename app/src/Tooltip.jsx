import { createContext, useContext } from 'react';

export const TooltipContext = createContext(() => {});
export const useTooltip = () => useContext(TooltipContext);

/** tip = { x, y, content } in client coordinates. React escapes all text content. */
export default function Tooltip({ tip }) {
  if (!tip) return null;
  const pad = 14;
  const left = Math.min(tip.x + pad, window.innerWidth - 290);
  const top = tip.y + pad + 160 > window.innerHeight ? tip.y - 120 : tip.y + pad;
  return <div className="tooltip" style={{ left, top }}>{tip.content}</div>;
}
