import { LitElement, TemplateResult, html, css, svg, nothing, PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { HomeAssistant } from "../ha/types";
import { isComponentLoaded } from "../ha/common/config/is_component_loaded";
import { HistoryStates, subscribeHistoryStatesTimeWindow } from "../ha/data/history";
import { MCGGraphConfig } from "./type";
import { DEFAULT_MAX, DEFAULT_MIN } from "../const";
import { EntityNames, SegmentsConfig } from "../card/type";
import { valueToPercentageUnclamped } from "../utils/gauge";
import { styleMap } from "lit/directives/style-map.js";
import {
  buildGraphPath,
  calcGraphCoordinates,
  DEFAULT_HOURS_TO_SHOW,
  DEFAULT_POINTS_PER_HOUR,
  GRAPH_WIDTH,
  finiteGraphNumber,
  graphConfigsEqual,
  graphEntityIds,
  graphSubscriptionKey,
  historySeriesFingerprint,
  normalizeGraphLimits,
} from "../utils/graph";

@customElement("modern-circular-gauge-graph")
export class ModernCircularGaugeGraph extends LitElement {
  @property({
    attribute: false,
    hasChanged: (newHass?: HomeAssistant, oldHass?: HomeAssistant) => {
      if (!newHass) {
        return false;
      }
      if (!oldHass) {
        return true;
      }
      return isComponentLoaded(oldHass, "history") !== isComponentLoaded(newHass, "history");
    },
  })
  public hass?: HomeAssistant;

  @property({
    attribute: false,
    hasChanged: (newConfig?: MCGGraphConfig, oldConfig?: MCGGraphConfig) => !graphConfigsEqual(oldConfig, newConfig),
  })
  public config?: MCGGraphConfig;

  @state() private _coordinates: Map<EntityNames, [number, number][]> = new Map();

  private _paths: Map<EntityNames, string> = new Map();

  private _limits: Map<EntityNames, { min?: number; max?: number }> = new Map();

  private _subscribed?: Promise<(() => Promise<void>) | undefined>;

  private _subscriptionKey?: string;

  private _subscriptionGeneration = 0;

  private _historyStates?: HistoryStates;

  private _historyFingerprint = "";

  private _pendingHistory?: HistoryStates;

  private _frame?: number;

  public connectedCallback(): void {
    super.connectedCallback();
    this._syncHistorySubscription();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._cancelScheduledUpdate();
    this._unsubscribeHistory();
  }

  protected updated(changedProperties: PropertyValues): void {
    super.updated(changedProperties);
    if (changedProperties.has("hass") || changedProperties.has("config")) {
      this._syncHistorySubscription();
    }
    if (changedProperties.has("config") && this._historyStates) {
      this._applyHistory(this._historyStates, true);
    }
  }

  protected render(): TemplateResult {
    if (!this._coordinates.size) {
      return html``;
    }
    const graphs: TemplateResult[] = [];

    this._coordinates.forEach((coords, entity) => {
      if (coords.length === 0) {
        return;
      }

      const path = this._paths.get(entity) ?? buildGraphPath(coords);
      const entityConfig = this.config?.entitys?.get(entity);
      const limits = normalizeGraphLimits(
        this._limits.get(entity)?.min ?? DEFAULT_MIN,
        this._limits.get(entity)?.max ?? DEFAULT_MAX
      );
      const segmentsGradient = this._computeGradient(
        entityConfig?.segments ?? [],
        limits.min,
        limits.max
      );

      graphs.push(svg`
        <g class=${entity} mask="url(#gradient)">
          ${segmentsGradient.length ? svg`
            <linearGradient id=${entity.concat("-grad")} x1="0%" y1="1" x2="0%" y2="0">
              ${segmentsGradient}
            </linearGradient>
          ` : nothing}
          <mask id=${entity.concat("-line")}>
            <path
              vector-effect="non-scaling-stroke"
              class='line'
              fill="none"
              stroke="white"
              stroke-width="4"
              stroke-linecap="round"
              stroke-linejoin="round"
              d=${path}
            ></path>
          </mask>
          <rect height="16%" width="38%" style=${styleMap({ "fill": segmentsGradient.length ? `url(#${entity}-grad)`: undefined })} mask="url(#${entity.concat("-line")})"></rect>
        </g>
      `);
    });

    return html`
    <svg viewBox="-31 -18 100 100" preserveAspectRatio="xMidYMid">
      <defs>
        <linearGradient id="grad" x1="0%" y1="0%" x2="38%" y2="0%">
          <stop offset="0%" stop-color="black" />
          <stop offset="10%" stop-color="white" />
          <stop offset="90%" stop-color="white" />
          <stop offset="100%" stop-color="black" />
        </linearGradient>
        <mask id="gradient">
          <rect x="0" y="0" width="100" height="100" fill="url(#grad)"/>
        </mask>
      </defs>
      ${graphs}
    </svg>
    `;
  }

  private _computeGradient(segments: SegmentsConfig[], min: number, max: number): TemplateResult[] {
    if (segments) {
      const sortedSegments = [...segments].sort((a, b) => Number(a.from) - Number(b.from));
      const height = 16;
      const strokeWidth = 4;
      const halfStrokeWidth = strokeWidth / 2;
      const limits = normalizeGraphLimits(min ?? DEFAULT_MIN, max ?? DEFAULT_MAX);

      return sortedSegments.map((segment, index) => {
        const offset = finiteGraphNumber(this._remapValue(valueToPercentageUnclamped(finiteGraphNumber(Number(segment.from), limits.min), limits.min, limits.max), 0.0, 1.0, halfStrokeWidth / height, (height - halfStrokeWidth) / height) * 100);
        const color = typeof segment.color === "object" ? `rgb(${segment.color[0]},${segment.color[1]},${segment.color[2]})` : segment.color;
        let hardStop: TemplateResult | undefined;
        if (sortedSegments[index + 1] && !this.config?.smooth_segments) {
          const nextOffset = finiteGraphNumber(this._remapValue(valueToPercentageUnclamped(finiteGraphNumber(Number(sortedSegments[index + 1].from), limits.min), limits.min, limits.max), 0.0, 1.0, halfStrokeWidth / height, (height - halfStrokeWidth) / height) * 100);
          hardStop = svg`<stop offset="${nextOffset}%" stop-color="${color}" />`;
        }
        return svg`<stop offset="${offset}%" stop-color="${color}" />${hardStop || ""}`;
      });
    }
    return [];
  }

  private _remapValue(value: number, inMin: number, inMax: number, outMin: number, outMax: number): number {
    if (inMax === inMin) {
      return outMin;
    }
    const newRange = ((value - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin;
    return finiteGraphNumber(newRange, outMin);
  }

  private _syncHistorySubscription(): void {
    if (!this.isConnected || !this.hass || !this.config?.entitys) {
      return;
    }
    if (!isComponentLoaded(this.hass, "history")) {
      return;
    }

    const nextKey = graphSubscriptionKey(this.config);
    if (this._subscribed && this._subscriptionKey === nextKey) {
      return;
    }

    this._unsubscribeHistory();
    this._subscriptionKey = nextKey;
    this._historyFingerprint = "";
    this._subscribed = this._subscribeHistory();
  }

  private async _subscribeHistory(): Promise<() => Promise<void>> {
    const entities = graphEntityIds(this.config);
    if (!this.hass || !this.config?.entitys || !entities.length) {
      return () => Promise.resolve();
    }

    const hourToShow = this.config.hours_to_show ?? DEFAULT_HOURS_TO_SHOW;
    const generation = this._subscriptionGeneration;

    return subscribeHistoryStatesTimeWindow(
      this.hass,
      (historyStates) => {
        if (!this.isConnected || generation !== this._subscriptionGeneration || !historyStates) {
          return;
        }
        this._pendingHistory = historyStates;
        if (this._frame !== undefined) {
          return;
        }
        this._frame = requestAnimationFrame(() => {
          this._frame = undefined;
          const pending = this._pendingHistory;
          this._pendingHistory = undefined;
          if (pending) {
            this._applyHistory(pending);
          }
        });
      },
      hourToShow,
      entities,
      false
    );
  }

  private _unsubscribeHistory(): void {
    this._cancelScheduledUpdate();
    this._subscriptionGeneration += 1;
    if (this._subscribed) {
      const pending = this._subscribed;
      this._subscribed = undefined;
      this._subscriptionKey = undefined;
      pending.then((unsub) => unsub?.());
    }
  }

  private _cancelScheduledUpdate(): void {
    if (this._frame !== undefined) {
      cancelAnimationFrame(this._frame);
      this._frame = undefined;
    }
    this._pendingHistory = undefined;
  }

  private _applyHistory(historyStates: HistoryStates, force = false): void {
    const entityIds = graphEntityIds(this.config);
    const fingerprint = historySeriesFingerprint(historyStates, entityIds);
    if (!force && fingerprint === this._historyFingerprint) {
      return;
    }

    this._historyStates = historyStates;
    this._historyFingerprint = fingerprint;

    const hours = this.config?.hours_to_show ?? DEFAULT_HOURS_TO_SHOW;
    const detail = Math.max(0, this.config?.points_per_hour ?? DEFAULT_POINTS_PER_HOUR);
    const nextCoordinates = new Map<EntityNames, [number, number][]>();
    const nextPaths = new Map<EntityNames, string>();
    const nextLimits = new Map<EntityNames, { min?: number; max?: number }>();

    this.config?.entitys?.forEach((entity, entityName) => {
      if (!entity.entity || !historyStates[entity.entity]) {
        return;
      }

      const result = calcGraphCoordinates(
        historyStates[entity.entity],
        hours,
        GRAPH_WIDTH,
        detail,
        {
          min: entity.adaptive_range ? undefined : entity.min,
          max: entity.adaptive_range ? undefined : entity.max,
        }
      );

      const coordinates = result?.coordinates ?? [];
      nextCoordinates.set(entityName, coordinates);
      nextPaths.set(entityName, buildGraphPath(coordinates));
      if (result) {
        nextLimits.set(entityName, { min: result.min, max: result.max });
      }
    });

    if (!force && this._pathsEqual(nextPaths)) {
      this._limits = nextLimits;
      return;
    }

    this._coordinates = nextCoordinates;
    this._paths = nextPaths;
    this._limits = nextLimits;
  }

  private _pathsEqual(nextPaths: Map<EntityNames, string>): boolean {
    if (nextPaths.size !== this._paths.size) {
      return false;
    }
    for (const [entity, path] of nextPaths) {
      if (this._paths.get(entity) !== path) {
        return false;
      }
    }
    return true;
  }

  static get styles() {
    return css`
    svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    g {
      fill: none;
    }

    .primary rect {
      fill: var(--gauge-color);
    }
    .secondary rect {
      fill: var(--gauge-secondary-color, var(--gauge-color));
    }
    .tertiary rect {
      fill: var(--gauge-tertiary-color, var(--gauge-color));
    }
    `;
  }
}
