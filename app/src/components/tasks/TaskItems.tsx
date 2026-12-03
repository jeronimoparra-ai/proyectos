import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { taskItems } from '../../services/task-items';
import { useAuthStore } from '../../store/useAuthStore';
import { useTaskStore } from '../../store/useTaskStore';
import type { Task } from '../../types';
import { DateInput } from '../DateInput';

export function TaskItems({ task }: { task: Task }) {
  const { colors } = useTheme();
  const [title, setTitle] = useState('');
  const [day, setDay] = useState<Date | null>(null);
  const [time, setTime] = useState<Date | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function current() {
    return mounted.current && useAuthStore.getState().user?.id === task.user_id
      && useTaskStore.getState().selectedTask?.id === task.id;
  }

  async function run(action: () => Promise<(selected: Task) => Partial<Task>>, onSaved?: () => void) {
    if (locked.current || !current()) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const update = await action();
      if (!current()) return;
      useTaskStore.setState(({ selectedTask }) => selectedTask
        ? { selectedTask: { ...selectedTask, ...update(selectedTask) } }
        : {});
      onSaved?.();
    } catch (cause) {
      if (current()) setError(cause instanceof Error ? cause.message : 'Could not update the task.');
    } finally {
      locked.current = false;
      if (current()) setBusy(false);
    }
  }

  function button(label: string, onPress: () => void, disabled = false, accessibleLabel = label) {
    return <TouchableOpacity accessibilityRole="button" accessibilityLabel={accessibleLabel}
      accessibilityState={{ disabled: busy || disabled }} disabled={busy || disabled} onPress={onPress} style={styles.button}>
      <Text style={{ color: busy || disabled ? colors.textSecondary : colors.primary }}>{label}</Text>
    </TouchableOpacity>;
  }
  const subtasks = [...(task.subtasks ?? [])].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  const reminders = [...(task.reminders ?? [])].filter(item => !item.is_sent).sort((a, b) => Date.parse(a.remind_at) - Date.parse(b.remind_at));
  return <View style={[styles.section, { backgroundColor: colors.surface }]}>
    <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Subtasks</Text>
    {subtasks.map(item => <View key={item.id} style={styles.row}>
      <TouchableOpacity accessibilityRole="checkbox" accessibilityLabel={item.title}
        accessibilityState={{ checked: item.is_completed, disabled: busy }} disabled={busy}
        style={[styles.button, styles.flex]} onPress={() => void run(async () => {
          const saved = await taskItems.toggle(task.user_id, task.id, item);
          return selected => ({ subtasks: selected.subtasks?.map(row => row.id === saved.id ? saved : row) });
        })}>
        <Text style={{ color: colors.text }}>{item.is_completed ? '☑' : '☐'} {item.title}</Text>
      </TouchableOpacity>
      {button('Remove', () => Alert.alert('Remove subtask?', item.title, [
        { text: 'Keep', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => void run(async () => {
          await taskItems.remove(task.user_id, task.id, item.id);
          return selected => ({ subtasks: selected.subtasks?.filter(row => row.id !== item.id) });
        }) },
      ]), false, 'Remove ' + item.title)}
    </View>)}
    <TextInput accessibilityLabel="New subtask title" placeholder="New subtask" maxLength={255}
      placeholderTextColor={colors.textSecondary} editable={!busy} style={[styles.input, { color: colors.text, borderColor: colors.border }]}
      value={title} onChangeText={setTitle} />
    {button('Add subtask', () => void run(async () => {
      const item = await taskItems.add(task.user_id, task.id, title);
      return selected => ({ subtasks: [...(selected.subtasks ?? []), item] });
    }, () => setTitle('')), !title.trim())}
    <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Reminders</Text>
    {reminders.map(item => <View key={item.id} style={styles.row}>
      <Text style={[styles.flex, { color: colors.text }]}>{new Date(item.remind_at).toLocaleString()}</Text>
      {button('Cancel reminder', () => void run(async () => {
        await taskItems.cancel(task.user_id, item.id);
        return selected => ({ reminders: selected.reminders?.filter(row => row.id !== item.id) });
      }), false, 'Cancel reminder for ' + new Date(item.remind_at).toLocaleString())}
    </View>)}
    <DateInput label="Reminder date" value={day} onChange={setDay} minimumDate={new Date()} />
    <DateInput label="Reminder time" value={time} onChange={setTime} mode="time" />
    {button('Schedule reminder', () => void run(async () => {
      const item = await taskItems.schedule(task.user_id, task.id, day, time);
      return selected => ({ reminders: [...(selected.reminders ?? []), item] });
    }, () => { setDay(null); setTime(null); }), !day || !time)}
    {busy && <ActivityIndicator accessibilityLabel="Saving changes" color={colors.primary} />}
    {!!error && <Text accessibilityRole="alert" style={{ color: colors.error }}>{error}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: 8, padding: 16, borderRadius: 12 },
  heading: { fontSize: 17, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
  flex: { flex: 1 },
  input: { minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderRadius: 8 },
});
