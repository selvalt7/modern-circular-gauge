import { html, LitElement, css, PropertyValues, svg, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { HomeAssistant } from "../ha/types";
import { HassEntity } from "home-assistant-js-websocket";
import { classMap } from "lit/directives/class-map.js";
import { styleMap } from "lit/directives/style-map.js";
import { GaugeType } from "../card/type";
import { computeState } from "../utils/compute-state";
import { processEntityState } from "../utils/entity-state-processor";

@customElement("modern-circular-gauge-state")
export class ModernCircularGaugeState extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @property({ type: Object }) public stateObj?: HassEntity;

  @property({ type: String }) public entityAttribute?: string;

  @property() public unit?: string;

  @property({ type: Boolean }) public unitSuperscript?: boolean;

  @property({ type: Boolean }) public showUnit = true;

  @property() public label?: string;

  @property({ type: Number }) public decimals?: number;

  @property({ type: Number }) public labelFontSize?: number;

  @property({ type: String }) public gaugeType: GaugeType = "standard";

  @property({ type: Boolean }) public small = false;

  @property({ type: Number}) public verticalOffset?: number;

  @property({ type: Number }) public horizontalOffset?: number;

  @property() public stateOverride?: string;

  @property({ type: Number }) public stateMargin: number = 82;

  @property({ type: Boolean }) public showSeconds = true;

  @property() public timeFormat?: "compact" | "minutes" | "digital";

  @property() public stateFormat?: "default" | "direction" | "percentage";

  @property({ type: Number }) public min?: number;

  @property({ type: Number }) public max?: number;

  @state() private _updated = false;

  private _scaleCacheKey?: string;

  private _appliedTransform: string | null = null;

  private _fontsListener?: () => void;

  connectedCallback(): void {
    super.connectedCallback();
    this._fontsListener = () => {
      this._scaleCacheKey = undefined;
      if (this._updated) {
        this._scaleText();
      }
    };
    document.fonts?.addEventListener("loadingdone", this._fontsListener);
    document.fonts?.ready.then(() => {
      if (this.isConnected) {
        this._fontsListener?.();
      }
    });
  }

  disconnectedCallback(): void {
    if (this._fontsListener) {
      document.fonts?.removeEventListener("loadingdone", this._fontsListener);
      this._fontsListener = undefined;
    }
    super.disconnectedCallback();
  }

  protected firstUpdated(_changedProperties: PropertyValues): void {
    this._updated = true;
    this._scaleText();
  }

  protected updated(_changedProperties: PropertyValues): void {
    super.updated(_changedProperties);
    if (!this._updated) {
      return;
    }
    this._scaleText();
  }

  private _scaleCacheKeyFor(svgText: SVGTextElement): string {
    const valueStyle = getComputedStyle(svgText);
    const unit = svgText.querySelector(".unit");
    const unitStyle = unit ? getComputedStyle(unit) : undefined;
    return [
      svgText.textContent ?? "",
      unit?.getAttribute("dx") ?? "",
      unit?.getAttribute("dy") ?? "",
      this.stateMargin,
      this.horizontalOffset ?? 0,
      this.verticalOffset ?? 0,
      this.small ? "1" : "0",
      this.showUnit ? "1" : "0",
      this.unitSuperscript === undefined ? "" : this.unitSuperscript ? "1" : "0",
      valueStyle.fontSize,
      valueStyle.fontFamily,
      valueStyle.fontWeight,
      valueStyle.letterSpacing,
      unitStyle?.fontSize ?? "",
    ].join("\0");
  }

  private _scaleText() {
    const svgRoot = this.shadowRoot?.querySelector(".state");
    const svgText = svgRoot?.querySelector("text.value");
    if (!(svgText instanceof SVGTextElement)) {
      this._scaleCacheKey = undefined;
      this._appliedTransform = null;
      return;
    }

    const cacheKey = this._scaleCacheKeyFor(svgText);
    if (cacheKey === this._scaleCacheKey && svgText.getAttribute("transform") === this._appliedTransform) {
      return;
    }

    // Measure the unscaled text. A leftover transform can change getBBox()
    // results across browsers and cause the fit scale to drift on later updates.
    if (svgText.hasAttribute("transform")) {
      svgText.removeAttribute("transform");
    }

    const bbox = svgText.getBBox();
    const maxWidth = Math.abs(this.stateMargin * ((this.horizontalOffset ?? 0) == 0 ? 1.0 : 0.5)) - Math.abs((this.verticalOffset ?? 0) * 0.5);

    let transform: string | null = null;
    if (bbox.width > maxWidth) {
      const scale = maxWidth / bbox.width;
      transform = this.verticalOffset
        ? `translate(0 ${this.verticalOffset}) scale(${scale}) translate(0 ${-this.verticalOffset})`
        : `scale(${scale})`;
      svgText.setAttribute("transform", transform);
    }

    this._scaleCacheKey = cacheKey;
    this._appliedTransform = transform;
  }

  protected render() {
    if (!this.hass || (!this.stateObj && (this.stateOverride === undefined || this.stateOverride === ""))) {
      return html``;
    }

    const processedState = processEntityState(this.hass, this.stateObj, {
      entityAttribute: this.entityAttribute,
      stateOverride: this.stateOverride === "" ? undefined : this.stateOverride,
      decimals: this.decimals,
      showSeconds: this.showSeconds,
      timeFormat: this.timeFormat,
      stateFormat: this.stateFormat,
      min: this.min,
      max: this.max
    });

    const state = processedState.displayState;
    const unit = this.unit ?? processedState.unit ?? this.stateObj?.attributes?.unit_of_measurement ?? "";

    const verticalOffset = this.verticalOffset ?? 0;

    return html`
    <svg class="state ${classMap({ "small": this.small })}" overflow="visible" viewBox="${-50 + (this.horizontalOffset ?? 0)} -50 100 ${this.gaugeType == "half" ? 50 : 100}">
      <text x="0" y=${verticalOffset} class="value">
        ${state}
        ${this.showUnit ? !(this.unitSuperscript ?? !this.small) ? unit : svg`
        <tspan class="unit" dx=${this.small ? "-2" : "-4"} dy=${this.small ? "-0.3em" : "-0.8em"}>${unit}</tspan>
        ` : nothing}
      </text>
      <text class="state-label" style=${styleMap({ "font-size": this.labelFontSize ? `${this.labelFontSize}px` : undefined })} y=${verticalOffset + (this.small ? (9 * Math.sign(verticalOffset)) : 13)}>
        ${this.label}
      </text>
    </svg>
    `;
  }

  static get styles() {
    return css`
    :host {
      --state-text-color: var(--primary-text-color);
      --state-font-size: 24px;
      --state-pointer-events: auto;

      pointer-events: none;
    }

    :host(.preview) {
      --state-pointer-events: none;
    }

    svg {
      width: 100%;
      height: 100%;
      display: block;
      pointer-events: none;
    }

    .state {
      text-anchor: middle;
    }

    .value {
      font-size: var(--state-font-size-override, var(--state-font-size));
      fill: var(--state-text-color-override, var(--state-text-color));
      dominant-baseline: middle;
      pointer-events: var(--state-pointer-events);
    }

    .unit {
      font-size: var(--unit-font-size, .33em);
      opacity: 0.6;
    }

    .small {
      --state-text-color: var(--state-text-color-override, var(--secondary-text-color));
    }

    .small .unit {
      opacity: 1;
      font-size: var(--unit-font-size, .7em);
    }

    .small .value {
      --state-font-size: 10px;
      fill: var(--state-text-color);
    }

    .state-label {
      font-size: 0.49em;
      fill: var(--state-label-color-override, var(--secondary-text-color));
      dominant-baseline: middle;
    }
    `;
  }
}
