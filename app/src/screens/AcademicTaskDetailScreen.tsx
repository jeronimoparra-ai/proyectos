import { typography } from '../theme';
import { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  TextInput,
  Linking,
  ActivityIndicator,
} from 'react-native';
import { useTheme } from '../hooks';
import { academicTaskService } from '../services/academic';
import { useAcademicTaskStore } from '../store/useAcademicTaskStore';
import { AnimatedPressable } from '../components/AnimatedPressable';
import { FadeSlideIn } from '../components/FadeSlideIn';
import { ScreenSkeleton } from '../components/Skeleton';
import { IconChevron } from '../components/icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'AcademicTaskDetail'>;

export function AcademicTaskDetailScreen({ navigation, route }: Props) {
  const { taskId } = route.params;
  const { colors, borderRadius, insets } = useTheme();
  const {
    selectedTask,
    isLoading,
    error,
    isProcessing,
    isSearching,
    searchResults,
    loadTask,
    deleteTask,
    processWithAI,
    researchTopic,
    clearSearchResults,
    clearSelectedTask,
  } = useAcademicTaskStore();
  const [explaining, setExplaining] = useState(false);
  const [explanation, setExplanation] = useState('');
  const [researchQuery, setResearchQuery] = useState('');

  useEffect(() => {
    loadTask(taskId);
    return () => clearSelectedTask();
  }, [taskId, loadTask, clearSelectedTask]);

  const handleProcess = async () => {
    Alert.alert(
      'Process with AI',
      'Send your study material to the AI provider to generate a summary and five practice questions?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Process', onPress: () => processWithAI(taskId) },
      ]
    );
  };

  const handleResearch = async () => {
    const query = researchQuery.trim() || selectedTask?.title || '';
    if (!query) {
      Alert.alert('Error', 'Enter a topic to research');
      return;
    }
    await researchTopic(query, selectedTask?.subject ?? undefined);
  };

  const explain = async (concept: string) => {
    if (!selectedTask || explaining) return;
    setExplaining(true);
    setExplanation('');
    try {
      const context = selectedTask.content || selectedTask.summary || selectedTask.title;
      const result = await academicTaskService.explainConcept(concept, context);
      setExplanation(result.explanation);
    } catch (failure) {
      Alert.alert('Could not explain concept', (failure as Error).message);
    } finally {
      setExplaining(false);
    }
  };

  const handleOpenLink = (url: string) => {
    if (!/^https?:\/\//i.test(url)) return;
    void Linking.openURL(url).catch(() => Alert.alert('Could not open this link'));
  };

  const handleDelete = () => {
    Alert.alert('Delete', 'Are you sure you want to delete this academic task?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteTask(taskId);
            navigation.goBack();
          } catch (failure) {
            Alert.alert('Could not delete task', (failure as Error).message);
          }
        },
      },
    ]);
  };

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
      ) : selectedTask?.id !== taskId ? (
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

      <View style={styles.content}>
        {error && <Text accessibilityRole="alert" style={{ color: colors.error }}>{error}</Text>}
        <Text style={[styles.title, { color: colors.text }]}>{selectedTask.title}</Text>

        {selectedTask.subject && (
          <Text style={[styles.subject, { color: colors.primary }]}>{selectedTask.subject}</Text>
        )}

        {selectedTask.content && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Content</Text>
            <Text style={[styles.cardContent, { color: colors.textSecondary }]}>
              {selectedTask.content}
            </Text>
          </View>
        )}

        {selectedTask.summary && (
          <View style={[styles.card, { backgroundColor: colors.surfaceVariant, borderLeftColor: colors.primary, borderLeftWidth: 4, borderRadius: borderRadius.md }]}>
            <Text accessibilityRole="header" style={[typography.heading, { fontSize: 24, color: colors.text }]}>Study brief</Text>
            <Text style={[styles.cardContent, { color: colors.textSecondary }]}>
              {selectedTask.summary}
            </Text>
          </View>
        )}

        {selectedTask.key_ideas && selectedTask.key_ideas.length > 0 && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Key Ideas</Text>
            {selectedTask.key_ideas.map((idea, index) => (
              <View key={index} style={styles.listItem}>
                <Text style={[styles.listBullet, { color: colors.primary }]}>•</Text>
                <Text style={[styles.listText, { color: colors.textSecondary }]}>{idea}</Text>
              </View>
            ))}
          </View>
        )}

        {selectedTask.concepts && selectedTask.concepts.length > 0 && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Concepts</Text>
            <View style={styles.conceptsContainer}>
              {selectedTask.concepts.map((concept, index) => (
                <TouchableOpacity
                  key={index} disabled={explaining} onPress={() => void explain(concept)}
                  accessibilityRole="button" accessibilityLabel={'Explain ' + concept}
                  style={[styles.conceptChip, { backgroundColor: colors.primary + '20', borderRadius: borderRadius.full }]}
                >
                  <Text style={[styles.conceptText, { color: colors.primary }]}>{concept}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {explaining && <ActivityIndicator accessibilityLabel="Explaining concept" />}
            {!!explanation && <Text style={{ color: colors.text }}>{explanation}</Text>}
          </View>
        )}

        {selectedTask.questions && selectedTask.questions.length > 0 && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Review Questions</Text>
            {selectedTask.questions.map((question, index) => (
              <Text key={index} style={[styles.questionText, { color: colors.textSecondary }]}>
                {index + 1}. {question}
              </Text>
            ))}
          </View>
        )}

        <View style={[styles.card, { backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Web Research</Text>
          <View style={styles.researchRow}>
            <TextInput
              style={[styles.researchInput, {
                backgroundColor: colors.surfaceVariant,
                color: colors.text,
                borderColor: colors.border,
                borderRadius: borderRadius.md,
              }]}
              value={researchQuery}
              onChangeText={setResearchQuery}
              placeholder={selectedTask.title}
              placeholderTextColor={colors.textTertiary}
            />
            <TouchableOpacity
              style={[styles.researchBtn, { backgroundColor: colors.button, borderRadius: borderRadius.md }]}
              onPress={handleResearch}
              disabled={isSearching}
            >
              {isSearching ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.researchBtnText}>Search</Text>
              )}
            </TouchableOpacity>
          </View>

          {searchResults.length > 0 && (
            <View style={styles.searchResults}>
              {searchResults.map((result, index) => (
                <TouchableOpacity
                  key={index}
                  style={[styles.searchResult, { borderBottomColor: colors.border }]}
                  onPress={() => handleOpenLink(result.url)}
                >
                  <Text style={[styles.searchResultTitle, { color: colors.primary }]} numberOfLines={1}>
                    {result.title}
                  </Text>
                  <Text style={[styles.searchResultDesc, { color: colors.textSecondary }]} numberOfLines={2}>
                    {result.description}
                  </Text>
                  <Text style={[styles.searchResultUrl, { color: colors.textTertiary }]} numberOfLines={1}>
                    {result.url}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        {selectedTask.ai_processed_at && (
          <Text style={[styles.processedAt, { color: colors.textTertiary }]}>
            Last AI analysis: {new Date(selectedTask.ai_processed_at).toLocaleString()}
          </Text>
        )}

        <View style={styles.actions}>
          {!selectedTask.ai_processed_at && (
            <TouchableOpacity
              style={[styles.actionButton, { backgroundColor: colors.button, borderRadius: borderRadius.md }]}
              onPress={handleProcess}
              disabled={isProcessing}
            >
              {isProcessing ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.actionButtonText}>Process with AI</Text>
              )}
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: colors.errorLight, borderRadius: borderRadius.md }]}
            onPress={handleDelete}
          >
            <Text style={[styles.actionButtonText, { color: colors.error }]}>Delete</Text>
          </TouchableOpacity>
        </View>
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
    gap: 16,
  },
  title: {
    ...typography.heading,
    fontSize: 26,
  },
  subject: {
    fontSize: 16,
    fontWeight: '500',
  },
  card: {
    padding: 16,
    gap: 12,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  cardContent: {
    fontSize: 14,
    lineHeight: 22,
  },
  listItem: {
    flexDirection: 'row',
    gap: 8,
  },
  listBullet: {
    fontSize: 16,
    fontWeight: '700',
  },
  listText: {
    fontSize: 14,
    lineHeight: 20,
    flex: 1,
  },
  conceptsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  conceptChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  conceptText: {
    fontSize: 13,
    fontWeight: '500',
  },
  questionText: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
  researchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  researchInput: {
    flex: 1,
    height: 40,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  researchBtn: {
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  researchBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  searchResults: {
    gap: 8,
  },
  searchResult: {
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  searchResultTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 4,
  },
  searchResultDesc: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4,
  },
  searchResultUrl: {
    fontSize: 11,
  },
  processedAt: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  actionButton: {
    flex: 1,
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
