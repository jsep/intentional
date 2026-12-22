/**
 * Where a row dragged by `translation` from `from` lands: it passes a neighbour once it covers
 * half of that neighbour's height. An unmeasured neighbour (height 0) stops it.
 */
export function dragDropIndex(heights: readonly number[], from: number, translation: number) {
  const step = translation > 0 ? 1 : -1;
  let to = from;
  let remaining = Math.abs(translation);
  while (to + step >= 0 && to + step < heights.length) {
    const next = heights[to + step] ?? 0;
    if (next === 0 || remaining < next / 2) break;
    remaining -= next;
    to += step;
  }
  return to;
}

/** How far a resting row slides aside while the row lifted from `from` is held over `to`. */
export function dragRowShift(index: number, from: number, to: number, liftedHeight: number) {
  if (from === -1 || index === from) return 0;
  if (from < to && index > from && index <= to) return -liftedHeight;
  if (from > to && index < from && index >= to) return liftedHeight;
  return 0;
}

/** `items` with the one at `from` moved to `to`. */
export function moveListItem<T>(items: readonly T[], from: number, to: number): readonly T[] {
  if (from === to || from < 0 || from >= items.length || to < 0 || to >= items.length) {
    return items;
  }
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved as T);
  return next;
}
