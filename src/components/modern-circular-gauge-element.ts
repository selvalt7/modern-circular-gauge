import { html, LitElement, css, svg, nothing, TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { DEFAULT_MAX, DEFAULT_MIN, GAUGE_TYPE_ANGLES, MAX_ANGLE, RADIUS_MAP } from "../const";
import { GaugeElementConfig, GaugeSlot, GaugeType, NeedleConfig, NeedleType, SegmentsConfig, EntityNames } from "../card/type";
import { styleMap } from "lit/directives/style-map.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { svgArc, renderPath, currentDashArc, strokeDashArc, renderColorSegments, computeSegments, getAngle, renderPathNeedle, computeGaugeTicks } from "../utils/gauge";
import { computeCssColor } from "../ha/common/color/compute-color";
import { classMap } from "lit/directives/class-map.js";
import { NEEDLE_PATHS } from "./const";

@customElement("modern-circular-gauge-element")
export class ModernCircularGaugeElement extends LitElement {
  @property({ type: Object }) public slotConfig: Map<EntityNames, GaugeSlot> = new Map<EntityNames, GaugeSlot>();

  @property({ type: String }) public gaugeType: GaugeType = "standard";

  @property({ type: Boolean }) public rotateGauge = false;
  
  @property({ type: Boolean }) public combineGauges = false;

  @property({ type: Boolean }) public error = false;

  @state() private _updated = false;

  @state() private _paths?: Map<EntityNames, string> = new Map<EntityNames, string>();

  @state() private _rotateAngle?: number;

  @state() private _maxAngle: number = MAX_ANGLE;

  public connectedCallback(): void {
    super.connectedCallback();
    if (!this._updated) {
      this._maxAngle = GAUGE_TYPE_ANGLES[this.gaugeType] ?? MAX_ANGLE;
      if (this.error) {
        this._paths?.set("primary", svgArc({ x: 0, y: 0, start: 0, end: this._maxAngle, r: this.slotConfig.get('primary')?.config?.gauge_radius ?? RADIUS_MAP['primary'] }));
      } else {
        this.slotConfig.forEach((slot) => {
          if (slot) {
            const targetRadius = slot.name === "primary" ? this.slotConfig.get('primary')?.config?.gauge_radius ?? RADIUS_MAP['primary'] : slot.config.show_gauge == "outer" ?
              this.slotConfig.get('primary')?.config.gauge_radius ?? RADIUS_MAP['primary'] :
              this._getGaugeRadius(slot);
            const path = svgArc({
              x: 0,
              y: 0,
              start: 0,
              end: this._maxAngle,
              r: targetRadius,
            });

            this._paths?.set(slot.name, path);
          }
        });
      }
      this._rotateAngle = (360 - this._maxAngle / 2 - 90) + (this.gaugeType == "full" && this.rotateGauge ? 180 : 0);
      this._updated = true;
    }
  }

  protected render() {
    // if (!this._path) {
    //   return nothing;
    // }

    if (this.error) {
      return html`
      <svg viewBox="-50 ${this.gaugeType == "half" ? 0 : -50} 100 ${this.gaugeType == "half" ? 50 : 100}" preserveAspectRatio="xMidYMid"
        overflow="visible"
        style=${styleMap({ "transform": `rotate(${this._rotateAngle}deg)` })}>
        <g>
          ${renderPath("arc clear", this._paths?.get('primary') ?? '')}
        </g>
      </svg>`;
    }

    return html`
    <svg viewBox="-50 ${this.gaugeType == "half" ? 0 : -50} 100 ${this.gaugeType == "half" ? 50 : 100}" preserveAspectRatio="xMidYMid"
      overflow="visible"
      style=${styleMap({ "transform": `rotate(${this._rotateAngle}deg)` })}
      class=${classMap({ "dual-gauge": this._isDualGauge()})}
    >
      ${Array.from(this.slotConfig).map(([_, slot]) => slot ? this._renderGauge(slot) : nothing)}
    </svg>
    `;
  }

  private _renderGauge(slot: GaugeSlot): TemplateResult {
    if (!this._paths?.has(slot.name)) {
      return svg``;
    }

    if (this.combineGauges && slot.name === 'tertiary') {
      return svg``;
    }

    const path = this._paths?.get(slot.name)!;

    const value = slot.value;

    if (slot.config.show_gauge == "outer") {
      if (slot.error || !value) {
        return svg``;
      }
      return svg`
      <g class=${slot.className} style=${styleMap({ "--gauge-stroke-width": slot.config.gauge_foreground_style?.width || undefined,
      "--gauge-color": slot.config.gauge_foreground_style?.color && slot.config.gauge_foreground_style?.color != "adaptive" ? computeCssColor(slot.config.gauge_foreground_style?.color) : computeSegments(value, slot.config.segments, slot.config.smooth_segments, this)})}>
        <!-- ${!slot.config.gauge_foreground_style?.color && (slot.config.needle_config?.type ?? "default") === "default" ? this._renderNeedle(slot, path, true) : nothing} -->
        ${this._renderNeedle(slot, path, false)}
      </g>
      `
    } else if (slot.name === "primary" || slot.config.show_gauge == "inner" || this.combineGauges) {
      if (slot.error || !value) {
        return svg`
        <g>
          ${!slot.disableBackground ? renderPath("arc clear", path) : nothing}
        </g>`;
      }
      const flipGauge = this.combineGauges && slot.name === "secondary"; // TODO: Add support for combine mode
      const slotMin = slot.min ?? DEFAULT_MIN;
      const slotMax = slot.max ?? DEFAULT_MAX;
      const min = flipGauge ? -slotMax : slotMin;
      const max = flipGauge ? slotMin : slotMax;
      const linePadding = this.combineGauges ? 7.5 : 0;
      const lineOffset = this.combineGauges ? 3.25 : 0;
      const disableBackground = slot.disableBackground || (this.combineGauges && slot.name === "secondary");
      
      const radius = this._getGaugeRadius(slot);
      const current = slot.config.needle ? undefined : currentDashArc(value * (flipGauge ? -1.0 : 1.0), min, max, radius, (slot.config.start_from_zero || flipGauge), this._maxAngle, linePadding, lineOffset, slot.config.inverted_mode);
      const needle = slot.config.needle ? strokeDashArc(value, value, min, max, radius, this._maxAngle, undefined, undefined, slot.config.inverted_mode) : undefined;
      
      return svg`
      <g class=${slot.className} style=${styleMap({ "--gauge-stroke-width": slot.config.gauge_foreground_style?.width || undefined,
      "--gauge-color": slot.config.gauge_foreground_style?.color && slot.config.gauge_foreground_style?.color != "adaptive" ? computeCssColor(slot.config.gauge_foreground_style?.color) : computeSegments(value, slot.config.segments, slot.config.smooth_segments, this)})}>
        <defs>
          <mask id=${`${slot.name}-needle-border-mask`}>
            <rect x="-70" y="-70" width="140" height="140" fill="white"/>
            ${slot.config.needle ? this._renderNeedle(slot, path, true) : nothing}
            ${this._renderOuterNeedleBorder(slot)}
          </mask>
          ${!disableBackground ? svg`
          <mask id=${`${slot.name}-gradient-path`}>
            ${renderPath("arc", path, undefined, styleMap({ "stroke": "white", "stroke-width": slot.config.gauge_background_style?.width || undefined }))}
          </mask>
          `: nothing}
          <mask id=${`${slot.name}-gradient-current-path`}>
            ${current ? renderPath("arc current", path, current, styleMap({ "stroke": "white", "visibility": value <= min && min >= 0 ? "hidden" : "visible" })) : nothing}
          </mask>
        </defs>
        ${!disableBackground ? svg`
        <g class="background" mask=${`url(#${slot.name}-needle-border-mask)`} style=${styleMap({ "opacity": slot.config.gauge_background_style?.opacity,
          "--gauge-stroke-width": slot.config.gauge_background_style?.width || undefined })}>
          ${slot.segments && (needle || slot.config.gauge_background_style?.color == "adaptive") ? svg`
          <g class=${classMap({ "segments": true, "segments-opaque": typeof slot.config.gauge_background_style?.opacity != "undefined" })} mask=${ifDefined(slot.config.smooth_segments ? `url(#${slot.name}-gradient-path)` : undefined)}>
            ${renderColorSegments(slot.segments, min, max, radius, slot.config.smooth_segments, this._maxAngle)}
          </g>`
          : svg`
          ${renderPath("arc clear", path, undefined, styleMap({ "stroke": slot.config.gauge_background_style?.color && slot.config.gauge_background_style.color != "adaptive" ? computeCssColor(slot.config.gauge_background_style.color) : undefined }))}
          `}
        </g>
        `: nothing}
        ${current ? slot.config.gauge_foreground_style?.color == "adaptive" && slot.segments ? svg`
        <g class="foreground-segments" mask=${ifDefined(`url(#${slot.name}-gradient-current-path)`)} style=${styleMap({ "opacity": slot.config.gauge_foreground_style?.opacity })}>
          ${renderColorSegments(slot.segments, min, max, radius, slot.config.smooth_segments, this._maxAngle)}
        </g>
        ` : svg`<g mask=${`url(#${slot.name}-needle-border-mask)`}>
        ${renderPath("arc current", path, current, styleMap({ "visibility": (slot.config.inverted_mode ? (value >= max) : (value <= min && min >= 0)) || (flipGauge && value <= slotMin) ? "hidden" : "visible", "opacity": slot.config.gauge_foreground_style?.opacity }))}
        </g>`
        : nothing}
        ${slot.config.needle ? this._renderNeedle(slot, path) : nothing}
        ${this._renderGaugeTicks(slot)}
      </g>
      `;
    }
    return svg``;
  }

  private _renderGaugeTicks(slot: GaugeSlot): TemplateResult {
    if (slot.name !== "primary" || !slot.config.ticks?.show) return svg``; // For debugging purposes, only render ticks for primary gauge for now

    const slotMin = slot.min ?? DEFAULT_MIN;
    const slotMax = slot.max ?? DEFAULT_MAX;
    const angle = this._maxAngle > 350 ? 360 : this._maxAngle;

    const ticks = computeGaugeTicks(slotMin, slotMax, slot.config.ticks?.major ?? 10, this._getGaugeRadius(slot), angle, slot.config.gauge_foreground_style?.width ?? 6, slot.config.inverted_mode);
    return svg`
    <g class="ticks">
    ${ticks.map((tick) => {
      return svg`
        <line class=${tick.type} x1=${tick.x1} y1=${tick.y1} x2=${tick.x2} y2=${tick.y2} />
      `;
    })}
    </g>
    `;
  }

  private _renderOuterNeedleBorder(slot: GaugeSlot): TemplateResult {
    if (slot.name !== "primary") {
      return svg``;
    }

    return svg`
      ${Array.from(this.slotConfig).map(([_, needleSlot]) => {
        if (!needleSlot) {
          return nothing;
        }
        if (needleSlot.name === "primary" || needleSlot.config.show_gauge != "outer") {
          return nothing;
        }
        const path = this._paths?.get(needleSlot.name);
        if (!path) {
          return nothing;
        }
        
        return this._renderNeedle(needleSlot, path, true);
      })}
    `;
  }

  private _renderNeedle(
    slot: GaugeSlot,
    path: string,
    border = false
  ): TemplateResult {
    if (!slot.value) return svg``;
    const radius = slot.config.show_gauge == "outer" ? this.slotConfig.get('primary')?.config.gauge_radius ?? RADIUS_MAP['primary'] : this._getGaugeRadius(slot);
    if (slot.config.needle_config?.type === "default" || !slot.config.needle_config?.type) {
      // if (slot.config.show_gauge == "outer") {
      //   const current = strokeDashArc(slot.value ?? 0, slot.value ?? 0, slot.min ?? DEFAULT_MIN, slot.max ?? DEFAULT_MAX, radius, this._maxAngle, undefined, undefined, slot.config.inverted_mode);
      //   return renderPath(border ? "dot border" : "dot", path, current, styleMap({ "opacity": slot.config.gauge_foreground_style?.opacity ?? 1, "stroke-width": slot.config.gauge_foreground_style?.width, "stroke": border ? undefined : computeCssColor(slot.config.gauge_foreground_style?.color ?? "") }));
      // } else {
        const needleStrokeDash = strokeDashArc(
          slot.value,
          slot.value,
          slot.min ?? DEFAULT_MIN,
          slot.max ?? DEFAULT_MAX,
          radius,
          this._maxAngle,
          undefined,
          undefined,
          slot.config.inverted_mode
        );
        const cls = border ? "needle-border" : "needle";
        const extra = border ? styleMap({ stroke: "black", "--gauge-needle-width": slot.config.needle_config?.border_width }) : undefined;
        return renderPath(cls, path, needleStrokeDash, extra);
      // }
    }

    // if (slot.config.show_gauge == "outer" && border) {
    //   return svg``;
    // }

    const needleAngle = getAngle(
      slot.value,
      slot.min ?? DEFAULT_MIN,
      slot.max ?? DEFAULT_MAX,
      this._maxAngle,
      slot.config.inverted_mode
    );
    const cls = border
      ? `needle-${slot.config.needle_config?.type?.toLowerCase() || "default"}-border`
      : `needle-${slot.config.needle_config?.type?.toLowerCase() || "default"}`;
    const style = border ? styleMap({ stroke: "black", "--gauge-needle-width": slot.config.needle_config?.border_width, transform: `rotate(${slot.config.needle_config?.rotate || 0}deg)` })
      : `transform: rotate(${slot.config.needle_config?.rotate || 0}deg); ${slot.config.needle_config?.type === "custom" ? slot.config.needle_config?.custom_path_style : ""}`;

    return renderPathNeedle(
      cls,
      this._getNeedlePath(slot),
      radius,
      needleAngle,
      slot.config.needle_config?.scale || 1,
      style
    );
  }

  private _getNeedlePath(slot: GaugeSlot): string {
    if (slot.config.needle_config?.type == "custom" && slot.config.needle_config.custom_path) {
      return String(slot.config.needle_config.custom_path);
    }
    if (slot.config.needle_config?.type == "default" || !slot.config.needle_config?.type) {
      return "";
    }
    return NEEDLE_PATHS[slot.config.needle_config?.type] || "";
  }

  private _isDualGauge(): boolean {
    return (this.slotConfig.has("secondary") && this.slotConfig.get("secondary")?.config.show_gauge == "inner") || (this.slotConfig.has("tertiary") && this.slotConfig.get("tertiary")?.config.show_gauge == "inner");
  }

  private _getGaugeRadius(slot: GaugeSlot): number {
    const primarySlot = this.slotConfig.get("primary");
    const secondarySlot = this.slotConfig.get("secondary");
    const secondaryInner = secondarySlot && secondarySlot.config.show_gauge == "inner";

    if (slot.name === "tertiary") {
      return slot.config.gauge_radius ?? (secondaryInner ? RADIUS_MAP["tertiary"] : RADIUS_MAP["secondary"]);
    }
    return this.combineGauges ? primarySlot?.config.gauge_radius ?? RADIUS_MAP["primary"] : slot.config.gauge_radius ?? RADIUS_MAP[slot.name];
  }

  static get styles() {
    return css`
    :host {
      --gauge-primary-color: var(--light-blue-color);

      --gauge-color: var(--gauge-primary-color);
      --gauge-stroke-width: 6;
      --gauge-default-stroke-width: 6;
      --gauge-needle-width: 4;
    }
    svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    g {
      fill: none;
    }
    .arc {
      fill: none;
      stroke-linecap: round;
      stroke-width: var(--gauge-stroke-width);
    }

    .arc.clear {
      stroke: var(--primary-background-color);
    }

    .arc.current {
      stroke: var(--gauge-color);
      transition: stroke-dasharray 1s ease 0s, stroke-dashoffset 1s ease 0s, stroke 1s ease;
    }

    .secondary {
      --gauge-color: var(--gauge-secondary-color);
    }

    .tertiary {
      --gauge-color: var(--gauge-tertiary-color);
    }

    .dual-gauge {
      --gauge-stroke-width: 4;
      --gauge-default-stroke-width: 4;
    }

    .segment {
      fill: none;
      stroke-width: var(--gauge-stroke-width);
    }

    .segments {
      opacity: var(--gauge-segments-opacity, 0.45);
    }

    .segments-opaque {
      opacity: var(--gauge-segments-opacity, 1);
    }

    .needle {
      fill: none;
      stroke-linecap: round;
      stroke-width: var(--gauge-stroke-width);
      stroke: var(--gauge-color);
      transition: stroke-dasharray 1s ease 0s, stroke-dashoffset 1s ease 0s, stroke 1s ease;
    }

    .needle-path-group {
      --needle-scale: calc(var(--gauge-stroke-width) / var(--gauge-default-stroke-width));
    }

    .needle-custom {
      stroke: var(--gauge-color);
      fill: var(--gauge-color);
      stroke-linejoin: miter;
    }

    .needle-custom-border {
      stroke: black;
      fill: black;
      stroke-linejoin: miter;
      stroke-width: var(--gauge-needle-width);
    }

    .needle-arrow {
      stroke: var(--gauge-color);
      fill: var(--gauge-color);
      stroke-linejoin: miter;
    }

    .needle-arrow-border {
      stroke: black;
      fill: black;
      stroke-linejoin: miter;
      stroke-width: var(--gauge-needle-width);
    }

    .needle-line {
      stroke: var(--gauge-color);
      fill: none;
      stroke-linecap: round;
      stroke-width: calc(var(--gauge-stroke-width) * 0.75px);
      vector-effect: non-scaling-stroke;
    }

    .needle-line-border {
      stroke: black;
      fill: black;
      stroke-linejoin: miter;
      stroke-width: calc(var(--gauge-needle-width) * 1px + var(--gauge-stroke-width) * 0.75px);
      vector-effect: non-scaling-stroke;
    }

    .needle-border {
      fill: none;
      stroke-linecap: round;
      stroke-width: calc((var(--gauge-stroke-width) + var(--gauge-needle-width)) * 1px);
      transition: stroke-dasharray 1s ease 0s, stroke-dashoffset 1s ease 0s, stroke 1s ease;
    }

    .ticks line {
      stroke: var(--primary-text-color);
      stroke-linecap: round;
    }

    .ticks line.major {
      stroke-width: calc(var(--gauge-stroke-width) * 0.25px);
    }

    .ticks line.minor {
      stroke-width: calc(var(--gauge-stroke-width) * 0.1px);
    }
    
    .dot {
      fill: none;
      stroke-linecap: round;
      stroke-width: calc(var(--gauge-stroke-width) * 0.5px);
      stroke: var(--primary-text-color);
      transition: stroke-dasharray 1s ease 0s, stroke-dashoffset 1s ease 0s, stroke 1s ease;
    }

    .dot.border {
      stroke: var(--gauge-color);
      stroke-width: var(--gauge-stroke-width);
    }
    `;
  }
}