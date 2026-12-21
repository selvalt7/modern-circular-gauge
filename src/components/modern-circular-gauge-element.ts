import { html, LitElement, css, svg, nothing, TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { DEFAULT_MAX, DEFAULT_MIN, GAUGE_TYPE_ANGLES, MAX_ANGLE } from "../const";
import { GaugeElementConfig, GaugeType, NeedleConfig, NeedleType, SegmentsConfig } from "../card/type";
import { styleMap } from "lit/directives/style-map.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { svgArc, renderPath, currentDashArc, strokeDashArc, renderColorSegments, computeSegments, getAngle, renderPathNeedle } from "../utils/gauge";
import { computeCssColor } from "../ha/common/color/compute-color";
import { classMap } from "lit/directives/class-map.js";
import { NEEDLE_PATHS } from "./const";

@customElement("modern-circular-gauge-element")
export class ModernCircularGaugeElement extends LitElement {
  @property({ type: Number }) public min = DEFAULT_MIN;

  @property({ type: Number }) public max = DEFAULT_MAX;

  @property({ type: Number }) public value = 0;

  @property({ type: Number }) public radius = 47;

  @property({ type: String }) public gaugeType: GaugeType = "standard";

  @property({ type: Boolean }) public rotateGauge = false;

  @property({ type: Array }) public segments?: SegmentsConfig[];

  @property({ type: Boolean }) public smoothSegments = false;

  @property({ type: Object }) public foregroundStyle?: GaugeElementConfig;

  @property({ type: Object }) public backgroundStyle?: GaugeElementConfig;

  @property({ type: Boolean }) public needle = false;

  @property({ type: Object }) public needleConfig?: NeedleConfig;

  @property({ type: String }) public customNeedlePath = "";

  @property({ type: Boolean }) public startFromZero = false;

  @property({ type: Boolean }) public invertedMode = false;

  @property({ type: Boolean }) public outter = false;

  @property({ type: Boolean }) public error = false;

  @property({ type: Boolean }) public disableBackground = false;

  @property({ type: Number }) public gaugeRotationOffset = 0;

  @property({ type: Boolean }) public flipGauge = false;

  @property({ type: Number }) public linePadding = 0;

  @property({ type: Number }) public lineOffset = 0;

  @state() private _updated = false;

  @state() private _path?: string;

  @state() private _rotateAngle?: number;

  @state() private _maxAngle: number = MAX_ANGLE;

  public connectedCallback(): void {
    super.connectedCallback();
    if (!this._updated) {
      this._maxAngle = GAUGE_TYPE_ANGLES[this.gaugeType] ?? MAX_ANGLE;
      this._path = svgArc({
        x: 0,
        y: 0,
        start: 0,
        end: this._maxAngle,
        r: this.radius,
      });
      this._rotateAngle = (360 - this._maxAngle / 2 - 90) + (this.gaugeType == "full" && this.rotateGauge ? 180 : 0);
      this._updated = true;
    }
  }

  protected render() {
    if (!this._path) {
      return nothing;
    }

    if (this.error) {
      return html`
      <svg viewBox="-50 ${this.gaugeType == "half" ? 0 : -50} 100 ${this.gaugeType == "half" ? 50 : 100}" preserveAspectRatio="xMidYMid"
        overflow="visible"
        style=${styleMap({ "transform": `rotate(${this._rotateAngle}deg)` })}>
        <g>
          ${!this.disableBackground ? renderPath("arc clear", this._path) : nothing}
        </g>
      </svg>`;
    }

    if (this.outter)
    {
      return html`
      <svg viewBox="-50 ${this.gaugeType == "half" ? 0 : -50} 100 ${this.gaugeType == "half" ? 50 : 100}" preserveAspectRatio="xMidYMid"
        overflow="visible"
        style=${styleMap({ "--gauge-stroke-width": this.foregroundStyle?.width ? `${this.foregroundStyle?.width}px` : undefined,
        "--gauge-color": this.foregroundStyle?.color && this.foregroundStyle?.color != "adaptive" ? computeCssColor(this.foregroundStyle?.color) : computeSegments(this.value, this.segments, this.smoothSegments, this),
        "transform": `rotate(${this._rotateAngle}deg)` })}
      >
        <g>
          ${!this.foregroundStyle?.color ? this._renderNeedle(this.min, this.max, true) : nothing}
          ${this._renderNeedle(this.min, this.max, false)}
        </g>
      </svg>
      `
    } else {
      const min = this.flipGauge ? -this.max : this.min;
      const max = this.flipGauge ? this.min : this.max;
      const current = this.needle ? undefined : currentDashArc(this.value * (this.flipGauge ? -1.0 : 1.0), min, max, this.radius, (this.startFromZero || this.flipGauge), this._maxAngle, this.linePadding, this.lineOffset, this.invertedMode);
      const needle = this.needle ? strokeDashArc(this.value, this.value, min, max, this.radius, this._maxAngle, undefined, undefined, this.invertedMode) : undefined;
      
      return html`
        <svg viewBox="-50 ${this.gaugeType == "half" ? 0 : -50} 100 ${this.gaugeType == "half" ? 50 : 100}" preserveAspectRatio="xMidYMid"
          overflow="visible"
          style=${styleMap({ "--gauge-stroke-width": this.foregroundStyle?.width ? `${this.foregroundStyle?.width}px` : undefined,
          "--gauge-color": this.foregroundStyle?.color && this.foregroundStyle?.color != "adaptive" ? computeCssColor(this.foregroundStyle?.color) : computeSegments(this.value, this.segments, this.smoothSegments, this),
          "transform": `rotate(${this._rotateAngle}deg)` })}
        >
          <g>
            <defs>
              <mask id="needle-border-mask">
                <rect x="-70" y="-70" width="140" height="140" fill="white"/>
                ${this._renderNeedle(min, max, true)}
              </mask>
              ${!this.disableBackground ? svg`
              <mask id="gradient-path">
                ${renderPath("arc", this._path, undefined, styleMap({ "stroke": "white", "stroke-width": this.backgroundStyle?.width ? `${this.backgroundStyle?.width}px` : undefined }))}
              </mask>
              `: nothing}
              <mask id="gradient-current-path">
                ${current ? renderPath("arc current", this._path, current, styleMap({ "stroke": "white", "visibility": this.value <= min && min >= 0 ? "hidden" : "visible" })) : nothing}
              </mask>
            </defs>
            ${!this.disableBackground ? svg`
            <g class="background" mask=${ifDefined(needle ? "url(#needle-border-mask)" : undefined)} style=${styleMap({ "opacity": this.backgroundStyle?.opacity,
              "--gauge-stroke-width": this.backgroundStyle?.width ? `${this.backgroundStyle?.width}px` : undefined })}>
              ${this.segments && (needle || this.backgroundStyle?.color == "adaptive") ? svg`
              <g class=${classMap({ "segments": true, "segments-opaque": typeof this.backgroundStyle?.opacity != "undefined" })} mask=${ifDefined(this.smoothSegments ? "url(#gradient-path)" : undefined)}>
                ${renderColorSegments(this.segments, min, max, this.radius, this.smoothSegments, this._maxAngle)}
              </g>`
              : svg`
              ${renderPath("arc clear", this._path, undefined, styleMap({ "stroke": this.backgroundStyle?.color && this.backgroundStyle.color != "adaptive" ? computeCssColor(this.backgroundStyle.color) : undefined }))}
              `}
            </g>
            `: nothing}
            ${current ? this.foregroundStyle?.color == "adaptive" && this.segments ? svg`
            <g class="foreground-segments" mask="url(#gradient-current-path)" style=${styleMap({ "opacity": this.foregroundStyle?.opacity })}>
              ${renderColorSegments(this.segments, min, max, this.radius, this.smoothSegments, this._maxAngle)}
            </g>
            ` : renderPath("arc current", this._path, current, styleMap({ "visibility": (this.invertedMode ? (this.value >= max) : (this.value <= min && min >= 0)) || (this.flipGauge && this.value <= this.min) ? "hidden" : "visible", "opacity": this.foregroundStyle?.opacity }))
            : nothing}
            ${this._renderNeedle(min, max)}
          </g>
        </svg>
      `;
    }
  }

  private _renderNeedle(
    min: number,
    max: number,
    border = false
  ): TemplateResult {
    if (!this.needle && !this.outter) {
      return svg``;
    }

    if (this.needleConfig?.type === "default" || !this.needleConfig?.type) {
      if (this.outter) {
        const current = strokeDashArc(this.value, this.value, this.min, this.max, this.radius, this._maxAngle, undefined, undefined, this.invertedMode);
        return renderPath(border ? "dot border" : "dot", this._path!, current, styleMap({ "opacity": this.foregroundStyle?.opacity ?? 1, "stroke-width": this.foregroundStyle?.width, "stroke": border ? undefined : computeCssColor(this.foregroundStyle?.color ?? "") }));
      } else {
        const needleStrokeDash = strokeDashArc(
          this.value,
          this.value,
          min,
          max,
          this.radius,
          this._maxAngle,
          undefined,
          undefined,
          this.invertedMode
        );
        const cls = border ? "needle-border" : "needle";
        const extra = border ? styleMap({ stroke: "black", "--gauge-needle-width": this.needleConfig?.border_width != undefined ? `${this.needleConfig.border_width}px` : undefined }) : undefined;
        return renderPath(cls, this._path!, needleStrokeDash, extra);
      }
    }

    if (this.outter && border) {
      return svg``;
    }

    const needleAngle = getAngle(
      this.value,
      min,
      max,
      this._maxAngle,
      this.invertedMode
    );
    const cls = border
      ? `needle-${this.needleConfig?.type?.toLowerCase() || "default"}-border`
      : `needle-${this.needleConfig?.type?.toLowerCase() || "default"}`;
    const style = border ? styleMap({ stroke: "black", "--gauge-needle-width": this.needleConfig?.border_width != undefined ? `${this.needleConfig.border_width}px` : undefined, transform: `rotate(${this.needleConfig.rotate || 0}deg)` })
      : `transform: rotate(${this.needleConfig.rotate || 0}deg); ${this.needleConfig.type === "custom" ? this.needleConfig.custom_path_style : ""}`;
    
    return renderPathNeedle(
      cls,
      this._getNeedlePath(),
      this.radius,
      needleAngle,
      this.needleConfig?.scale || 1,
      style
    );
  }

  private _getNeedlePath(): string {
    if (this.needleConfig?.type == "custom" && this.needleConfig.custom_path) {
      return String(this.needleConfig.custom_path);
    }
    if (this.needleConfig?.type == "default" || !this.needleConfig?.type) {
      return "";
    }
    return NEEDLE_PATHS[this.needleConfig?.type] || "";
  }

  static get styles() {
    return css`
    :host {
      --gauge-primary-color: var(--light-blue-color);

      --gauge-color: var(--gauge-primary-color);
      --gauge-stroke-width: 6px;
      --gauge-default-stroke-width: 6px;
      --gauge-needle-width: 4px;
    }
    svg {
      width: 100%;
      height: auto; aspect-ratio: 1 / 1;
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
      transition: all 1s ease 0s;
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
      transition: all 1s ease 0s;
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
      stroke-width: calc(var(--gauge-stroke-width) * 0.75);
      vector-effect: non-scaling-stroke;
    }

    .needle-line-border {
      stroke: black;
      fill: black;
      stroke-linejoin: miter;
      stroke-width: calc(var(--gauge-needle-width) + (var(--gauge-stroke-width) * 0.75));
      vector-effect: non-scaling-stroke;
    }

    .needle-border {
      fill: none;
      stroke-linecap: round;
      stroke-width: calc(var(--gauge-stroke-width) + var(--gauge-needle-width));
      transition: all 1s ease 0s, stroke 0.3s ease-out;
    }
    
    .dot {
      fill: none;
      stroke-linecap: round;
      stroke-width: calc(var(--gauge-stroke-width) / 2);
      stroke: var(--primary-text-color);
      transition: all 1s ease 0s;
    }

    .dot.border {
      stroke: var(--gauge-color);
      stroke-width: var(--gauge-stroke-width);
    }
    `;
  }
}