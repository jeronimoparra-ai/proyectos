import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../hooks/useTheme';

const sections = {
  Tasks: { icon: 'checkbox-outline', ink: '#623F84', paper: '#E8D7F9' },
  Calendar: { icon: 'calendar-outline', ink: '#713B15', paper: '#FFD9B3' },
  Academic: { icon: 'school-outline', ink: '#245C54', paper: '#BEE7DB' },
  Settings: { icon: 'options-outline', ink: '#384F73', paper: '#CEDDF4' },
} as const;

export function SectionTitle({ section }: { section: keyof typeof sections }) {
  const { colors, typography } = useTheme();
  const { icon, ink, paper } = sections[section];
  return (
    <View style={styles.row}>
      <View style={[styles.tab, { backgroundColor: paper }]}>
        <Ionicons accessible={false} name={icon} size={21} color={ink} />
      </View>
      <Text accessibilityRole="header" style={[typography.heading, styles.title, { color: colors.text }]}>
        {section}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1 },
  tab: {
    width: 36, height: 40, alignItems: 'center', justifyContent: 'center',
    borderTopLeftRadius: 3, borderTopRightRadius: 12, borderBottomLeftRadius: 12,
  },
  title: { flexShrink: 1, fontSize: 32 },
});
