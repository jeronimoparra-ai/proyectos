import { vi } from 'vitest';
import { getStringParam } from '../utils/helpers';
import { taskService } from '../modules/tasks/task.service';
import { eventService } from '../modules/events/event.service';
import { academicTaskService } from '../modules/academic/academic-task.service';

const { mockFrom, mockRange, mockOrder } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockRange: vi.fn(),
  mockOrder: vi.fn(),
}));

vi.mock('../database/supabase', () => ({
  supabase: { from: mockFrom },
}));

describe('getStringParam', () => {
  it('returns string as-is', () => {
    expect(getStringParam('hello')).toBe('hello');
  });

  it('returns first element of string array', () => {
    expect(getStringParam(['first', 'second'])).toBe('first');
  });

  it('returns empty string for non-string values', () => {
    expect(getStringParam(undefined)).toBe('');
    expect(getStringParam(null)).toBe('');
    expect(getStringParam(123)).toBe('');
    expect(getStringParam({})).toBe('');
  });

  it('returns empty string for empty array', () => {
    expect(getStringParam([])).toBe('');
  });

  it('returns empty string for array with non-string first element', () => {
    expect(getStringParam([123])).toBe('');
  });
});

describe('Paginación de los listados', () => {
  const task = {
    id: '1e4e8234-f5d9-4bc1-898a-23260b67ec1d',
    title: 'Bug repro task',
    due_date: null,
    category_id: null,
    task_tags: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    let rangeArgs: unknown[] = [];

    const chain: Record<string, unknown> = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      is: vi.fn(() => chain),
      range: mockRange.mockImplementation((from: unknown, to: unknown) => {
        rangeArgs = [from, to];
        return chain;
      }),
      order: mockOrder.mockImplementation(() => chain),
      then: (resolve: (value: unknown) => void) => {
        const [from, to] = rangeArgs;
        const valid = typeof from === 'number' && typeof to === 'number'
          && Number.isFinite(from) && Number.isFinite(to);
        return Promise.resolve({
          data: valid ? [task] : [],
          error: null,
          count: 1,
        }).then(resolve);
      },
    };

    mockFrom.mockReturnValue(chain);
  });

  it('devuelve la tarea cuando no se envían page ni limit', async () => {
    const result = await taskService.list('user-1', {});

    expect(mockRange).toHaveBeenCalledWith(0, 19);
    expect(result.tasks).toEqual([task]);
    expect(result.total).toBe(1);
    expect(result.page).toBe(1);
    expect(result.limit).toBe(20);
  });

  it('respeta page y limit cuando vienen como strings de la query', async () => {
    const result = await taskService.list('user-1', {
      page: '2',
      limit: '10',
    });

    expect(mockRange).toHaveBeenCalledWith(10, 19);
    expect(result.tasks).toEqual([task]);
    expect(result.page).toBe(2);
    expect(result.limit).toBe(10);
  });

  it('desempata las tareas académicas de la misma fecha por id', async () => {
    await academicTaskService.list('user-1', {});
    expect(mockOrder.mock.calls).toEqual([
      ['created_at', { ascending: false }],
      ['id', { ascending: true }],
    ]);
  });

  for (const [name, service, limit] of [
    ['eventos', eventService, 50],
    ['tareas académicas', academicTaskService, 20],
    ['tareas', taskService, 20],
  ] as const) {
    it(`aplica paginación predeterminada para ${name}`, async () => {
      const result = await service.list('user-1', {});
      expect(mockRange).toHaveBeenCalledWith(0, limit - 1);
      expect(result).toMatchObject({ page: 1, limit, total: 1 });
    });

    it(`calcula el rango de una página explícita para ${name}`, async () => {
      const result = await service.list('user-1', { page: '3', limit: '10' });
      expect(mockRange).toHaveBeenCalledWith(20, 29);
      expect(result).toMatchObject({ page: 3, limit: 10 });
    });

    it(`rechaza la paginación inválida antes de consultar ${name}`, async () => {
      await expect(service.list('user-1', { limit: '101' })).rejects.toMatchObject({
        statusCode: 400, code: 'VALIDATION_ERROR',
      });
      expect(mockFrom).not.toHaveBeenCalled();
    });
  }
});
