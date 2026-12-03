import { forCurrentSession } from './session-updates';
import { create } from 'zustand';
import { eventService } from '../services/event';
import type { Event } from '../types';

interface EventFilters {
  start_after?: string;
  start_before?: string;
  category_id?: string;
  search?: string;
  source?: 'local' | 'google';
}

let latestListRequest = 0;

interface EventState {
  listError: string | null;
  events: Event[];
  total: number;
  page: number;
  filters: EventFilters;
  selectedDate: Date;
  isLoading: boolean;
  error: string | null;
  selectedEvent: Event | null;

  setFilters: (filters: EventFilters) => void;
  setSelectedDate: (date: Date) => void;
  loadEvents: () => Promise<void>;
  loadEvent: (id: string) => Promise<void>;
  createEvent: (data: Partial<Event> & { title: string; start_date: string; end_date: string }) => Promise<Event>;
  updateEvent: (id: string, data: Partial<Event>) => Promise<Event>;
  deleteEvent: (id: string) => Promise<void>;
  clearSelectedEvent: () => void;
  reset: () => void;
}

export const useEventStore = create<EventState>((set, get) => ({
  events: [],
  listError: null,
  total: 0,
  page: 1,
  filters: {},
  selectedDate: new Date(),
  isLoading: false,
  error: null,
  selectedEvent: null,

  setFilters: (filters) => {
    set({ filters, page: 1, events: [], total: 0 });
    get().loadEvents();
  },

  setSelectedDate: (date) => {
    const previous = get().selectedDate;
    set({ selectedDate: date });
    if (previous.getFullYear() !== date.getFullYear() || previous.getMonth() !== date.getMonth()) {
      set({ events: [], total: 0 });
      void get().loadEvents();
    }
  },

  loadEvents: async () => {
    const commit = forCurrentSession<EventState>(set);
    const request = ++latestListRequest;
    commit({ isLoading: true, listError: null, error: null });
    try {
      const { filters, selectedDate } = get();
      const year = selectedDate.getFullYear();
      const month = selectedDate.getMonth();
      const firstDay = new Date(year, month, 1);
      const lastDay = new Date(year, month + 1, 0, 23, 59, 59, 999);
      // The week view also displays adjacent days outside the selected month.
      firstDay.setDate(firstDay.getDate() - firstDay.getDay());
      lastDay.setDate(lastDay.getDate() + 6 - lastDay.getDay());

      const limit = 100;
      const query = { ...filters, start_after: firstDay.toISOString(), start_before: lastDay.toISOString(), limit };
      const events = new Map<string, Event>();
      for (let page = 1; ; page++) {
        const result = await eventService.list({ ...query, page });
        if (request !== latestListRequest) return;
        for (const event of result.events) events.set(event.id, event);
        if (page * limit >= result.total || result.events.length === 0) {
          if (events.size !== result.total) throw new Error('Calendar changed while loading.');
          commit({ events: [...events.values()], total: result.total, isLoading: false });
          return;
        }
      }
    } catch (error) {
      if (request === latestListRequest) {
        commit({ listError: (error as Error).message, isLoading: false });
      }
    }
  },

  loadEvent: async (id) => {
    const commit = forCurrentSession<EventState>(set);
    commit({ isLoading: true, error: null });
    try {
      const event = await eventService.getById(id);
      commit({ selectedEvent: event, isLoading: false });
    } catch (error) {
      commit({ error: (error as Error).message, isLoading: false });
    }
  },

  createEvent: async (data) => {
    const commit = forCurrentSession<EventState>(update => {
      set(update);
      void get().loadEvents();
    });
    const event = await eventService.create(data);
    commit((state) => ({ events: [...state.events, event] }));
    return event;
  },

  updateEvent: async (id, data) => {
    const commit = forCurrentSession<EventState>(update => {
      set(update);
      void get().loadEvents();
    });
    const event = await eventService.update(id, data);
    commit((state) => ({
      events: state.events.map((e) => (e.id === id ? event : e)),
      selectedEvent: state.selectedEvent?.id === id ? event : state.selectedEvent,
    }));
    return event;
  },

  deleteEvent: async (id) => {
    const commit = forCurrentSession<EventState>(update => {
      set(update);
      void get().loadEvents();
    });
    await eventService.remove(id);
    commit((state) => ({
      events: state.events.filter((e) => e.id !== id),
      selectedEvent: state.selectedEvent?.id === id ? null : state.selectedEvent,
    }));
  },

  clearSelectedEvent: () => set({ selectedEvent: null }),

  reset: () => {
    latestListRequest++;
    set({
      listError: null,
      events: [],
      total: 0,
      page: 1,
      filters: {},
      selectedDate: new Date(),
      isLoading: false,
      error: null,
      selectedEvent: null,
    });
  },
}));
