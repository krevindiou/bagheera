import { afterEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { setLocale } from '../i18n';
import MoneyInput from './MoneyInput.vue';

function mountInput(props: Record<string, unknown> = {}, attrs: Record<string, unknown> = {}) {
  return mount(MoneyInput, {
    props: { symbol: '$', modelValue: 12.5, ...props },
    attrs: { id: 'amount', ...attrs },
    attachTo: document.body,
  });
}

describe('MoneyInput', () => {
  afterEach(async () => {
    await setLocale('en');
  });

  it('shows the currency symbol beside a decimal text input holding the value', () => {
    const wrapper = mountInput();

    expect(wrapper.get('.input-group-text').text()).toBe('$');
    const input = wrapper.get('input');
    expect(input.attributes('type')).toBe('text');
    expect(input.attributes('inputmode')).toBe('decimal');
    expect((input.element as HTMLInputElement).value).toBe('12.5');
    wrapper.unmount();
  });

  it('puts attributes on the input, not the group', () => {
    const wrapper = mountInput({}, { 'data-testid': 'money' });

    expect(wrapper.get('input').attributes('id')).toBe('amount');
    expect(wrapper.get('input').attributes('data-testid')).toBe('money');
    expect(wrapper.get('.input-group').attributes('id')).toBeUndefined();
    wrapper.unmount();
  });

  it('marks the input invalid on request', () => {
    expect(mountInput({ invalid: true }).get('input').classes()).toContain('is-invalid');
    expect(mountInput().get('input').classes()).not.toContain('is-invalid');
  });

  it('emits the typed amount as a number', async () => {
    const wrapper = mountInput();

    await wrapper.get('input').setValue('7.25');

    expect(wrapper.emitted('update:modelValue')).toEqual([[7.25]]);
    wrapper.unmount();
  });

  it('cleans a pasted amount into a number', async () => {
    const wrapper = mountInput();
    const event = new Event('paste', { cancelable: true, bubbles: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => '$1,234.56' } });

    wrapper.get('input').element.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(wrapper.emitted('update:modelValue')).toEqual([[1234.56]]);
    wrapper.unmount();
  });

  it('reads a pasted French amount once, keeping its decimal comma', async () => {
    await setLocale('fr');
    const wrapper = mountInput({ modelValue: undefined });
    const event = new Event('paste', { cancelable: true, bubbles: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => '2,500 €' } });

    wrapper.get('input').element.dispatchEvent(event);
    await wrapper.vm.$nextTick();

    expect(wrapper.emitted('update:modelValue')).toEqual([[2.5]]);
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('2,5');
    wrapper.unmount();
  });

  it('ignores a paste that holds no amount', () => {
    const wrapper = mountInput();
    const event = new Event('paste', { cancelable: true, bubbles: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => 'hello' } });

    wrapper.get('input').element.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('12.5');
    wrapper.unmount();
  });

  it('forwards listeners such as blur to the input', async () => {
    let blurred = 0;
    const wrapper = mountInput({}, { onBlur: () => (blurred += 1) });

    await wrapper.get('input').trigger('blur');

    expect(blurred).toBe(1);
    wrapper.unmount();
  });

  it('focuses its input on request', () => {
    const wrapper = mountInput();

    (wrapper.vm as unknown as { focus: () => void }).focus();

    expect(document.activeElement).toBe(wrapper.get('input').element);
    wrapper.unmount();
  });

  it('accepts the French decimal comma', async () => {
    await setLocale('fr');
    const wrapper = mountInput({ modelValue: undefined });

    await wrapper.get('input').setValue('12,50');

    expect(wrapper.emitted('update:modelValue')).toEqual([[12.5]]);
    // What the member typed stays on screen.
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('12,50');
    wrapper.unmount();
  });

  it("shows an outside value in the locale's separator", async () => {
    await setLocale('fr');
    const wrapper = mountInput({ modelValue: 12.5 });
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('12,5');

    await wrapper.setProps({ modelValue: undefined });
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('');
    wrapper.unmount();
  });

  it('keeps a malformed amount as typed for validation to reject', async () => {
    const wrapper = mountInput({ modelValue: undefined });

    await wrapper.get('input').setValue('12,3,4x');

    expect(wrapper.emitted('update:modelValue')).toEqual([['12,3,4x']]);
    wrapper.unmount();
  });

  it('can be shown large, the input as wide as what is typed', async () => {
    const wrapper = mountInput({ large: true });
    expect(wrapper.get('.input-group').classes()).toContain('money-large');
    // Four characters at least, so an empty field stays easy to hit.
    expect(wrapper.get('input').attributes('style')).toContain('width: 4ch');
    await wrapper.get('input').setValue('1234,56');
    expect(wrapper.get('input').attributes('style')).toContain('width: 7ch');
    expect(mountInput().get('input').attributes('style')).toBeUndefined();
  });
});
