/**
 * 左侧属性栏的电学元件参数编辑面板：
 * 预设快捷切换、数值自定义输入（电池电动势/内阻、灯泡额定电压/功率、定值电阻阻值、电表量程）、
 * 滑动变阻器接入阻值滑块与电阻箱四位旋钮。所有改动通过命令栈入栈，可撤销/重做并自动保存。
 */

import type { Item } from '../../core/scene';
import type { ItemDef } from '../../data/items';
import { formatAdjustableResistance } from '../../electricity/format';
import { RESISTANCE_BOX_DIALS, resistanceBoxDigits } from '../../electricity/chassis';
import { applyCircuitParams, sameCircuitParams, withResistance } from '../../electricity/params';
import { describeCircuitMeta } from '../../electricity/spec';
import type { CircuitParams } from '../../electricity/types';
import { SetCircuitParamsCommand } from '../../interaction/commands';
import type { LabExtensionContext } from '../types';
import {
  applyPresetToParams,
  formatParamValue,
  getCircuitParamModel,
  isPresetActive,
  readCircuitParamField,
  withParamFieldValue,
  type CircuitParamFieldKey,
  type CircuitParamModel,
} from './presets';

export interface CircuitParamPanelHandle {
  destroy(): void;
}

type PanelMode = 'none' | 'fields' | 'rheostat' | 'dials';

function cloneParams(params: CircuitParams | undefined): CircuitParams | undefined {
  return params ? { ...params } : undefined;
}

function paramsOf(item: Item): CircuitParams | undefined {
  return item.state.kind === 'circuit' ? cloneParams(item.state.circuit.params) : undefined;
}

function modeFor(def: ItemDef): PanelMode {
  if (getCircuitParamModel(def)) return 'fields';
  const kind = def.circuit?.kind;
  if (kind === 'rheostat') return 'rheostat';
  if (kind === 'resistance-box') return 'dials';
  return 'none';
}

export function createCircuitParamPanel(ctx: LabExtensionContext): CircuitParamPanelHandle {
  const section = document.createElement('section');
  section.className = 'sim-panel param-panel';
  section.setAttribute('aria-label', '元件参数');
  section.hidden = true;
  section.innerHTML = `
    <div class="sim-panel__head">
      <span class="sim-panel__title">参数</span>
      <span class="sim-meta" data-param="meta"></span>
    </div>
    <div class="param-presets" data-param="presets" role="group" aria-label="预设参数" hidden></div>
    <div class="sim-controls" data-param="fields" hidden></div>
    <div class="param-dials" data-param="dials" aria-label="电阻箱旋钮" hidden></div>
    <button type="button" class="param-reset" data-param="reset">恢复默认参数</button>
  `;
  const circuitPanel = ctx.propsExtra.querySelector('.circuit-panel');
  if (circuitPanel) ctx.propsExtra.insertBefore(section, circuitPanel);
  else ctx.propsExtra.prepend(section);

  const metaEl = section.querySelector<HTMLElement>('[data-param="meta"]');
  const presetsEl = section.querySelector<HTMLElement>('[data-param="presets"]');
  const fieldsEl = section.querySelector<HTMLElement>('[data-param="fields"]');
  const dialsEl = section.querySelector<HTMLElement>('[data-param="dials"]');
  const resetBtn = section.querySelector<HTMLButtonElement>('[data-param="reset"]');
  if (!metaEl || !presetsEl || !fieldsEl || !dialsEl || !resetBtn) {
    throw new Error('电学参数编辑面板初始化失败');
  }

  let renderedId: string | null = null;
  let renderedDefId: string | null = null;
  let mode: PanelMode = 'none';
  let model: CircuitParamModel | null = null;
  let presetButtons: HTMLButtonElement[] = [];
  const fieldInputs = new Map<CircuitParamFieldKey, HTMLInputElement>();
  let sliderInput: HTMLInputElement | null = null;
  let sliderOutput: HTMLOutputElement | null = null;
  let sliderEditing = false;
  let sliderBefore: CircuitParams | undefined;
  let dialDigits: HTMLElement[] = [];

  const selected = (): { item: Item; def: ItemDef } | null => {
    const items = ctx.scene.getSelectedItems();
    if (items.length !== 1) return null;
    const item = items[0];
    if (!item || item.state.kind !== 'circuit') return null;
    const def = ctx.defs[item.defId];
    if (!def?.circuit) return null;
    if (def.circuit.kind === 'wire' || def.circuit.kind === 'switch') return null;
    return { item, def };
  };

  const clearBuilt = (): void => {
    presetButtons = [];
    fieldInputs.clear();
    sliderInput = null;
    sliderOutput = null;
    dialDigits = [];
    sliderEditing = false;
    sliderBefore = undefined;
    presetsEl.replaceChildren();
    fieldsEl.replaceChildren();
    dialsEl.replaceChildren();
    presetsEl.hidden = true;
    fieldsEl.hidden = true;
    dialsEl.hidden = true;
  };

  const hide = (): void => {
    section.hidden = true;
    renderedId = null;
    renderedDefId = null;
    mode = 'none';
    model = null;
    clearBuilt();
  };

  const buildFields = (def: ItemDef, paramModel: CircuitParamModel): void => {
    if (paramModel.presets.length > 0) {
      presetsEl.replaceChildren(
        ...paramModel.presets.map((preset, index) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'param-preset';
          button.dataset.presetIndex = String(index);
          button.textContent = preset.label;
          button.setAttribute('aria-pressed', 'false');
          presetButtons.push(button);
          return button;
        }),
      );
      presetsEl.hidden = false;
    }
    fieldsEl.replaceChildren(
      ...paramModel.fields.map((field) => {
        const row = document.createElement('label');
        row.className = 'param-field';
        const label = document.createElement('span');
        label.className = 'param-field__label';
        label.textContent = field.label;
        const unit = document.createElement('em');
        unit.textContent = field.unit;
        label.append(unit);
        const input = document.createElement('input');
        input.type = 'number';
        input.className = 'param-field__input';
        input.inputMode = 'decimal';
        input.min = String(field.min);
        input.max = String(field.max);
        input.step = String(field.step);
        input.dataset.paramField = field.key;
        input.setAttribute('aria-label', `${def.name}${field.label}（${field.unit}）`);
        fieldInputs.set(field.key, input);
        row.append(label, input);
        return row;
      }),
    );
    fieldsEl.hidden = false;
  };

  const buildRheostat = (def: ItemDef): void => {
    const base = def.circuit;
    if (!base) return;
    const min = Math.max(0, base.minResistanceOhm ?? 0);
    const max = Math.max(min, base.maxResistanceOhm ?? base.resistanceOhm ?? min);
    const control = document.createElement('div');
    control.className = 'sim-control';
    const row = document.createElement('div');
    row.className = 'sim-control__row';
    const label = document.createElement('span');
    label.className = 'sim-control__label';
    label.textContent = '接入阻值';
    const range = document.createElement('em');
    range.textContent = `${min}–${max} Ω`;
    label.append(range);
    const output = document.createElement('output');
    output.dataset.param = 'rheostat-output';
    row.append(label, output);
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = String(min);
    slider.max = String(max);
    slider.step = max - min <= 100 ? '0.1' : '1';
    slider.dataset.param = 'rheostat-slider';
    slider.setAttribute('aria-label', '接入阻值（Ω）');
    control.append(row, slider);
    fieldsEl.replaceChildren(control);
    fieldsEl.hidden = false;
    sliderInput = slider;
    sliderOutput = output;
  };

  const buildDials = (): void => {
    RESISTANCE_BOX_DIALS.forEach((dial, index) => {
      const row = document.createElement('div');
      row.className = 'param-dial';
      const place = document.createElement('span');
      place.className = 'param-dial__place';
      place.textContent = `×${dial.place}`;
      const minus = document.createElement('button');
      minus.type = 'button';
      minus.className = 'param-step';
      minus.dataset.dialIndex = String(index);
      minus.dataset.dialStep = '-1';
      minus.textContent = '−';
      minus.setAttribute('aria-label', `×${dial.place} 旋钮减 1`);
      const digit = document.createElement('span');
      digit.className = 'param-dial__digit';
      digit.dataset.dialDigit = String(index);
      digit.textContent = '0';
      const plus = document.createElement('button');
      plus.type = 'button';
      plus.className = 'param-step';
      plus.dataset.dialIndex = String(index);
      plus.dataset.dialStep = '1';
      plus.textContent = '+';
      plus.setAttribute('aria-label', `×${dial.place} 旋钮加 1`);
      row.append(place, minus, digit, plus);
      dialsEl.append(row);
      dialDigits.push(digit);
    });
    dialsEl.hidden = false;
  };

  const rebuild = (item: Item, def: ItemDef): void => {
    clearBuilt();
    renderedId = item.id;
    renderedDefId = def.id;
    mode = modeFor(def);
    model = getCircuitParamModel(def);
    if (mode === 'none') {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    resetBtn.hidden = false;
    if (mode === 'fields' && model) buildFields(def, model);
    else if (mode === 'rheostat') buildRheostat(def);
    else if (mode === 'dials') buildDials();
  };

  /** 把当前选中元件的参数同步到面板控件（输入框聚焦时保留用户正在输入的文字）。 */
  const sync = (force = false): void => {
    const current = selected();
    if (!current) {
      hide();
      return;
    }
    const { item, def } = current;
    if (item.id !== renderedId || def.id !== renderedDefId) rebuild(item, def);
    if (mode === 'none' || !def.circuit) {
      section.hidden = true;
      return;
    }
    const params = paramsOf(item);
    const spec = applyCircuitParams(def.circuit, params);
    section.hidden = false;
    metaEl.textContent = describeCircuitMeta(def, params);
    if (mode === 'fields' && model) {
      presetButtons.forEach((button, index) => {
        const preset = model?.presets[index];
        if (!preset) return;
        const active = isPresetActive(spec, preset);
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      for (const field of model.fields) {
        const input = fieldInputs.get(field.key);
        if (!input) continue;
        if (!force && document.activeElement === input) continue;
        const value = readCircuitParamField(spec, field.key);
        input.value = value !== undefined ? formatParamValue(value, field.decimals) : '';
      }
    } else if (mode === 'rheostat' && sliderInput) {
      const value = spec.resistanceOhm ?? 0;
      if (force || document.activeElement !== sliderInput) sliderInput.value = String(value);
      if (sliderOutput) sliderOutput.textContent = formatAdjustableResistance('rheostat', value);
    } else if (mode === 'dials') {
      const digits = resistanceBoxDigits(spec.resistanceOhm ?? 0);
      dialDigits.forEach((el, index) => {
        el.textContent = String(digits[index] ?? 0);
      });
    }
  };

  const applyCommand = (
    item: Item,
    before: CircuitParams | undefined,
    after: CircuitParams | undefined,
    label: string,
  ): void => {
    if (sameCircuitParams(before, after)) return;
    ctx.commandStack.execute(new SetCircuitParamsCommand(ctx.scene, item.id, before, after, label));
  };

  const handlePreset = (index: number): void => {
    const current = selected();
    if (!current || !model) return;
    const { item, def } = current;
    const preset = model.presets[index];
    if (!preset || !def.circuit) return;
    const before = paramsOf(item);
    const after = applyPresetToParams(def, model, preset, before);
    applyCommand(item, before, after, '切换元件预设');
    sync(true);
  };

  const handleFieldChange = (input: HTMLInputElement): void => {
    const current = selected();
    if (!current || !model || !current.def.circuit) return;
    const { item, def } = current;
    const key = input.dataset.paramField as CircuitParamFieldKey | undefined;
    const field = key ? model.fields.find((entry) => entry.key === key) : undefined;
    if (!key || !field) return;
    const text = input.value.trim();
    const raw = Number(text);
    if (text === '' || !Number.isFinite(raw)) {
      sync(true);
      return;
    }
    const base = def.circuit;
    if (!base) return;
    const clamped = Math.min(field.max, Math.max(field.min, raw));
    const before = paramsOf(item);
    const spec = applyCircuitParams(base, before);
    const after = withParamFieldValue(def, model, before, spec, key, clamped);
    applyCommand(item, before, after, '修改元件参数');
    sync(true);
  };

  const handleReset = (): void => {
    const current = selected();
    if (!current) return;
    const before = paramsOf(current.item);
    if (!before) return;
    applyCommand(current.item, before, undefined, '恢复默认参数');
    sync(true);
  };

  const handleDialStep = (dialIndex: number, delta: number): void => {
    const current = selected();
    if (!current || mode !== 'dials') return;
    const { item, def } = current;
    const base = def.circuit;
    const dial = RESISTANCE_BOX_DIALS[dialIndex];
    if (!base || !dial) return;
    const before = paramsOf(item);
    const spec = applyCircuitParams(base, before);
    const rounded = Math.min(9999, Math.max(0, Math.round(spec.resistanceOhm ?? 0)));
    const digits = resistanceBoxDigits(rounded);
    const digit = digits[dialIndex] ?? 0;
    const nextDigit = (((digit + delta) % 10) + 10) % 10;
    const nextValue = Math.min(9999, Math.max(0, rounded + (nextDigit - digit) * dial.place));
    const after = withResistance(base, before, nextValue);
    applyCommand(item, before, after, '调节电阻箱');
    sync(true);
  };

  const onClick = (event: MouseEvent): void => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const presetBtn = target.closest<HTMLButtonElement>('[data-preset-index]');
    if (presetBtn && presetsEl.contains(presetBtn)) {
      handlePreset(Number(presetBtn.dataset.presetIndex));
      return;
    }
    const stepBtn = target.closest<HTMLButtonElement>('[data-dial-index]');
    if (stepBtn && dialsEl.contains(stepBtn)) {
      handleDialStep(Number(stepBtn.dataset.dialIndex), Number(stepBtn.dataset.dialStep));
      return;
    }
    if (target === resetBtn || resetBtn.contains(target)) handleReset();
  };

  const onChange = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target === sliderInput) {
      if (!sliderEditing) return;
      sliderEditing = false;
      const current = selected();
      if (!current) return;
      const before = sliderBefore;
      sliderBefore = undefined;
      const after = paramsOf(current.item);
      applyCommand(current.item, before, after, '调节接入阻值');
      sync(true);
      return;
    }
    if (target instanceof HTMLInputElement && target.dataset.paramField) {
      handleFieldChange(target);
    }
  };

  const onInput = (event: Event): void => {
    const target = event.target;
    if (!sliderInput || target !== sliderInput || mode !== 'rheostat') return;
    const current = selected();
    if (!current || !current.def.circuit || current.item.state.kind !== 'circuit') return;
    if (!sliderEditing) {
      sliderEditing = true;
      sliderBefore = paramsOf(current.item);
    }
    const value = Number(sliderInput.value);
    if (!Number.isFinite(value)) return;
    const next = withResistance(current.def.circuit, paramsOf(current.item), value);
    // 拖动过程中实时写入场景并重算电路，松手（change）时再合并成一条可撤销命令
    current.item.state.circuit.params = next;
    ctx.scene.notifyItemChanged(current.item.id, 'params');
    if (sliderOutput) sliderOutput.textContent = formatAdjustableResistance('rheostat', value);
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (!sliderInput || event.target !== sliderInput) return;
    const current = selected();
    if (!current) return;
    sliderEditing = true;
    sliderBefore = paramsOf(current.item);
  };

  section.addEventListener('click', onClick);
  section.addEventListener('change', onChange);
  section.addEventListener('input', onInput);
  section.addEventListener('pointerdown', onPointerDown);

  const onSceneEvent = (): void => sync();
  const offs: Array<() => void> = [
    ctx.scene.events.on('selection:change', onSceneEvent),
    ctx.scene.events.on('item:add', onSceneEvent),
    ctx.scene.events.on('item:remove', onSceneEvent),
    ctx.scene.events.on('item:change', onSceneEvent),
    ctx.scene.events.on('scene:clear', onSceneEvent),
  ];

  sync();

  return {
    destroy(): void {
      section.removeEventListener('click', onClick);
      section.removeEventListener('change', onChange);
      section.removeEventListener('input', onInput);
      section.removeEventListener('pointerdown', onPointerDown);
      for (const off of offs) off();
      section.remove();
      clearBuilt();
      renderedId = null;
      renderedDefId = null;
      mode = 'none';
      model = null;
    },
  };
}
