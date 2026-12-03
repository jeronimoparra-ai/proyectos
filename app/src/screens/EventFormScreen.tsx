import { typography } from '../theme';
import { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Switch,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useTheme } from '../hooks';
import { useEventStore } from '../store/useEventStore';
import { eventFormDates, eventInterval } from '../utils/event-form-dates';
import { DateInput } from '../components/DateInput';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'EventForm'>;

export function EventFormScreen({ navigation, route }: Props) {
  const { eventId } = route.params ?? {};
  const { colors, borderRadius, insets } = useTheme();
  const { selectedEvent, loadEvent, createEvent, updateEvent, clearSelectedEvent } = useEventStore();
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [startTime, setStartTime] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [endTime, setEndTime] = useState<Date | null>(null);
  const [allDay, setAllDay] = useState(false);
  const [location, setLocation] = useState('');

  useEffect(() => {
    if (eventId) {
      setIsLoading(true);
      loadEvent(eventId).finally(() => setIsLoading(false));
    }
    return () => clearSelectedEvent();
  }, [eventId, loadEvent, clearSelectedEvent]);

  useEffect(() => {
    if (selectedEvent && selectedEvent.id === eventId) {
      setTitle(selectedEvent.title);
      setDescription(selectedEvent.description ?? '');
      setAllDay(selectedEvent.all_day);
      setLocation(selectedEvent.location ?? '');

      const dates = eventFormDates(selectedEvent);
      setStartDate(dates.startDate);
      setStartTime(dates.startTime);
      setEndDate(dates.endDate);
      setEndTime(dates.endTime);
    }
  }, [selectedEvent, eventId]);

  const handleSave = async () => {
    if (!title.trim()) {
      Alert.alert('Error', 'Title is required');
      return;
    }
    if (!startDate) {
      Alert.alert('Error', 'Start date is required');
      return;
    }

    setIsSaving(true);
    try {
      const data = {
        title: title.trim(),
        description: description.trim() || undefined,
        location: location.trim() || undefined,
        all_day: allDay,
        ...eventInterval(startDate, startTime, endDate, endTime, allDay),
      };
      if (eventId) await updateEvent(eventId, data);
      else await createEvent(data);
      navigation.goBack();
    } catch (error) {
      Alert.alert('Error', (error as Error).message);
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (eventId && (selectedEvent?.id !== eventId || selectedEvent.source === 'google')) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <Text style={{ color: colors.text }}>
          {selectedEvent?.id === eventId ? 'Manage this event in Google Calendar.' : 'Event details are unavailable.'}
        </Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => navigation.goBack()}>
          <Text style={[styles.backButton, { color: colors.primary }]}>Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ScrollView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 16 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Text style={[styles.backButton, { color: colors.primary }]}>← Back</Text>
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>
          {eventId ? 'Edit Event' : 'New Event'}
        </Text>
      </View>

      <View style={styles.form}>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Title *</Text>
          <TextInput
            style={[styles.input, {
              backgroundColor: colors.surfaceVariant,
              color: colors.text,
              borderColor: colors.border,
              borderRadius: borderRadius.md,
            }]}
            value={title}
            onChangeText={setTitle}
            placeholder="Event title"
            placeholderTextColor={colors.textTertiary}
          />
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Description</Text>
          <TextInput
            style={[styles.textArea, {
              backgroundColor: colors.surfaceVariant,
              color: colors.text,
              borderColor: colors.border,
              borderRadius: borderRadius.md,
            }]}
            value={description}
            onChangeText={setDescription}
            placeholder="Add description..."
            placeholderTextColor={colors.textTertiary}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>All Day</Text>
          <Switch
            value={allDay}
            onValueChange={setAllDay}
            trackColor={{ false: colors.border, true: colors.primary + '80' }}
            thumbColor={allDay ? colors.primary : colors.surfaceVariant}
          />
        </View>

        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <DateInput
              label="Start Date *"
              value={startDate}
              onChange={setStartDate}
              mode="date"
              placeholder="Select date"
            />
          </View>
          {!allDay && (
            <View style={{ flex: 1 }}>
              <DateInput
                label="Start Time"
                value={startTime}
                onChange={setStartTime}
                mode="time"
                placeholder="Select time"
              />
            </View>
          )}
        </View>

        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <DateInput
              label="End Date"
              value={endDate}
              onChange={setEndDate}
              mode="date"
              placeholder="Select date"
              minimumDate={startDate ?? undefined}
            />
          </View>
          {!allDay && (
            <View style={{ flex: 1 }}>
              <DateInput
                label="End Time"
                value={endTime}
                onChange={setEndTime}
                mode="time"
                placeholder="Select time"
              />
            </View>
          )}
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Location</Text>
          <TextInput
            style={[styles.input, {
              backgroundColor: colors.surfaceVariant,
              color: colors.text,
              borderColor: colors.border,
              borderRadius: borderRadius.md,
            }]}
            value={location}
            onChangeText={setLocation}
            placeholder="Add location..."
            placeholderTextColor={colors.textTertiary}
          />
        </View>

        <TouchableOpacity
          style={[styles.saveButton, { backgroundColor: colors.button, borderRadius: borderRadius.md }]}
          onPress={handleSave}
          disabled={isSaving}
        >
          {isSaving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.saveButtonText}>{eventId ? 'Update Event' : 'Create Event'}</Text>
          )}
        </TouchableOpacity>
      </View>
    </ScrollView>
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
  },
  backButton: {
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 16,
  },
  title: {
    ...typography.heading,
    fontSize: 30,
  },
  form: {
    padding: 16,
    gap: 20,
  },
  field: {
    gap: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: '500',
  },
  input: {
    height: 48,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 16,
  },
  textArea: {
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    minHeight: 80,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  saveButton: {
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  saveButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
