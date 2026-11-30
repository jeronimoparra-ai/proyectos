import { afterEach, expect, it, vi } from 'vitest';
import { aiService } from '../modules/ai/ai.service';

afterEach(() => vi.unstubAllGlobals());

function answer(payload: unknown) {
  const request = vi.fn().mockResolvedValue(Response.json({
    choices: [{ message: { content: JSON.stringify(payload) } }],
  }));
  vi.stubGlobal('fetch', request);
  return request;
}

it('builds the complete study guide in one request', async () => {
  const guide = { summary: 'Resumen', keyIdeas: ['Idea'], concepts: ['Concepto'], questions: ['A?', 'B?', 'C?', 'D?', 'E?'] };
  const request = answer(guide);
  await expect(aiService.studyGuide('Mis apuntes')).resolves.toEqual(guide);
  expect(request).toHaveBeenCalledTimes(1);
});

it('rejects incomplete output before saving a guide', async () => {
  answer({ summary: 'Only a summary' });
  await expect(aiService.studyGuide('Mis apuntes')).rejects.toMatchObject({ code: 'AI_PARSE_ERROR' });
});
