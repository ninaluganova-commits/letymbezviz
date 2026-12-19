import { categories, formats, origins } from './data.js';

export const storageKey = 'letim-planner-v1';
const dayMs = 86_400_000;

export function createTrip(template) {
  return {
    id: crypto.randomUUID(),
    title: template?.title ?? '',
    origin: origins[0],
    travelers: template?.travelers ?? 2,
    format: template ? formats[template.format] : formats[0],
    start: template?.start ?? '',
    end: template?.end ?? '',
    stops: template?.stops.map(([city, country]) => ({ city, country })) ?? [],
    costs: Object.fromEntries(categories.map(({ id }, i) => [id, template?.cost[i] ?? 0])),
    checks: {},
    passport: '',
    entries: {}
  };
}

export function nights(trip) {
  if (!trip.start || !trip.end) return null;
  const difference = (Date.parse(trip.end) - Date.parse(trip.start)) / dayMs;
  return Number.isFinite(difference) && difference >= 0 ? difference : null;
}

export function countries(trip) {
  return [...new Set(trip.stops.map(stop => stop.country.trim()).filter(Boolean))];
}

export function total(trip) {
  return categories.reduce((sum, { id }) => sum + (Number(trip.costs[id]) || 0), 0);
}

export function readState(storage, initial) {
  try {
    const saved = JSON.parse(storage.getItem(storageKey));
    if (saved?.active && Array.isArray(saved.drafts) && Array.isArray(saved.selected)) return saved;
  } catch {
    // Start with the example when stored data cannot be read.
  }
  return { active: createTrip(initial), drafts: [], selected: [] };
}

export function draftChanged(state) {
  const saved = state.drafts.find(item => item.id === state.active.id);
  if (!saved) return Boolean(state.active.title || state.active.stops.length || state.active.start || state.active.end ||
    state.active.origin !== origins[0] || state.active.travelers !== 2 || state.active.format !== formats[0] ||
    state.active.passport || Object.values(state.active.checks).some(Boolean) || total(state.active));
  const { updated, ...trip } = saved;
  return JSON.stringify(trip) !== JSON.stringify(state.active);
}
