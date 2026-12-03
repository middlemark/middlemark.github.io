/** Avatar text: initials of up to two words ("Ana Ruiz" → "AR", "Climber 2" → "C2"). */
export function initials(name: string, index: number): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return String(index + 1);
  return words
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
}
