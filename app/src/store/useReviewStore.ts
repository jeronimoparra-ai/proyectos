import { forCurrentSession } from './session-updates';
import { create } from 'zustand';
import { reviewService, type Review, type ReviewStats, type WeeklyFeedback } from '../services/review';
import type { AcademicTask } from '../types';

interface ReviewState {
  dueReviews: AcademicTask[];
  reviewHistory: Review[];
  reviewStats: ReviewStats | null;
  feedback: WeeklyFeedback | null;
  recommendations: string[];
  isLoading: boolean;
  isSubmitting: boolean;
  error: string | null;

  loadDueReviews: (limit?: number) => Promise<void>;
  loadReviewHistory: (taskId: string) => Promise<void>;
  loadReviewStats: () => Promise<void>;
  submitReview: (data: {
    academic_task_id: string;
    quality: number;
    difficulty?: number;
    time_spent_seconds?: number;
    idempotency_key?: string;
  }) => Promise<void>;
  loadFeedback: () => Promise<void>;
  loadRecommendations: () => Promise<void>;
  reset: () => void;
}

export const useReviewStore = create<ReviewState>((set) => ({
  dueReviews: [],
  reviewHistory: [],
  reviewStats: null,
  feedback: null,
  recommendations: [],
  isLoading: false,
  isSubmitting: false,
  error: null,

  loadDueReviews: async (limit = 10) => {
    const commit = forCurrentSession<ReviewState>(set);
    commit({ isLoading: true, error: null });
    try {
      const dueReviews = await reviewService.getDueReviews(limit);
      commit({ dueReviews });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load due reviews';
      console.error('Error loading due reviews:', error);
      commit({ error: message });
    } finally {
      commit({ isLoading: false });
    }
  },

  loadReviewHistory: async (taskId: string) => {
    const commit = forCurrentSession<ReviewState>(set);
    commit({ isLoading: true, error: null });
    try {
      const reviewHistory = await reviewService.getReviewHistory(taskId);
      commit({ reviewHistory });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load review history';
      console.error('Error loading review history:', error);
      commit({ error: message });
    } finally {
      commit({ isLoading: false });
    }
  },

  loadReviewStats: async () => {
    const commit = forCurrentSession<ReviewState>(set);
    commit({ error: null });
    try {
      const reviewStats = await reviewService.getReviewStats();
      commit({ reviewStats });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load review stats';
      console.error('Error loading review stats:', error);
      commit({ error: message });
    }
  },

  submitReview: async (data) => {
    const commit = forCurrentSession<ReviewState>(set);
    commit({ isSubmitting: true, error: null });
    try {
      await reviewService.recordReview(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to submit review';
      console.error('Error submitting review:', error);
      commit({ error: message });
      throw error;
    } finally {
      commit({ isSubmitting: false });
    }
  },

  loadFeedback: async () => {
    const commit = forCurrentSession<ReviewState>(set);
    commit({ error: null });
    try {
      const feedback = await reviewService.getWeeklyFeedback();
      commit({ feedback });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load feedback';
      console.error('Error loading feedback:', error);
      commit({ error: message });
    }
  },

  loadRecommendations: async () => {
    const commit = forCurrentSession<ReviewState>(set);
    commit({ error: null });
    try {
      const recommendations = await reviewService.getRecommendations();
      commit({ recommendations });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load recommendations';
      console.error('Error loading recommendations:', error);
      commit({ error: message });
    }
  },

  reset: () =>
    set({
      dueReviews: [],
      reviewHistory: [],
      reviewStats: null,
      feedback: null,
      recommendations: [],
      isLoading: false,
      isSubmitting: false,
      error: null,
    }),
}));
