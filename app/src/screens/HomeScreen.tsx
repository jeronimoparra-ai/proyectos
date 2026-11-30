import { NotebookCover } from '../components/NotebookCover';
import { useCallback, useEffect } from 'react';
import { typography } from '../theme';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useTheme } from '../hooks/useTheme';
import { useReviewStore } from '../store/useReviewStore';
import { AnimatedPressable } from '../components/AnimatedPressable';
import { FadeSlideIn } from '../components/FadeSlideIn';
import { ScreenSkeleton } from '../components/Skeleton';
import { IconEmptyState, IconChevron } from '../components/icons';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';

type HomeNavProp = NativeStackNavigationProp<RootStackParamList>;

export function HomeScreen() {
  const navigation = useNavigation<HomeNavProp>();
  const { colors, borderRadius, insets } = useTheme();
  const {
    dueReviews,
    reviewStats,
    feedback,
    recommendations,
    isLoading,
    loadDueReviews,
    loadReviewStats,
    loadFeedback,
    loadRecommendations,
  } = useReviewStore();

  const refreshHome = () => {
    loadDueReviews(5);
    loadReviewStats();
    loadFeedback();
    loadRecommendations();
  };

  useEffect(() => {
    void loadRecommendations();
  }, [loadRecommendations]);

  useFocusEffect(useCallback(() => {
    void loadDueReviews(5);
    void loadReviewStats();
    void loadFeedback();
  }, [loadDueReviews, loadReviewStats, loadFeedback]));

  const hasData =
    !!reviewStats || !!feedback || dueReviews.length > 0 || recommendations.length > 0;

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.page}
      refreshControl={<RefreshControl refreshing={isLoading} onRefresh={refreshHome} />}
    >
      <FadeSlideIn index={0}>
        <View style={[styles.header, { paddingTop: insets.top + 16 }]}>
          <NotebookCover
            title="Study planner"
            caption={new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
          />
        </View>
      </FadeSlideIn>

      <View style={styles.dailyActions}>
        <AnimatedPressable containerStyle={{ flex: 1 }} accessibilityRole="button" onPress={() => navigation.navigate('TaskForm', {})}
          style={[styles.dailyAction, { backgroundColor: colors.button }]}>
          <Text style={[styles.actionLabel, { color: '#fff' }]}>Add task</Text>
        </AnimatedPressable>
        <AnimatedPressable containerStyle={{ flex: 1 }} accessibilityRole="button"
          onPress={() => dueReviews[0] ? navigation.navigate('ReviewDetail', { taskId: dueReviews[0].id }) : navigation.navigate('AcademicTaskForm', {})}
          style={[styles.dailyAction, { backgroundColor: colors.surfaceVariant }]}>
          <Text style={[styles.actionLabel, { color: colors.text }]}>{dueReviews[0] ? 'Start review' : 'Add study notes'}</Text>
        </AnimatedPressable>
      </View>

      {isLoading && !hasData ? (
        <ScreenSkeleton count={3} />
      ) : null}

      {!isLoading && !hasData ? (
        <FadeSlideIn index={1}>
          <View style={styles.empty}>
            <IconEmptyState size={48} color={colors.primary} accessibilityLabel="No content" />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>Nothing here yet</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              Pull down to refresh, or add tasks and events to get started.
            </Text>
          </View>
        </FadeSlideIn>
      ) : null}

      {reviewStats && (
        <FadeSlideIn index={1}>
          <View style={[styles.statsRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.statCard}>
              <Text style={[styles.statValue, { color: colors.primary }]}>{reviewStats.totalTasks}</Text>
              <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Academic Tasks</Text>
            </View>
            <View style={[styles.statCard, styles.statDivider, { borderColor: colors.border }]}>
              <Text style={[styles.statValue, { color: colors.warning }]}>{reviewStats.dueToday}</Text>
              <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Due Today</Text>
            </View>
            <View style={[styles.statCard, styles.statDivider, { borderColor: colors.border }]}>
              <Text style={[styles.statValue, { color: colors.success }]}>{reviewStats.totalReviews}</Text>
              <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Reviews</Text>
            </View>
          </View>
        </FadeSlideIn>
      )}

      {dueReviews.length > 0 && (
        <FadeSlideIn index={2}>
          <View style={[styles.section, { backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Reviews Due</Text>
            {dueReviews.slice(0, 3).map((task) => (
              <AnimatedPressable
                key={task.id}
                style={[styles.reviewItem, { borderBottomColor: colors.border }]}
                onPress={() => navigation.navigate('ReviewDetail', { taskId: task.id })}
                accessibilityRole="button"
                accessibilityLabel={`Review task: ${task.title}`}
              >
                <View style={styles.reviewContent}>
                  <Text style={[styles.reviewTitle, { color: colors.text }]} numberOfLines={1}>
                    {task.title}
                  </Text>
                  {task.subject && (
                    <Text style={[styles.reviewSubject, { color: colors.primary }]}>{task.subject}</Text>
                  )}
                </View>
                <IconChevron direction="right" size={16} color={colors.primary} accessibilityLabel="View review" />
              </AnimatedPressable>
            ))}
            {dueReviews.length > 3 && (
              <Text style={[styles.moreText, { color: colors.primary }]}>
                +{dueReviews.length - 3} more
              </Text>
            )}
          </View>
        </FadeSlideIn>
      )}

      {feedback && (
        <FadeSlideIn index={3}>
          <View style={[styles.section, { backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Weekly Summary</Text>
            <View style={styles.feedbackRow}>
              <View style={styles.feedbackItem}>
                <Text style={[styles.feedbackValue, { color: colors.success }]}>{feedback.tasksCompleted}</Text>
                <Text style={[styles.feedbackLabel, { color: colors.textSecondary }]}>Completed</Text>
              </View>
              <View style={styles.feedbackItem}>
                <Text style={[styles.feedbackValue, { color: colors.warning }]}>{feedback.tasksPending}</Text>
                <Text style={[styles.feedbackLabel, { color: colors.textSecondary }]}>Pending</Text>
              </View>
              <View style={styles.feedbackItem}>
                <Text style={[styles.feedbackValue, { color: colors.error }]}>{feedback.tasksOverdue}</Text>
                <Text style={[styles.feedbackLabel, { color: colors.textSecondary }]}>Overdue</Text>
              </View>
              <View style={styles.feedbackItem}>
                <Text style={[styles.feedbackValue, { color: colors.primary }]}>{feedback.studyHours}h</Text>
                <Text style={[styles.feedbackLabel, { color: colors.textSecondary }]}>Study</Text>
              </View>
            </View>
          </View>
        </FadeSlideIn>
      )}

      {recommendations.length > 0 && (
        <FadeSlideIn index={4}>
          <View style={[styles.section, { backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Recommendations</Text>
            {recommendations.slice(0, 3).map((rec, index) => (
              <View key={index} style={[styles.recItem, { borderBottomColor: colors.border }]}>
                <Text style={[styles.recBullet, { color: colors.primary }]}>•</Text>
                <Text style={[styles.recText, { color: colors.textSecondary }]}>{rec}</Text>
              </View>
            ))}
          </View>
        </FadeSlideIn>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  page: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    paddingBottom: 24,
  },
  loading: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 60,
  },
  empty: {
    alignItems: 'center',
    paddingTop: 60,
    paddingHorizontal: 40,
    gap: 12,
  },
  emptyIcon: {
    fontSize: 48,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  dailyActions: { flexDirection: 'row', marginHorizontal: 16, gap: 8, marginBottom: 20 },
  dailyAction: { minHeight: 48, padding: 10, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  statsRow: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 20,
    paddingVertical: 16,
    borderWidth: 1,
    borderRadius: 14,
  },
  statCard: {
    flex: 1,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 4,
  },
  statDivider: {
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  statValue: {
    fontSize: 24,
    fontWeight: '700',
  },
  statLabel: {
    textAlign: 'center',
    fontSize: 12,
  },
  section: {
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    ...typography.heading,
    fontSize: 22,
  },
  reviewItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  reviewContent: {
    flex: 1,
    gap: 4,
  },
  reviewTitle: {
    fontSize: 14,
    fontWeight: '500',
  },
  reviewSubject: {
    fontSize: 12,
  },
  reviewArrow: {
    fontSize: 16,
    fontWeight: '500',
  },
  moreText: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
  },
  feedbackRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  feedbackItem: {
    alignItems: 'center',
    gap: 4,
  },
  feedbackValue: {
    fontSize: 20,
    fontWeight: '700',
  },
  feedbackLabel: {
    fontSize: 11,
  },
  recItem: {
    flexDirection: 'row',
    paddingBottom: 8,
    borderBottomWidth: 1,
    gap: 8,
  },
  recBullet: {
    fontSize: 16,
    fontWeight: '700',
  },
  recText: {
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
});
