/** Flash a row/cell for a line, opening its section first. */
export function revealLine(lineId: string) {
  requestAnimationFrame(() => {
    const el = document.getElementById(`line-${lineId}`);
    if (!el) return;
    el.closest('details')?.setAttribute('open', '');
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('pulse');
    setTimeout(() => el.classList.remove('pulse'), 1600);
  });
}
