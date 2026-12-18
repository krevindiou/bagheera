import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import StepIndicator from './StepIndicator.vue';

const steps = [
  { key: 'a', label: 'File' },
  { key: 'b', label: 'Review' },
  { key: 'c', label: 'Confirm' },
];

describe('StepIndicator', () => {
  it('marks the current step for assistive tech and the ones before it as done', () => {
    const wrapper = mount(StepIndicator, { props: { steps, current: 'b', label: 'Import steps' } });
    expect(wrapper.get('ol').attributes('aria-label')).toBe('Import steps');
    const items = wrapper.findAll('li');
    expect(items.map((i) => i.attributes('aria-current'))).toEqual([undefined, 'step', undefined]);
    expect(items.map((i) => i.classes('is-done'))).toEqual([true, false, false]);
    expect(items[1].text()).toBe('2 Review');
  });
});
