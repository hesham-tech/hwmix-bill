import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const { remove } = vi.hoisted(() => ({ remove: vi.fn() }));
vi.mock('@imgly/background-removal', () => ({ removeBackground: remove }));
import { useBackgroundRemoval } from '@/composables/useBackgroundRemoval';

describe('background removal keeps untrusted collections outside validator configuration', () => {
  beforeEach(() => {
    remove.mockReset().mockResolvedValue(new Blob(['fixture'], { type: 'image/png' }));
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:background-fixture') });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('does not forward collection options, arbitrary fields or an external model origin', async () => {
    const state = useBackgroundRemoval();
    const input = new File(['image-fixture'], 'fixture.png', { type: 'image/png' });
    const result = await state.removeBackground(input, {
      model: Array(256).fill('small'), quality: Array(256).fill(1),
      publicPath: 'https://untrusted.invalid/', fetchArgs: Array(256).fill('x'),
      output: { format: Array(256).fill('image/png') },
    });
    const [image, configuration] = remove.mock.calls[0];
    expect(image).toBe(input);
    expect(Object.keys(configuration).sort()).toEqual(['device', 'model', 'output', 'progress', 'proxyToWorker', 'publicPath']);
    expect(configuration.publicPath).toBe(window.location.origin + '/ai-models/bg-removal-v4/');
    expect(configuration.model).toBe('medium');
    expect(configuration.output).toEqual({ format: 'image/png', quality: 0.9 });
    expect(configuration.progress).toBeTypeOf('function');
    expect(result.file.type).toBe('image/png');
    expect(result.url).toBe('blob:background-fixture');
    expect(state.removingBg.value).toBe(false);
  });

  it.each([[2, 1], [-1, 0], [NaN, 0.9], [Infinity, 0.9]])('bounds quality %s to %s', async (quality, expected) => {
    await useBackgroundRemoval().removeBackground('blob:image-fixture', { model: 'small', quality });
    expect(remove.mock.calls[0][1].model).toBe('small');
    expect(remove.mock.calls[0][1].output.quality).toBe(expected);
  });

  it('preserves empty-input and processing-error behavior without model/network access', async () => {
    const state = useBackgroundRemoval();
    expect(await state.removeBackground(null)).toBeNull();
    expect(remove).not.toHaveBeenCalled();
    remove.mockRejectedValueOnce(new Error('synthetic processing failure'));
    expect(await state.removeBackground('blob:image-fixture')).toBeNull();
    expect(state.removingBg.value).toBe(false);
    expect(state.removeBgError.value).toContain('synthetic processing failure');
  });
});
