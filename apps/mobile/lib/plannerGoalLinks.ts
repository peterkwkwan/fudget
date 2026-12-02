/**
 * Pure helpers for reconciling planner_goal_vehicles link sets.
 * Keeps goal edits from re-inserting soft-deleted or unlinked partner vehicles
 * (which fail planner_goal_vehicles INSERT RLS) and avoids wiping unchanged links.
 */

export function normalizeVehicleIds(vehicleIds: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of vehicleIds) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function retainActiveVehicleIds(
  vehicleIds: readonly string[],
  activeIds: ReadonlySet<string>
): string[] {
  return normalizeVehicleIds(vehicleIds).filter((id) => activeIds.has(id));
}

export function diffGoalVehicleLinks(
  existingIds: readonly string[],
  desiredIds: readonly string[]
): { toAdd: string[]; toRemove: string[] } {
  const existing = normalizeVehicleIds(existingIds);
  const desired = normalizeVehicleIds(desiredIds);
  const existingSet = new Set(existing);
  const desiredSet = new Set(desired);
  return {
    toRemove: existing.filter((id) => !desiredSet.has(id)),
    toAdd: desired.filter((id) => !existingSet.has(id)),
  };
}
