import { describe, expect, it, vi } from 'vitest';
vi.mock('@/components', () => ({ AppDataTable: {}, AppButton: {} }));
vi.mock('@/api/axios.config', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
import AiAccounts from '@/modules/ai-platform/pages/AiAccounts.vue';
import AiPrompts from '@/modules/ai-platform/pages/AiPrompts.vue';
import AiAgents from '@/modules/ai-platform/pages/AiAgents.vue';

describe('AI administration edit forms', () => {
  it('keeps account credentials write-only when opening an existing account', () => {
    const vm = { dialog: false };
    AiAccounts.methods.openEditDialog.call(vm, { id: 7, label: 'Fixture', api_key_hint: '...hint', api_key_encrypted: 'legacy-sensitive-cipher' });
    expect(vm.editedItem.api_key_encrypted).toBe('');
    expect(vm.editedItem.api_key_hint).toBe('...hint');
  });
  it('requires a fresh credential when the provider changes', () => {
    const vm = { isEditing: true, accounts: [{ id: 7, ai_provider_id: 1 }], editedItem: { id: 7, ai_provider_id: 1 } };
    expect(AiAccounts.computed.requiresApiKey.call(vm)).toBe(false);
    vm.editedItem.ai_provider_id = 2;
    expect(AiAccounts.computed.requiresApiKey.call(vm)).toBe(true);
    vm.isEditing = false;
    expect(AiAccounts.computed.requiresApiKey.call(vm)).toBe(true);
  });
  it('preserves saved prompt text and displays both current and legacy title fields', () => {
    for (const record of [{ id: 1, title: 'Current', label: 'Stored', template: 'Saved template' }, { id: 2, label: 'Legacy', template: 'Saved template' }]) {
      const vm = {};
      AiPrompts.methods.openEditDialog.call(vm, record);
      expect(vm.editedItem.title).toBe(record.title ?? record.label);
      expect(vm.editedItem.template).toBe('Saved template');
      expect(vm.dialog).toBe(true);
    }
  });
  it('keeps the actual persisted agent instructions and normalizes the display name', () => {
    const vm = {};
    AiAgents.methods.openEditDialog.call(vm, { id: 1, label: 'Agent', system_prompt: 'Persisted instructions' });
    expect(vm.editedItem.name).toBe('Agent');
    expect(vm.editedItem.system_prompt).toBe('Persisted instructions');
  });
});
