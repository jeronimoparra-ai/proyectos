import { useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../hooks/useTheme';
import { completeRecovery, dismissRecovery, usePasswordRecovery } from '../../store/usePasswordRecovery';

export function ResetPasswordModal() {
  const { colors } = useTheme();
  const { phase, message } = usePasswordRecovery();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const form = phase === 'ready' || phase === 'saving';
  const busy = phase === 'checking' || phase === 'saving';

  return (
    <Modal visible animationType="slide" onRequestClose={dismissRecovery}>
      <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]}>
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
              {phase === 'done' ? 'Password updated' : 'Reset password'}
            </Text>
            {phase === 'checking' && <Text style={{ color: colors.text }}>Checking your reset link…</Text>}
            {phase === 'done' && <Text style={{ color: colors.text }}>You can now sign in with your new password.</Text>}
            {form && (
              <>
                <TextInput
                  accessibilityLabel="New password" placeholder="New password (at least 8 characters)"
                  secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="new-password"
                  value={password} onChangeText={setPassword} editable={!busy}
                  placeholderTextColor={colors.textSecondary} style={[styles.input, { color: colors.text, borderColor: colors.border }]}
                />
                <TextInput
                  accessibilityLabel="Confirm new password" placeholder="Confirm new password"
                  secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="new-password"
                  value={confirmation} onChangeText={setConfirmation} editable={!busy}
                  placeholderTextColor={colors.textSecondary} style={[styles.input, { color: colors.text, borderColor: colors.border }]}
                />
              </>
            )}
            {!!message && <Text accessibilityRole="alert" style={{ color: colors.text }}>{message}</Text>}
            {busy && <ActivityIndicator accessibilityLabel="Please wait" color={colors.primary} />}
            {phase === 'ready' && (
              <TouchableOpacity accessibilityRole="button" style={[styles.button, { backgroundColor: colors.primary }]}
                onPress={() => { void completeRecovery(password, confirmation); }}>
                <Text style={styles.buttonText}>Update password</Text>
              </TouchableOpacity>
            )}
            {!busy && (
              <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={dismissRecovery}>
                <Text style={{ color: colors.primary }}>{form ? 'Cancel' : 'Close'}</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 16 },
  title: { fontSize: 30, fontWeight: '700' },
  input: { height: 50, borderWidth: 1, borderRadius: 8, paddingHorizontal: 14 },
  button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
