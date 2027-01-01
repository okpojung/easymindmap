/** 영구 삭제까지 남은 날 — 올림. 지났으면 0, 기한이 없으면(판매 기록) null */
export function trashDaysLeft(purgeAt: string | null, now = Date.now()): number | null {
  if (!purgeAt) return null;
  return Math.max(0, Math.ceil((Date.parse(purgeAt) - now) / 86_400_000));
}
