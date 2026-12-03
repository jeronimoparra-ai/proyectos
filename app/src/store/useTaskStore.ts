import { create } from 'zustand';
import { taskService } from '../services/task';
import type { Task, TaskStatus, TaskPriority } from '../types';

interface TaskFilters {
  status?: TaskStatus;
  priority?: TaskPriority;
  search?: string;
}

interface TaskState {
  tasks: Task[];
  total: number;
  page: number;
  filters: TaskFilters;
  isLoading: boolean;
  isLoadingMore: boolean;
  isLoadingDetail: boolean;
  detailError: string | null;
  error: string | null;
  selectedTask: Task | null;

  setFilters: (filters: TaskFilters) => void;
  loadTasks: () => Promise<void>;
  loadMore: () => Promise<void>;
  loadTask: (id: string) => Promise<void>;
  createTask: (data: Partial<Task> & { title: string }) => Promise<Task>;
  updateTask: (id: string, data: Partial<Task>) => Promise<Task>;
  completeTask: (id: string) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  clearSelectedTask: () => void;
  reset: () => void;
}

export const TASK_PAGE_SIZE = 20;
const empty = {
  tasks: [] as Task[], total: 0, page: 1, filters: {}, selectedTask: null,
  isLoading: false, isLoadingMore: false, isLoadingDetail: false, error: null, detailError: null,
};

export const useTaskStore = create<TaskState>((set, get) => {
  let listRequest = 0;
  let detailRequest = 0;
  let session = 0;

  async function fetchPage(append: boolean) {
    const state = get();
    if (append && (state.isLoading || state.isLoadingMore || state.page * TASK_PAGE_SIZE >= state.total)) return;
    const request = ++listRequest;
    const page = append ? state.page + 1 : 1;
    set({ isLoading: !append, isLoadingMore: append, error: null });
    try {
      const result = await taskService.list({ ...state.filters, page, limit: TASK_PAGE_SIZE });
      if (request !== listRequest) return;
      // An item can move between pages if another device edits its deadline.
      const tasks = append ? new Map(get().tasks.map(task => [task.id, task])) : new Map<string, Task>();
      for (const task of result.tasks) tasks.set(task.id, task);
      if (append && page * TASK_PAGE_SIZE >= result.total && tasks.size < result.total) {
        await fetchPage(false);
        return;
      }
      set({ tasks: Array.from(tasks.values()), page, total: result.total });
    } catch (error) {
      if (request === listRequest) set({ error: (error as Error).message });
    } finally {
      if (request === listRequest) set({ isLoading: false, isLoadingMore: false });
    }
  }

  function applySavedTask(task: Task, created = false) {
    set(({ tasks, filters, total, selectedTask }) => {
      const visible = (!filters.status || filters.status === task.status)
        && (!filters.priority || filters.priority === task.priority)
        && (!filters.search || task.title.toLowerCase().includes(filters.search.toLowerCase()));
      const listed = tasks.some(item => item.id === task.id);
      const updated = tasks.filter(item => item.id !== task.id);
      const next = listed && visible
        ? tasks.map(item => item.id === task.id ? { ...item, ...task } : item)
        : visible ? [task, ...updated] : updated;
      const difference = created && visible && !listed ? 1 : listed && !visible ? -1 : 0;
      return {
        tasks: next,
        total: Math.max(0, total + difference),
        selectedTask: selectedTask?.id === task.id ? { ...selectedTask, ...task } : selectedTask,
      };
    });
    void fetchPage(false);
  }

  return {
    ...empty,
    setFilters: (filters) => {
      set({ filters, page: 1, tasks: [], total: 0 });
      void fetchPage(false);
    },
    loadTasks: () => fetchPage(false),
    loadMore: () => fetchPage(true),

    loadTask: async (id) => {
      const request = ++detailRequest;
      set({ isLoadingDetail: true, detailError: null, selectedTask: null });
      try {
        const task = await taskService.getById(id);
        if (request === detailRequest) set({ selectedTask: task });
      } catch (error) {
        if (request === detailRequest) set({ detailError: (error as Error).message });
      } finally {
        if (request === detailRequest) set({ isLoadingDetail: false });
      }
    },

    createTask: async (data) => {
      const owner = session;
      const task = await taskService.create(data);
      if (owner === session) applySavedTask(task, true);
      return task;
    },

    updateTask: async (id, data) => {
      const owner = session;
      const task = await taskService.update(id, data);
      if (owner === session) applySavedTask(task);
      return task;
    },

    completeTask: async (id) => {
      const owner = session;
      const task = await taskService.complete(id);
      if (owner === session) applySavedTask(task);
    },

    deleteTask: async (id) => {
      const owner = session;
      await taskService.remove(id);
      if (owner === session) {
        set(({ selectedTask, tasks, total }) => ({
          selectedTask: selectedTask?.id === id ? null : selectedTask,
          tasks: tasks.filter(task => task.id !== id),
          total: Math.max(0, total - Number(tasks.some(task => task.id === id))),
        }));
        void fetchPage(false);
      }
    },

    clearSelectedTask: () => {
      ++detailRequest;
      set({ selectedTask: null, isLoadingDetail: false, detailError: null });
    },

    reset: () => {
      ++session;
      ++listRequest;
      ++detailRequest;
      set(empty);
    },
  };
});
