import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import ChartDataTable from './ChartDataTable.vue';

const rows = [
  { label: 'Food', value: '−€10.00' },
  { label: 'Rent', value: '−€5.00' },
];

describe('ChartDataTable', () => {
  it('lists the rows as text under "View data" when nothing names or picks them', () => {
    const wrapper = mount(ChartDataTable, { ...withGlobalPlugins(), props: { rows } });
    expect(wrapper.get('summary').text()).toBe('View data');
    expect(wrapper.find('button').exists()).toBe(false);
    expect(wrapper.findAll('tbody tr').map((row) => row.text())).toEqual([
      'Food−€10.00',
      'Rent−€5.00',
    ]);
  });

  it('names the currency and picks a row by its index', async () => {
    const wrapper = mount(ChartDataTable, {
      ...withGlobalPlugins(),
      props: { rows, name: 'EUR', selectable: true },
    });
    expect(wrapper.get('summary').text()).toBe('View data (EUR)');
    await wrapper.findAll('button')[1].trigger('click');
    expect(wrapper.emitted('select')).toEqual([[1]]);
  });
});
