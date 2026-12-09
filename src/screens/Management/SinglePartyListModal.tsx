import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  Modal,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import {
  ArrowLeft,
  Users,
  Search,
  X,
  ChevronRight,
  RotateCw,
} from 'lucide-react-native';
import { Text, TextInput } from '../../components';
import { theme } from '../../theme';
import { PartyService } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import PartyLedgerModal from './PartyLedgerModal';

interface PartyItem {
  id: number;
  name: string;
}

interface Props {
  visible: boolean;
  onClose: () => void;
}

const SinglePartyListModal: React.FC<Props> = ({ visible, onClose }) => {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();

  const [parties, setParties] = useState<PartyItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedParty, setSelectedParty] = useState<PartyItem | null>(null);
  const [showPartyLedger, setShowPartyLedger] = useState(false);

  const fetchParties = useCallback(async () => {
    try {
      setLoading(true);
      const res = await PartyService.getParties();
      setParties(res.data ?? []);
    } catch (error) {
      console.error('Fetch parties error:', error);
      Toast.show({
        type: 'error',
        text1: t.fetchFailed,
        text2: t.couldNotLoad,
      });
    } finally {
      setLoading(false);
    }
  }, [t.fetchFailed, t.couldNotLoad]);

  useEffect(() => {
    if (visible) {
      setSearchQuery('');
      fetchParties();
    }
  }, [visible, fetchParties]);

  const filteredParties = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return parties;
    return parties.filter((item) => item.name.toLowerCase().includes(query));
  }, [parties, searchQuery]);

  const handleSelectParty = (party: PartyItem) => {
    setSelectedParty({ id: party.id, name: party.name });
    setShowPartyLedger(true);
  };

  const renderPartyItem = ({ item }: { item: PartyItem }) => (
    <TouchableOpacity
      style={styles.card}
      onPress={() => handleSelectParty(item)}
      activeOpacity={0.7}
    >
      <View style={styles.cardMain}>
        <View style={styles.iconContainer}>
          <Users size={20} color={theme.colors.primary} />
        </View>
        <Text style={styles.itemName} numberOfLines={1}>
          {item.name}
        </Text>
      </View>
      <ChevronRight size={18} color={theme.colors.textSecondary} />
    </TouchableOpacity>
  );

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
            <TouchableOpacity
              style={styles.backBtn}
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <ArrowLeft size={20} color={theme.colors.text} />
            </TouchableOpacity>
            <View style={styles.headerText}>
              <Text style={styles.headerTitle} numberOfLines={1} ellipsizeMode="tail">
                {t.selectPartyForLedger}
              </Text>
              <Text style={styles.headerSubtitle} numberOfLines={1} ellipsizeMode="tail">
                {t.tapPartyToViewLedger}
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.refreshBtn}
            onPress={fetchParties}
            activeOpacity={0.7}
          >
            <RotateCw size={18} color={theme.colors.primary} />
          </TouchableOpacity>
        </View>

        {/* Search */}
        <View style={styles.searchRow}>
          <View style={styles.searchContainer}>
            <Search size={18} color={theme.colors.textSecondary} />
            <TextInput
              placeholder={t.search}
              style={styles.searchInput}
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
        </View>

        {/* Party List */}
        {loading && parties.length === 0 ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        ) : (
          <FlatList
            data={filteredParties}
            keyExtractor={(item) => item.id.toString()}
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: Math.max(insets.bottom, 16) + 24 },
            ]}
            onRefresh={fetchParties}
            refreshing={loading}
            renderItem={renderPartyItem}
            ListEmptyComponent={() => (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>
                  No {t.parties} found
                </Text>
              </View>
            )}
          />
        )}

        {/* Single Party Ledger Modal */}
        <PartyLedgerModal
          visible={showPartyLedger}
          party={selectedParty}
          onClose={() => setShowPartyLedger(false)}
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
    flexShrink: 1,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerText: {
    flex: 1,
    flexShrink: 1,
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
  refreshBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  searchRow: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.md,
    height: 46,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  searchInput: {
    flex: 1,
    marginLeft: theme.spacing.sm,
    fontSize: 14,
    color: theme.colors.text,
  },
  listContent: {
    paddingHorizontal: theme.spacing.lg,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    marginBottom: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cardMain: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: theme.spacing.sm,
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: theme.spacing.md,
  },
  itemName: {
    ...theme.typography.body,
    fontWeight: '600',
    color: theme.colors.text,
    flex: 1,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyContainer: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    color: theme.colors.textSecondary,
  },
});

export default SinglePartyListModal;
