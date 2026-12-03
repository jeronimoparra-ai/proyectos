import { forCurrentSession } from './session-updates';
import { create } from 'zustand';
import { academicTaskService } from '../services/academic';
import type { AcademicTask } from '../types';

interface AcademicTaskFilters {
  subject?: string;
  search?: string;
}

interface SearchResult {
  title: string;
  url: string;
  description: string;
  age?: string;
}

interface AcademicTaskState {
  tasks: AcademicTask[];
  total: number;
  page: number;
  filters: AcademicTaskFilters;
  hasMore: boolean;
  listLoading: boolean;
  loadingMore: boolean;
  listError: { message: string; append: boolean } | null;
  isLoading: boolean;
  isProcessing: boolean;
  isSearching: boolean;
  error: string | null;
  selectedTask: AcademicTask | null;
  searchResults: SearchResult[];

  setFilters: (filters: AcademicTaskFilters) => void;
  loadTasks: (append?: boolean) => Promise<void>;
  loadTask: (id: string) => Promise<void>;
  createTask: (data: Parameters<typeof academicTaskService.create>[0]) => Promise<AcademicTask>;
  updateTask: (id: string, data: Partial<AcademicTask>) => Promise<AcademicTask>;
  deleteTask: (id: string) => Promise<void>;
  processWithAI: (id: string) => Promise<void>;
  researchTopic: (topic: string, context?: string) => Promise<void>;
  clearSearchResults: () => void;
  clearSelectedTask: () => void;
  reset: () => void;
}

const pageSize = 20;
let listRequest = 0;

export const useAcademicTaskStore = create<AcademicTaskState>((set, get) => {
  // Creating or deleting a row shifts subsequent page offsets on the server.
  const commitMutation = () => forCurrentSession<AcademicTaskState>(update => {
    set(update);
    void get().loadTasks();
  });

  return {
    tasks: [],
    total: 0,
    page: 1,
    filters: {},
    hasMore: false,
    listLoading: false,
    loadingMore: false,
    listError: null,
    isLoading: false,
    isProcessing: false,
    isSearching: false,
    error: null,
    selectedTask: null,
    searchResults: [],

    setFilters: (filters) => {
      set({ filters, page: 1, tasks: [], total: 0, hasMore: false });
      void get().loadTasks();
    },

    loadTasks: async (append = false) => {
      const state = get();
      if (append && (!state.hasMore || state.listLoading || state.loadingMore)) return;

      const request = ++listRequest;
      const commit = forCurrentSession<AcademicTaskState>(set);
      const page = append ? state.page + 1 : 1;
      commit({ listLoading: !append, loadingMore: append, listError: null });
      try {
        const result = await academicTaskService.list({ ...state.filters, page, limit: pageSize });
        if (request !== listRequest) return;
        const tasks = new Map((append ? get().tasks : []).map(task => [task.id, task]));
        for (const task of result.tasks) tasks.set(task.id, task);
        const reachedEnd = page * result.limit >= result.total || result.tasks.length === 0;
        if (append && reachedEnd && tasks.size !== result.total) {
          // Rows moved across offsets while paging. Rebuild from the new first page.
          await get().loadTasks();
          return;
        }
        commit({
          tasks: Array.from(tasks.values()),
          total: result.total,
          page,
          hasMore: !reachedEnd,
          listLoading: false,
          loadingMore: false,
        });
      } catch (error) {
        if (request === listRequest) {
          commit({ listError: { message: (error as Error).message, append }, listLoading: false, loadingMore: false });
        }
      }
    },

    loadTask: async (id) => {
      const commit = forCurrentSession<AcademicTaskState>(set);
      commit({ isLoading: true, error: null });
      try {
        const task = await academicTaskService.getById(id);
        commit({ selectedTask: task, isLoading: false });
      } catch (error) {
        commit({ error: (error as Error).message, isLoading: false });
      }
    },

    createTask: async (data) => {
      const commit = commitMutation();
      const task = await academicTaskService.create(data);
      commit(state => {
        const visible = (!state.filters.search || task.title.toLowerCase().includes(state.filters.search.toLowerCase()))
          && (!state.filters.subject || task.subject?.toLowerCase().includes(state.filters.subject.toLowerCase()));
        if (!visible || state.tasks.some(item => item.id === task.id)) return {};
        return { tasks: [task, ...state.tasks], total: state.total + 1 };
      });
      return task;
    },

    updateTask: async (id, data) => {
      const commit = commitMutation();
      const task = await academicTaskService.update(id, data);
      commit((state) => ({
        tasks: state.tasks.map((t) => (t.id === id ? task : t)),
        selectedTask: state.selectedTask?.id === id ? task : state.selectedTask,
      }));
      return task;
    },

    deleteTask: async (id) => {
      const commit = commitMutation();
      await academicTaskService.remove(id);
      commit((state) => ({
        tasks: state.tasks.filter((t) => t.id !== id),
        total: Math.max(0, state.total - Number(state.tasks.some(t => t.id === id))),
        selectedTask: state.selectedTask?.id === id ? null : state.selectedTask,
      }));
    },

    processWithAI: async (id) => {
      const commit = forCurrentSession<AcademicTaskState>(set);
      commit({ isProcessing: true, error: null });
      try {
        const result = await academicTaskService.processWithAI(id);
        commit((state) => ({
          selectedTask: state.selectedTask?.id === id
            ? {
                ...state.selectedTask,
                summary: result.summary,
                key_ideas: result.keyIdeas,
                concepts: result.concepts,
                questions: result.questions,
                ai_processed_at: new Date().toISOString(),
              }
            : state.selectedTask,
          isProcessing: false,
        }));
      } catch (error) {
        commit({ error: (error as Error).message, isProcessing: false });
      }
    },

    researchTopic: async (topic, context) => {
      const commit = forCurrentSession<AcademicTaskState>(set);
      commit({ isSearching: true, error: null });
      try {
        const result = await academicTaskService.researchTopic(topic, context);
        commit({ searchResults: result.sources, isSearching: false });
      } catch (error) {
        commit({ error: (error as Error).message, isSearching: false });
      }
    },

    clearSearchResults: () => set({ searchResults: [] }),

    clearSelectedTask: () => set({ selectedTask: null, searchResults: [] }),

    reset: () => {
      ++listRequest;
      set({
        tasks: [],
        total: 0,
        page: 1,
        filters: {},
        hasMore: false,
        listLoading: false,
        loadingMore: false,
        listError: null,
        isLoading: false,
        isProcessing: false,
        isSearching: false,
        error: null,
        selectedTask: null,
        searchResults: [],
      });
    },
  };
});
