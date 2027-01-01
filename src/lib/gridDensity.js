let density = 'comfortable';
const listeners = new Set();

export function getGridDensity() {
  return density;
}

export function isCompactDensity() {
  return density === 'compact';
}

export function setGridDensity(next) {
  const value = next === 'compact' ? 'compact' : 'comfortable';
  if (value === density) return density;
  density = value;
  listeners.forEach((fn) => { try { fn(density); } catch (e) { /* noop */ } });
  return density;
}

export function toggleGridDensity() {
  return setGridDensity(density === 'compact' ? 'comfortable' : 'compact');
}

export function subscribeGridDensity(fn) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
