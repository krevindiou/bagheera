import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import AccountOptions from './AccountOptions.vue';

describe('AccountOptions', () => {
  const groups = [
    { label: 'Chase', options: [{ value: 'a1', label: 'Chase — Checking' }] },
    { label: '', options: [{ value: 'a2', label: 'Orphan' }] },
  ];

  it('renders two groups with the same label side by side', () => {
    const twins = [
      { label: 'Chase', options: [{ value: 'a1', label: 'One' }] },
      { label: 'Chase', options: [{ value: 'a2', label: 'Two' }] },
    ];
    const wrapper = mount(
      {
        components: { AccountOptions },
        props: ['groups'],
        template: '<select><AccountOptions :groups="groups" /></select>',
      },
      { props: { groups: twins } },
    );
    expect(wrapper.findAll('optgroup')).toHaveLength(2);
  });

  it('renders one optgroup per bank and leaves an unlabelled group loose', () => {
    const wrapper = mount(
      {
        components: { AccountOptions },
        props: ['groups'],
        template: '<select><AccountOptions :groups="groups" /></select>',
      },
      { props: { groups } },
    );

    expect(wrapper.findAll('optgroup').map((g) => g.attributes('label'))).toEqual(['Chase']);
    expect(wrapper.findAll('select > option').map((o) => o.text())).toEqual(['Orphan']);
    expect(wrapper.findAll('option').map((o) => o.attributes('value'))).toEqual(['a1', 'a2']);
  });
});
