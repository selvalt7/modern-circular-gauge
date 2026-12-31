import { SegmentsConfig } from "../card/type";
import { MCGGraphConfig, MCGGraphEntity } from "../components/type";
import { DEFAULT_MAX, DEFAULT_MIN } from "../const";
import { EntityHistoryState, HistoryStates } from "../ha/data/history";
import { valueToPercentage } from "./gauge";

export const GRAPH_WIDTH = 38;
export const GRAPH_HEIGHT = 12;
export const GRAPH_STROKE_WIDTH = 4;
export const DEFAULT_HOURS_TO_SHOW = 24;
export const DEFAULT_POINTS_PER_HOUR = 2;

export interface GraphHistoryPoint {
  state: number;
  last_changed: number;
}

export interface GraphCoordinateResult {
  coordinates: [number, number][];
  min: number;
  max: number;
}

const colorsEqual = (
  left: string | [number, number, number] | undefined,
  right: string | [number, number, number] | undefined
): boolean => {
  if (left === right) {
    return true;
  }
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
    return false;
  }
  return left[0] === right[0] && left[1] === right[1] && left[2] === right[2];
};

const segmentsEqual = (left?: SegmentsConfig[], right?: SegmentsConfig[]): boolean => {
  if (left === right) {
    return true;
  }
  if (!left || !right || left.length !== right.length) {
    return false;
  }
  for (let i = 0; i < left.length; i++) {
    const a = left[i];
    const b = right[i];
    if (a.from !== b.from || a.label !== b.label || !colorsEqual(a.color, b.color)) {
      return false;
    }
  }
  return true;
};

const graphEntityEqual = (left?: MCGGraphEntity, right?: MCGGraphEntity): boolean => {
  if (left === right) {
    return true;
  }
  if (!left || !right) {
    return false;
  }
  return (
    left.entity === right.entity &&
    left.min === right.min &&
    left.max === right.max &&
    left.adaptive_range === right.adaptive_range &&
    segmentsEqual(left.segments, right.segments)
  );
};

export const graphConfigsEqual = (
  left?: MCGGraphConfig,
  right?: MCGGraphConfig
): boolean => {
  if (left === right) {
    return true;
  }
  if (!left || !right) {
    return false;
  }
  if (
    left.hours_to_show !== right.hours_to_show ||
    left.smooth_segments !== right.smooth_segments ||
    left.points_per_hour !== right.points_per_hour
  ) {
    return false;
  }

  const leftEntities = left.entitys;
  const rightEntities = right.entitys;
  if (leftEntities === rightEntities) {
    return true;
  }
  if (!leftEntities || !rightEntities || leftEntities.size !== rightEntities.size) {
    return false;
  }

  for (const [name, entity] of leftEntities) {
    if (!graphEntityEqual(entity, rightEntities.get(name))) {
      return false;
    }
  }
  return true;
};

export const graphSubscriptionKey = (config?: MCGGraphConfig): string => {
  const hours = config?.hours_to_show ?? DEFAULT_HOURS_TO_SHOW;
  const entities = Array.from(config?.entitys?.values() ?? [])
    .map((entity) => entity.entity)
    .join(",");
  return `${hours}|${entities}`;
};

export const historySeriesFingerprint = (
  historyStates: HistoryStates | undefined,
  entityIds: string[]
): string => {
  if (!historyStates) {
    return "";
  }
  return entityIds
    .map((entityId) => {
      const series = historyStates[entityId];
      if (!series?.length) {
        return `${entityId}:0`;
      }
      const first = series[0];
      const last = series[series.length - 1];
      return `${entityId}:${series.length}:${first.lu}:${last.lu}:${last.s}`;
    })
    .join("|");
};

export const toGraphHistoryPoints = (history: EntityHistoryState[]): GraphHistoryPoint[] => {
  const points: GraphHistoryPoint[] = [];
  for (const item of history) {
    const state = Number(item.s);
    if (Number.isFinite(state)) {
      points.push({
        state,
        last_changed: item.lu * 1000,
      });
    }
  }
  return points;
};

const historyMinMax = (history: GraphHistoryPoint[]): { min: number; max: number } => {
  let min = Infinity;
  let max = -Infinity;
  for (const item of history) {
    if (item.state < min) {
      min = item.state;
    }
    if (item.state > max) {
      max = item.state;
    }
  }
  return { min, max };
};

export const normalizeGraphLimits = (
  min: number,
  max: number,
  fallbackMin = DEFAULT_MIN,
  fallbackMax = DEFAULT_MAX
): { min: number; max: number } => {
  let nextMin = Number.isFinite(min) ? min : fallbackMin;
  let nextMax = Number.isFinite(max) ? max : fallbackMax;

  if (nextMin > nextMax) {
    const swapped = nextMin;
    nextMin = nextMax;
    nextMax = swapped;
  }

  if (nextMin === nextMax) {
    const padding = Math.max(Math.abs(nextMin) * 0.05, 1);
    nextMin -= padding;
    nextMax += padding;
  }

  return { min: nextMin, max: nextMax };
};

export const finiteGraphNumber = (value: number, fallback = 0): number =>
  Number.isFinite(value) ? value : fallback;

export const calcGraphCoordinates = (
  history: EntityHistoryState[],
  hours: number,
  width: number,
  detail: number,
  limits: { min?: number; max?: number },
  now = Date.now()
): GraphCoordinateResult | undefined => {
  const points = toGraphHistoryPoints(history);
  const observed = historyMinMax(points);
  const { min, max } = normalizeGraphLimits(
    limits.min !== undefined ? limits.min : observed.min,
    limits.max !== undefined ? limits.max : observed.max
  );

  const graphStart = now - hours * 3600 * 1000;
  let initialValue: GraphHistoryPoint | undefined;
  for (let i = points.length - 1; i >= 0; i--) {
    if (points[i].last_changed < graphStart) {
      initialValue = points[i];
      break;
    }
  }

  const totalPoints = Math.max(2, Math.ceil(hours * detail));
  const msPerBucket = (3600 * 1000) / detail;
  const buckets: GraphHistoryPoint[][] = Array.from({ length: totalPoints }, () => []);
  const windowMs = hours * 3600 * 1000;

  for (const item of points) {
    const ageMs = now - item.last_changed;
    const bucketIdx = Math.floor((windowMs - ageMs) / msPerBucket);
    if (bucketIdx >= 0 && bucketIdx < totalPoints) {
      buckets[bucketIdx].push(item);
    }
  }

  if (initialValue) {
    buckets[0].unshift(initialValue);
  }

  if (!buckets.length) {
    return undefined;
  }

  return {
    coordinates: calcGraphPoints(buckets, hours, width, detail, min, max),
    min,
    max,
  };
};

const averageBucket = (items: GraphHistoryPoint[]): number => {
  if (!items.length) {
    return 0;
  }
  let sum = 0;
  for (const item of items) {
    sum += item.state;
  }
  return sum / items.length;
};

export const calcGraphPoints = (
  history: GraphHistoryPoint[][],
  hours: number,
  width: number,
  detail: number,
  min: number,
  max: number
): [number, number][] => {
  const coords: [number, number][] = [];
  const totalPoints = Math.ceil(hours * detail);
  let xRatio = width / Math.max(1, totalPoints - 1);
  xRatio = isFinite(xRatio) ? xRatio : width;

  const safeLimits = normalizeGraphLimits(min, max);
  const getY = (value: number): number =>
    Math.abs(valueToPercentage(finiteGraphNumber(value, safeLimits.min), safeLimits.min, safeLimits.max) - 1) * GRAPH_HEIGHT + GRAPH_STROKE_WIDTH / 2;

  let lastValue = min;
  for (const bucket of history) {
    if (bucket.length) {
      lastValue = bucket[0].state;
      break;
    }
  }

  for (let i = 0; i < history.length; i += 1) {
    let value: number;
    if (history[i].length) {
      value = averageBucket(history[i]);
      lastValue = value;
    } else {
      value = lastValue;
    }
    coords.push([finiteGraphNumber(xRatio * i), finiteGraphNumber(getY(value), GRAPH_STROKE_WIDTH / 2)]);
  }

  coords.push([finiteGraphNumber(width, GRAPH_WIDTH), finiteGraphNumber(getY(lastValue), GRAPH_STROKE_WIDTH / 2)]);
  return coords;
};

export const buildGraphPath = (coords: [number, number][]): string => {
  if (!coords.length) {
    return "";
  }

  const first = coords[0];
  let path = `M ${first[0]},${first[1]}`;
  let last = first;
  let next = first;

  for (const coord of coords) {
    next = coord;
    const midX = (last[0] + next[0]) / 2;
    const midY = (last[1] + next[1]) / 2;
    path += ` ${midX},${midY} Q${next[0]},${next[1]}`;
    last = next;
  }

  path += ` ${next[0]},${next[1]}`;
  return path;
};

export const graphEntityIds = (config?: MCGGraphConfig): string[] =>
  Array.from(config?.entitys?.values() ?? [])
    .map((entity) => entity.entity)
    .filter(Boolean);
