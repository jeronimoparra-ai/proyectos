import { taskDeadline } from '../utils/task-date';
import { typography } from '../theme';
import { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
} from 'react-native';
import { useTheme } from '../hooks';
import { useTaskStore } from '../store/useTaskStore';
import { Countdown } from '../components/tasks/Countdown';
import { AnimatedPressable } from '../components/AnimatedPressable';
import { FadeSlideIn } from '../components/FadeSlideIn';
import { ScreenSkeleton } from '../components/Skeleton';
import { IconChevron } from '../components/icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'TaskDetail'>;

const priorityColors: Record<string, string> = {
  low: '#10B981',
  medium: '#F59E0B',
  high: '#F97316',
  urgent: '#EF4444',
};

const statusLabels: Record<string, string> = {
  pending: 'Pending',
  in_progress: 'In Progress',
  completed: 'Completed',
  postponed: 'Postponed',
  cancelled: 'Cancelled',
};

export function TaskDetailScreen({ navigation, route }: Props) {
  const { taskId } = route.params;
  const { colors, borderRadius, insets } = useTheme();
  const { selectedTask, isLoading, error, loadTask, updateTask, deleteTask, clearSelectedTask } = useTaskStore();

  useEffect(() => {
    loadTask(taskId);
    return () => clearSelectedTask();
  }, [taskId, loadTask, clearSelectedTask]);

  const handleStatusChange = async (status: 'pending' | 'in_progress' | 'completed') => {
    await updateTask(taskId, { status });
  };

  const handleDelete = () => {
    Alert.alert('Delete Task', 'Are you sure you want to delete this task?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteTask(taskId);
          navigation.goBack();
        },
      },
    ]);
  };

  const handleEdit = () => {
    navigation.navigate('TaskForm', { taskId });
  };

  const hasDeadline = selectedTask ? selectedTask.due_date && selectedTask.status !== 'completed' : false;
  const isOverdue = selectedTask ? selectedTask.due_date && taskDeadline(selectedTask.due_date, selectedTask.due_time) < new Date() && selectedTask.status !== 'completed' : false;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <FadeSlideIn index={0}>
        <View style={[styles.header, { paddingTop: insets.top + 16 }]}>
          <AnimatedPressable
            style={styles.backRow}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <IconChevron direction="left" size={18} color={colors.primary} />
            <Text style={[styles.backButton, { color: colors.primary }]}>Back</Text>
          </AnimatedPressable>
        </View>
      </FadeSlideIn>

      {isLoading ? (
        <ScreenSkeleton count={2} />
      ) : !selectedTask ? (
        <View style={[styles.loading, { backgroundColor: colors.background }]}>
          <Text style={[styles.backButton, { color: colors.text }]}>{error || 'Failed to load task'}</Text>
          <AnimatedPressable
            style={[styles.actionButton, { backgroundColor: colors.button, width: 140, alignSelf: 'center', marginTop: 16 }]}
            onPress={() => loadTask(taskId)}
            accessibilityRole="button"
            accessibilityLabel="Retry loading task"
          >
            <Text style={styles.actionButtonText}>Retry</Text>
          </AnimatedPressable>
        </View>
      ) : (
        <ScrollView style={[styles.container, { backgroundColor: colors.background }]}>
          <FadeSlideIn index={1}>
            <View style={styles.content}>
              <View style={styles.titleRow}>
                <Text style={[styles.title, { color: colors.text }]}>{selectedTask.title}</Text>
                <View style={[styles.priorityBadge, { backgroundColor: priorityColors[selectedTask.priority] + '20' }]}>
                  <Text style={[styles.priorityText, { color: priorityColors[selectedTask.priority] }]}>
                    {selectedTask.priority}
                  </Text>
                </View>
              </View>

              {selectedTask.description && (
                <Text style={[styles.description, { color: colors.textSecondary }]}>
                  {selectedTask.description}
                </Text>
              )}

              {hasDeadline && (
                <View style={[styles.countdownCard, { backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
                  <Text style={[styles.countdownLabel, { color: colors.textSecondary }]}>
                    {isOverdue ? 'Overdue by' : 'Time remaining'}
                  </Text>
                  <Countdown
                    targetDate={selectedTask.due_date!}
                    targetTime={selectedTask.due_time ?? undefined}
                  />
                  {selectedTask.due_time && (
                    <Text style={[styles.deadlineTime, { color: colors.textTertiary }]}>
                      Due: {selectedTask.due_date} at {selectedTask.due_time}
                    </Text>
                  )}
                </View>
              )}

              <View style={[styles.infoCard, { backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
                <View style={styles.infoRow}>
                  <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Status</Text>
                  <Text style={[styles.infoValue, { color: colors.text }]}>{statusLabels[selectedTask.status]}</Text>
                </View>
                {selectedTask.categories && (
                  <View style={styles.infoRow}>
                    <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Category</Text>
                    <Text style={[styles.infoValue, { color: colors.text }]}>{selectedTask.categories.name}</Text>
                  </View>
                )}
                {selectedTask.estimated_minutes && (
                  <View style={styles.infoRow}>
                    <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Estimated</Text>
                    <Text style={[styles.infoValue, { color: colors.text }]}>{selectedTask.estimated_minutes} min</Text>
                  </View>
                )}
              </View>

              <View style={styles.actions}>
                {selectedTask.status !== 'completed' && (
                  <>
                    <AnimatedPressable
                      style={[styles.actionButton, { backgroundColor: colors.button, borderRadius: borderRadius.md }]}
                      onPress={() => handleStatusChange('in_progress')}
                      accessibilityRole="button"
                      accessibilityLabel="Start task"
                    >
                      <Text style={styles.actionButtonText}>Start</Text>
                    </AnimatedPressable>
                    <AnimatedPressable
                      style={[styles.actionButton, { backgroundColor: colors.success, borderRadius: borderRadius.md }]}
                      onPress={() => handleStatusChange('completed')}
                      accessibilityRole="button"
                      accessibilityLabel="Complete task"
                    >
                      <Text style={styles.actionButtonText}>Complete</Text>
                    </AnimatedPressable>
                  </>
                )}
                <AnimatedPressable
                  style={[styles.actionButton, { backgroundColor: colors.surfaceVariant, borderRadius: borderRadius.md }]}
                  onPress={handleEdit}
                  accessibilityRole="button"
                  accessibilityLabel="Edit task"
                >
                  <Text style={[styles.actionButtonText, { color: colors.text }]}>Edit</Text>
                </AnimatedPressable>
                <AnimatedPressable
                  style={[styles.actionButton, { backgroundColor: colors.errorLight, borderRadius: borderRadius.md }]}
                  onPress={handleDelete}
                  accessibilityRole="button"
                  accessibilityLabel="Delete task"
                >
                  <Text style={[styles.actionButtonText, { color: colors.error }]}>Delete</Text>
                </AnimatedPressable>
              </View>
            </View>
          </FadeSlideIn>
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
    paddingBottom: 8,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  backButton: {
    fontSize: 16,
    fontWeight: '500',
  },
  content: {
    padding: 16,
    gap: 20,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  title: {
    ...typography.heading,
    fontSize: 26,
    flex: 1,
  },
  priorityBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  priorityText: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  description: {
    fontSize: 16,
    lineHeight: 24,
  },
  countdownCard: {
    padding: 20,
    alignItems: 'center',
    gap: 12,
  },
  countdownLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  deadlineTime: {
    fontSize: 12,
  },
  infoCard: {
    padding: 16,
    gap: 12,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  infoLabel: {
    fontSize: 14,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '500',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  actionButton: {
    flex: 1,
    minWidth: 100,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
});
