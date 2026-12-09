import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  StyleSheet,
  Modal,
  TouchableOpacity,
  FlatList,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Layers, Search, X } from 'lucide-react-native';
import { Text, TextInput } from '../../components';
import { theme } from '../../theme';
import { useLanguage } from '../../context/LanguageContext';
import { toGujaratiNumerals } from '../../i18n/translations';

export interface CategoryStockItem {
  name: string;
  value: number;
}

type SortOption = 'highest' | 'lowest' | 'az';

interface Props {
  visible: boolean;
  categories: CategoryStockItem[];
  onClose: () => void;
}

const CategoryStockModal: React.FC<Props> = ({ visible, categories, onClose }) => {
  const { language, t } = useLanguage();
  const insets = useSafeAreaInsets();

  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('highest');

  useEffect(() => {
    if (visible) {
      setSearchQuery('');
    }
  }, [visible]);

  const formatNum = (val: number | string) => {
    const str = typeof val === 'number' ? val.toLocaleString() : val;
    return language === 'gu' ? toGujaratiNumerals(str) : str;
  };

  const { totalStock, maxStock, processedCategories } = useMemo(() => {
    const total = categories.reduce((sum, item) => sum + item.value, 0);
    const max = categories.reduce((m, item) => Math.max(m, item.value), 0);

    const query = searchQuery.trim().toLowerCase();
    const filtered = query
      ? categories.filter((c) => c.name.toLowerCase().includes(query))
      : [...categories];

    filtered.sort((a, b) => {
      if (sortBy === 'highest') return b.value - a.value || a.name.localeCompare(b.name);
      if (sortBy === 'lowest') return a.value - b.value || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name);
    });

    return {
      totalStock: total,
      maxStock: max,
      processedCategories: filtered,
    };
  }, [categories, searchQuery, sortBy]);

  const renderCategoryItem = ({ item, index }: { item: CategoryStockItem; index: number }) => {
    const sharePct = totalStock > 0 ? Math.round((item.value / totalStock) * 1000) / 10 : 0;
    const barPct = maxStock > 0 ? Math.max(item.value > 0 ? 3 : 0, (item.value / maxStock) * 100) : 0;

    return (
      <View style={styles.rowCard}>
        <View style={styles.rowTop}>
          <View style={styles.rowLeft}>
            <View style={styles.rankBadge}>
              <Text style={styles.rankText}>{formatNum(index + 1)}</Text>
            </View>
            <Text style={styles.catName} numberOfLines={1}>
              {item.name}
            </Text>
          </View>
          <View style={styles.rowRight}>
            <Text style={styles.catValue}>
              {formatNum(item.value)} {t.units}
            </Text>
            <Text style={styles.catPct}>{formatNum(sharePct)}%</Text>
          </View>
        </View>
        <View style={styles.barTrack}>
          <View style={[styles.barFill, { width: `${barPct}%` }]} />
        </View>
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.container, { paddingTop: insets.top }]}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.headerIcon}>
              <Layers size={20} color={theme.colors.primary} />
            </View>
            <View style={styles.headerText}>
              <Text style={styles.headerTitle} numberOfLines={1}>
                {t.stockByCategory}
              </Text>
              <Text style={styles.headerSubtitle} numberOfLines={1}>
                {formatNum(categories.length)} {t.categoriesCount} · {formatNum(totalStock)} {t.units}
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <X size={20} color={theme.colors.text} />
          </TouchableOpacity>
        </View>

        {/* Search & Sort Controls */}
        <View style={styles.controls}>
          <View style={styles.searchBox}>
            <Search size={18} color={theme.colors.textSecondary} />
            <TextInput
              style={styles.searchInput}
              placeholder={t.searchCategories}
              placeholderTextColor={theme.colors.textSecondary}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearchQuery('')}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <X size={16} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.sortRow}>
            {(
              [
                { key: 'highest', label: t.sortHighest },
                { key: 'lowest', label: t.sortLowest },
                { key: 'az', label: t.sortAZ },
              ] as const
            ).map((opt) => {
              const active = sortBy === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[styles.sortChip, active && styles.sortChipActive]}
                  onPress={() => setSortBy(opt.key)}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.sortChipText, active && styles.sortChipTextActive]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Virtualized Category List */}
        <FlatList
          data={processedCategories}
          keyExtractor={(item, idx) => `${item.name}-${idx}`}
          renderItem={renderCategoryItem}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 16) + 24 },
          ]}
          ListEmptyComponent={() => (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>{t.noCategoryData}</Text>
            </View>
          )}
        />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.text,
  },
  headerSubtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 1,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controls: {
    paddingHorizontal: theme.spacing.md,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.sm,
    gap: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.md,
    height: 44,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  searchInput: {
    flex: 1,
    marginLeft: theme.spacing.sm,
    fontSize: 14,
    color: theme.colors.text,
  },
  sortRow: {
    flexDirection: 'row',
    gap: 8,
  },
  sortChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
  },
  sortChipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  sortChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  sortChipTextActive: {
    color: '#FFF',
  },
  listContent: {
    paddingHorizontal: theme.spacing.md,
    paddingTop: 4,
  },
  rowCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 12,
    marginBottom: 8,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 10,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 8,
  },
  rankBadge: {
    minWidth: 26,
    height: 22,
    borderRadius: 6,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  rankText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  catName: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
    flex: 1,
  },
  rowRight: {
    alignItems: 'flex-end',
  },
  catValue: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  catPct: {
    fontSize: 11,
    color: theme.colors.textSecondary,
  },
  barTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: theme.colors.border,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: theme.colors.accent,
  },
  emptyBox: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  emptyText: {
    color: theme.colors.textSecondary,
    fontSize: 14,
  },
});

export default CategoryStockModal;
