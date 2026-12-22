import type { CBox } from './connectorGeometry';
import { branchPointAt, type BranchTarget } from './branchConnectorGeometry';

/** A branch ratio addresses the incoming edge of the node with this id. */
export interface ConnectorEndpoint { id: string; branch?: number }

export function sameConnectorEndpoint(a: ConnectorEndpoint, b: ConnectorEndpoint): boolean {
  return a.id === b.id && a.branch === b.branch;
}

export function connectorEndpointBox(
  endpoint: ConnectorEndpoint, boxes: Map<string, CBox>, branches: Map<string, BranchTarget>,
): CBox | undefined {
  if (endpoint.branch == null) return boxes.get(endpoint.id);
  if (!Number.isFinite(endpoint.branch) || endpoint.branch < 0 || endpoint.branch > 1) return undefined;
  const target = branches.get(endpoint.id);
  const point = target && branchPointAt(target.points, endpoint.branch);
  // A missing/collapsed/table branch must never silently fall back to its node.
  return point ? { ...point, w: 0, h: 0 } : undefined;
}
