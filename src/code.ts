// A square code that a friend standing next to you can point their phone at.
import qrcode from 'qrcode-generator';
export function drawCode(into: HTMLElement, text: string) {
  const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(), ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path'); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  svg.setAttribute('viewBox', `0 0 ${n} ${n}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Code to scan with a phone camera'); svg.setAttribute('shape-rendering', 'crispEdges'); path.setAttribute('d', d); svg.append(path); into.replaceChildren(svg);
}
