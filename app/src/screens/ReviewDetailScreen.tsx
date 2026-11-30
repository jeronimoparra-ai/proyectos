import { uuid } from 'expo-modules-core';
import { typography } from '../theme';
import { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useTheme } from '../hooks';
import { useReviewStore } from '../store/useReviewStore';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'ReviewDetail'>;

const QUALITY_OPTIONS = [
  { value: 0, label: 'Complete blackout', color: '#FF3B30' },
  { value: 1, label: 'Incorrect, remembered', color: '#FF9500' },
  { value: 2, label: 'Incorrect, seemed easy', color: '#FFCC00' },
  { value: 3, label: 'Correct with difficulty', color: '#34C759' },
  { value: 4, label: 'Correct with hesitation', color: '#007AFF' },
  { value: 5, label: 'Perfect recall', color: '#5856D6' },
];

export function ReviewDetailScreen({ navigation, route }: Props) {
  const { taskId } = route.params;
  const { colors, borderRadius, insets } = useTheme();
  const {
    dueReviews,
    reviewHistory,
    isLoading,
    isSubmitting,
    error,
    loadDueReviews,
    loadReviewHistory,
    submitReview,
  } = useReviewStore();
  const [selectedQuality, setSelectedQuality] = useState<number | null>(null);

  const [showNotes, setShowNotes] = useState(false);
  const startedAt = useRef(Date.now());
  const submissionKey = useRef<string | null>(null);
  const currentTask = dueReviews.find((t) => t.id === taskId);

  useEffect(() => {
    setShowNotes(false);
    startedAt.current = Date.now();
    submissionKey.current = null;
    loadDueReviews(20);
    loadReviewHistory(taskId);
  }, [taskId, loadDueReviews, loadReviewHistory]);

  const handleSubmit = async () => {
    if (selectedQuality === null) return;

    try {
      submissionKey.current ??= uuid.v4();
      await submitReview({
        academic_task_id: taskId,
        quality: selectedQuality,
        time_spent_seconds: Math.max(1, Math.round((Date.now() - startedAt.current) / 1000)),
        idempotency_key: submissionKey.current,
      });
      setSelectedQuality(null);
      await loadDueReviews(20);
      loadReviewHistory(taskId);
      const remaining = useReviewStore.getState().dueReviews.filter((t) => t.id !== taskId);
      if (remaining.length > 0) {
        navigation.replace('ReviewDetail', { taskId: remaining[0].id });
      } else {
        navigation.goBack();
      }
    } catch (error) {
      console.error('Error submitting review:', error);
      Alert.alert('Error', 'Failed to submit review. Please try again.');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 16 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Text style={[styles.backButton, { color: colors.primary }]}>← Back</Text>
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Review</Text>
        {!isLoading && currentTask && (
          <Text style={[styles.remaining, { color: colors.textTertiary }]}>
            {dueReviews.length} remaining
          </Text>
        )}
      </View>

      {isLoading ? (
        <View style={[styles.loading, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : !currentTask ? (
        <View style={[styles.loading, { backgroundColor: colors.background }]}>
          <Text style={[styles.backButton, { color: colors.text }]}>{error || 'No review available'}</Text>
          <TouchableOpacity
            style={[styles.submitButton, { backgroundColor: colors.button, width: 160, alignSelf: 'center', marginTop: 24 }]}
            onPress={() => loadDueReviews(20)}
            disabled={isSubmitting}
          >
            <Text style={styles.submitText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView style={[styles.container, { backgroundColor: colors.background }]}>
          <View style={styles.content}>
        <View style={[styles.taskCard, { backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
          {currentTask.subject && (
            <Text style={[styles.subject, { color: colors.primary }]}>{currentTask.subject}</Text>
          )}
          <Text style={[styles.title, { color: colors.text }]}>{currentTask.title}</Text>
          {currentTask.questions?.length ? (
            <View style={styles.practice}>
              <Text style={[styles.questionLabel, { color: colors.text }]}>
                {currentTask.questions[(currentTask.total_reviews ?? 0) % currentTask.questions.length]}
              </Text>
              <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showNotes }}
                style={[styles.reveal, { borderColor: colors.primary }]} onPress={() => setShowNotes(!showNotes)}>
                <Text style={{ color: colors.primary }}>{showNotes ? 'Hide study notes' : 'Show study notes'}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          {(!currentTask.questions?.length || showNotes) && currentTask.content && (
            <Text style={[styles.taskContent, { color: colors.textSecondary }]} numberOfLines={5}>
              {currentTask.content}
            </Text>
          )}
          {(!currentTask.questions?.length || showNotes) && currentTask.summary && (
            <View style={styles.summaryContainer}>
              <Text style={[styles.summaryLabel, { color: colors.textTertiary }]}>AI Summary:</Text>
              <Text style={[styles.summary, { color: colors.textSecondary }]} numberOfLines={5}>
                {currentTask.summary}
              </Text>
            </View>
          )}
          {(!currentTask.questions?.length || showNotes) && currentTask.key_ideas && currentTask.key_ideas.length > 0 && (
            <View style={styles.ideasContainer}>
              <Text style={[styles.ideasLabel, { color: colors.textTertiary }]}>Key Ideas:</Text>
              {currentTask.key_ideas.slice(0, 3).map((idea, index) => (
                <Text key={index} style={[styles.idea, { color: colors.textSecondary }]}>
                  • {idea}
                </Text>
              ))}
            </View>
          )}
        </View>

        <Text style={[styles.questionLabel, { color: colors.text }]}>
          How well did you remember this?
        </Text>

        <View style={styles.qualityContainer}>
          {QUALITY_OPTIONS.map((option) => (
            <TouchableOpacity
              accessibilityRole="radio"
              accessibilityState={{ checked: selectedQuality === option.value }}
              key={option.value}
              style={[
                styles.qualityOption,
                {
                  backgroundColor:
                    selectedQuality === option.value ? option.color + '20' : colors.surface,
                  borderColor: selectedQuality === option.value ? option.color : colors.border,
                  borderRadius: borderRadius.md,
                },
              ]}
              onPress={() => setSelectedQuality(option.value)}
            >
              <View style={[styles.qualityDot, { backgroundColor: option.color }]} />
              <Text
                style={[
                  styles.qualityLabel,
                  {
                    color: colors.text,
                  },
                ]}
              >
                {option.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity
          style={[
            styles.submitButton,
            {
              backgroundColor: selectedQuality !== null ? colors.button : colors.surfaceVariant,
              borderRadius: borderRadius.md,
            },
          ]}
          onPress={handleSubmit}
          disabled={selectedQuality === null || isSubmitting}
        >
          {isSubmitting ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text
              style={[
                styles.submitText,
                { color: selectedQuality !== null ? '#fff' : colors.textTertiary },
              ]}
            >
              Submit Review
            </Text>
          )}
        </TouchableOpacity>

        {reviewHistory.length > 0 && (
          <View style={styles.historySection}>
            <Text style={[styles.historyTitle, { color: colors.text }]}>Review History</Text>
            {reviewHistory.slice(0, 5).map((review) => (
              <View
                key={review.id}
                style={[styles.historyItem, { borderBottomColor: colors.border }]}
              >
                <View style={styles.historyRow}>
                  <Text style={[styles.historyQuality, { color: colors.text }]}>
                    Quality: {review.quality}/5
                  </Text>
                  <Text style={[styles.historyDate, { color: colors.textTertiary }]}>
                    {new Date(review.created_at).toLocaleDateString()}
                  </Text>
                </View>
                <Text style={[styles.historyInterval, { color: colors.textSecondary }]}>
                  Interval: {review.interval} days | Ease: {review.ease_factor}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    fontSize: 16,
    fontWeight: '500',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  remaining: {
    fontSize: 14,
  },
  content: {
    padding: 16,
    gap: 16,
  },
  taskCard: {
    padding: 16,
    gap: 12,
  },
  subject: {
    fontSize: 14,
    fontWeight: '500',
  },
  title: {
    ...typography.heading,
    fontSize: 22,
  },
  taskContent: {
    fontSize: 14,
    lineHeight: 22,
  },
  summaryContainer: {
    marginTop: 8,
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 4,
  },
  summary: {
    fontSize: 14,
    lineHeight: 20,
  },
  ideasContainer: {
    marginTop: 8,
  },
  ideasLabel: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 4,
  },
  idea: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4,
  },
  questionLabel: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  practice: { gap: 14, paddingVertical: 12 },
  reveal: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 18 },
  qualityContainer: {
    gap: 8,
  },
  qualityOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
    gap: 12,
  },
  qualityDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  qualityLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  submitButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: {
    fontSize: 16,
    fontWeight: '600',
  },
  historySection: {
    marginTop: 8,
  },
  historyTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 12,
  },
  historyItem: {
    paddingBottom: 12,
    borderBottomWidth: 1,
    marginBottom: 12,
  },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  historyQuality: {
    fontSize: 14,
    fontWeight: '500',
  },
  historyDate: {
    fontSize: 13,
  },
  historyInterval: {
    fontSize: 13,
  },
});
