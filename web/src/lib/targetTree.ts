/** A node of the District → Block → GP → Village tree (geoTree response, normalised). */
export interface TreeNode {
  id: string;
  name: string;
  nameOr: string;
  children: TreeNode[];
}

export type CheckState = 'all' | 'some' | 'none';

/** Village ids under a node (a leaf is a village). */
export function leafIds(node: TreeNode): string[] {
  return node.children.length === 0 ? [node.id] : node.children.flatMap(leafIds);
}

/** Checked / indeterminate / unchecked for a node, given the selected village ids. */
export function checkState(node: TreeNode, selected: ReadonlySet<string>): CheckState {
  const leaves = leafIds(node);
  const n = leaves.filter((id) => selected.has(id)).length;
  return n === 0 ? 'none' : n === leaves.length ? 'all' : 'some';
}

/** Ticking a node selects every village under it; unticking a fully or partly ticked node clears them. */
export function toggleNode(node: TreeNode, selected: ReadonlySet<string>): Set<string> {
  const next = new Set(selected);
  const leaves = leafIds(node);
  if (checkState(node, selected) === 'none') leaves.forEach((id) => next.add(id));
  else leaves.forEach((id) => next.delete(id));
  return next;
}

type GeoTree = {
  id: string; name: string; nameOr: string;
  blocks: { id: string; name: string; nameOr: string;
    gps: { id: string; name: string; nameOr: string;
      villages: { id: string; name: string; nameOr: string }[] }[] }[];
}[];

/** geoTree response → generic nodes. */
export function toTree(geo: GeoTree): TreeNode[] {
  return geo.map((d) => ({
    id: d.id, name: d.name, nameOr: d.nameOr,
    children: d.blocks.map((b) => ({
      id: b.id, name: b.name, nameOr: b.nameOr,
      children: b.gps.map((g) => ({
        id: g.id, name: g.name, nameOr: g.nameOr,
        children: g.villages.map((v) => ({ id: v.id, name: v.name, nameOr: v.nameOr, children: [] })),
      })),
    })),
  }));
}
