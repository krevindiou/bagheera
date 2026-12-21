import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import QuestionPicker from './QuestionPicker.vue';

describe('QuestionPicker', () => {
  it('links each starting question to a new report built from it', () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/reports/new', name: 'reports-new', component: { template: '<div />' } }],
    });
    const wrapper = mount(QuestionPicker, withGlobalPlugins(router));
    const cards = wrapper.findAll('a');
    expect(cards.map((card) => card.attributes('href'))).toEqual([
      '/reports/new?question=spending_on',
      '/reports/new?question=income',
      '/reports/new?question=savings',
      '/reports/new?question=where',
      '/reports/new?question=project',
      '/reports/new?question=free',
    ]);
    expect(cards[0].text()).toContain('How much do I spend on…?');
    expect(cards[0].text()).toContain('Holidays, car, home improvements: per year or per month.');
  });
});
