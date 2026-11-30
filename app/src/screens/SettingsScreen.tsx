import { SectionTitle } from '../components/SectionTitle';
import { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useAuthStore, useAppStore, clearAllUserStores } from '../store';
import { supabase } from '../services/supabase';
import { notificationService } from '../services/notification';
import { apiClient } from '../services/api';
import { GoogleCalendarSection } from '../components/calendar/GoogleCalendarSection';
import { AnimatedPressable } from '../components/AnimatedPressable';
import { FadeSlideIn } from '../components/FadeSlideIn';
import { IconBell } from '../components/icons';
import { DeviceCalendarSection } from '../components/calendar/DeviceCalendarSection';
import type { ColorScheme } from '../types';

const THEME_OPTIONS: { label: string; value: ColorScheme }[] = [
  { label: 'System', value: 'system' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
];

export function SettingsScreen() {
  const { colors, borderRadius, insets } = useTheme();
  const { user, signOut } = useAuthStore();
  const { colorScheme, setColorScheme } = useAppStore();
  const [displayName, setDisplayName] = useState(user?.display_name ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [unreadCount, setUnreadCount] = useState<number | null>(null);

  useEffect(() => {
    notificationService
      .getUnreadCount()
      .then(setUnreadCount)
      .catch((err) => {
        console.warn('[SettingsScreen] Failed to load unread count:', err);
      });
  }, []);

  const handleSaveName = async () => {
    if (!displayName.trim()) {
      Alert.alert('Error', 'Name cannot be empty');
      return;
    }
    if (!supabase) {
      Alert.alert('Error', 'Authentication service is not configured');
      return;
    }
    setIsSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({
        data: { display_name: displayName.trim() },
      });
      if (error) throw error;
      setIsEditingName(false);
      Alert.alert('Success', 'Profile updated');
    } catch (error) {
      Alert.alert('Error', (error as Error).message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          // 1. Cancelar peticiones de red pendientes del usuario saliente
          apiClient.abortAll();

          // 2. Desvinculación idempotente del dispositivo ANTES de invalidar la sesión
          try {
            await notificationService.unbindCurrentDevice();
          } catch (err) {
            console.warn('[SettingsScreen] Failed to unbind push token before signOut:', err);
          }

          // 3. Invalidar la sesión en Supabase
          if (supabase) {
            try {
              const { error } = await supabase.auth.signOut({ scope: 'local' });
              if (error) throw error;
            } catch (err) {
              Alert.alert('Still signed in', 'Reconnect and try signing out again.');
              return;
            }
          }

          // 4. Limpiar stores Zustand y estado de usuario
          clearAllUserStores();
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={{ paddingTop: insets.top + 16 }}
    >
      <View style={styles.heading}>
        <SectionTitle section="Settings" />
      </View>

      <View style={[styles.section, { backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Profile</Text>

        <View style={[styles.field, { borderBottomColor: colors.border }]}>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Email</Text>
          <Text style={[styles.fieldValue, { color: colors.text }]}>{user?.email ?? '—'}</Text>
        </View>

        <View style={styles.fieldRow}>
          <View style={[styles.field, { flex: 1, borderBottomWidth: 0 }]}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Name</Text>
            {isEditingName ? (
              <TextInput
                style={[styles.nameInput, { color: colors.text, borderColor: colors.border, borderRadius: borderRadius.md }]}
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Enter your name"
                placeholderTextColor={colors.textTertiary}
                autoFocus
              />
            ) : (
              <Text style={[styles.fieldValue, { color: colors.text }]}>
                {user?.display_name ?? 'Not set'}
              </Text>
            )}
          </View>
          <AnimatedPressable
            style={[styles.editButton, { backgroundColor: colors.button, borderRadius: borderRadius.md }]}
            onPress={() => {
              if (isEditingName) {
                handleSaveName();
              } else {
                setIsEditingName(true);
              }
            }}
            disabled={isSaving}
            accessibilityRole="button"
            accessibilityLabel={isEditingName ? 'Save profile name' : 'Edit profile name'}
          >
            {isSaving ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.editButtonText}>{isEditingName ? 'Save' : 'Edit'}</Text>
            )}
          </AnimatedPressable>
        </View>
      </View>

      <View style={[styles.section, { backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Appearance</Text>
        <View style={styles.themeRow}>
          {THEME_OPTIONS.map((option) => (
            <AnimatedPressable
              key={option.value}
              containerStyle={{ flex: 1 }}
              style={[
                styles.themeOption,
                {
                  backgroundColor: colorScheme === option.value ? colors.button : colors.surfaceVariant,
                  borderRadius: borderRadius.md,
                },
              ]}
              onPress={() => setColorScheme(option.value)}
              accessibilityRole="button"
              accessibilityLabel={`Select ${option.label} theme`}
            >
              <Text
                style={[
                  styles.themeOptionText,
                  { color: colorScheme === option.value ? '#fff' : colors.textSecondary },
                ]}
              >
                {option.label}
              </Text>
            </AnimatedPressable>
          ))}
        </View>
      </View>

      <View style={[styles.section, { backgroundColor: colors.surface, borderRadius: borderRadius.lg }]}>
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Notifications</Text>
        <View style={styles.notificationRow}>
          <IconBell size={20} color={colors.textSecondary} />
          <Text style={[styles.fieldValue, { color: colors.text, flex: 1 }]}>
            {unreadCount !== null ? `${unreadCount} unread` : 'Loading...'}
          </Text>
          <View style={[styles.badge, { backgroundColor: colors.button }]}>
            <Text style={styles.badgeText}>{unreadCount ?? 0}</Text>
          </View>
        </View>
        <Text style={[styles.hint, { color: colors.textTertiary }]}>
          In-app reminders are enabled. Push delivery needs Firebase configuration.
        </Text>
      </View>

      <DeviceCalendarSection />

      <GoogleCalendarSection />

      <AnimatedPressable
        style={[styles.signOutButton, { borderColor: colors.error, borderRadius: borderRadius.md }]}
        onPress={handleSignOut}
        accessibilityRole="button"
        accessibilityLabel="Sign out"
      >
        <Text style={[styles.signOutText, { color: colors.error }]}>Sign Out</Text>
      </AnimatedPressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  heading: {
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  section: {
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  field: {
    gap: 4,
    paddingBottom: 12,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  fieldLabel: {
    fontSize: 13,
  },
  fieldValue: {
    fontSize: 16,
    fontWeight: '500',
  },
  nameInput: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 16,
  },
  editButton: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    minWidth: 60,
    alignItems: 'center',
  },
  editButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  themeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  themeOption: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  themeOptionText: {
    fontSize: 14,
    fontWeight: '500',
  },
  signOutButton: {
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 40,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1,
  },
  signOutText: {
    fontSize: 16,
    fontWeight: '600',
  },
  notificationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    minWidth: 32,
    alignItems: 'center',
  },
  badgeText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
  hint: {
    fontSize: 13,
    marginTop: 4,
  },
});
