import { StyleSheet, Text, View } from 'react-native';
import { typography } from '../theme';
import { useTheme } from '../hooks/useTheme';

export function NotebookCover({ title, caption }: { title: string; caption: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.cover, { backgroundColor: colors.cover }]}>
      <View style={styles.binding} />
      <View style={styles.bookmark} />
      <Text style={styles.caption}>{caption}</Text>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    borderRadius: 16,
    borderTopLeftRadius: 5,
    borderBottomLeftRadius: 5,
    overflow: 'hidden',
    paddingHorizontal: 28,
    paddingVertical: 24,
    gap: 18,
  },
  binding: {
    position: 'absolute', top: 0, left: 7, bottom: 0,
    width: 3, backgroundColor: 'rgba(255,255,255,0.18)',
  },
  bookmark: {
    position: 'absolute', top: 0, right: 22, height: 26, width: 12,
    backgroundColor: '#F4BD76', borderBottomRightRadius: 7,
  },
  caption: { fontSize: 14, color: '#EAE0FF', paddingRight: 20 },
  title: { ...typography.heading, fontSize: 38, color: '#FFFFFF' },
});
