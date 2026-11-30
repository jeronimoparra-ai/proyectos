import { Image, StyleSheet, Text, View } from 'react-native';
import { typography } from '../theme';
import { useTheme } from '../hooks/useTheme';

export function NotebookCover({ title, caption }: { title: string; caption: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.cover, { backgroundColor: colors.cover }]}>
      <View accessible={false} style={styles.ribbon} />
      <View style={styles.binding} />
      <View style={styles.topRow}>
        <Text style={styles.caption}>{caption}</Text>
        <Image
          accessible={false}
          resizeMode="contain"
          style={styles.mark}
          source={require('../../assets/android-icon-foreground.png')}
        />
      </View>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      <View style={styles.pageEdges} />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    borderRadius: 18,
    borderTopLeftRadius: 5,
    borderBottomLeftRadius: 5,
    overflow: 'hidden',
    paddingLeft: 28,
    paddingRight: 18,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 4,
  },
  ribbon: {
    position: 'absolute', right: 30, top: 0, width: 10, height: 18,
    backgroundColor: '#C6A5DF', borderBottomLeftRadius: 5, borderBottomRightRadius: 5,
  },
  binding: {
    position: 'absolute', top: 0, left: 7, bottom: 0,
    width: 3, backgroundColor: 'rgba(255,255,255,0.18)',
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  mark: { width: 66, height: 66 },
  caption: { flex: 1, fontSize: 14, color: '#EAE0FF' },
  title: { ...typography.heading, fontSize: 40, color: '#FFFFFF' },
  pageEdges: {
    position: 'absolute', right: 18, left: 28, bottom: 8, height: 4,
    borderColor: '#9679AF', borderTopWidth: 1, borderBottomWidth: 1,
  },
});
