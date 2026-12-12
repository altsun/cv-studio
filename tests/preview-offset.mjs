// A hidden preview can return a valid DOM node with a zero-size rectangle.
// Do not treat that as evidence that an entry starts at the page edge.
export function measurableOffset({ label, expected, width, pageWidth, left, pageLeft }) {
  if (label !== expected || ![width, pageWidth, left, pageLeft].every(Number.isFinite)
      || width <= 0 || pageWidth <= 0) return null;
  return left - pageLeft;
}
