import React, { useState } from 'react';
import { View, StyleSheet, Modal, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BookOpen, Users, User, ChevronRight, X } from 'lucide-react-native';
import { Text } from '../../components';
import { theme } from '../../theme';
import { useLanguage } from '../../context/LanguageContext';
import AllPartiesLedgerModal from './AllPartiesLedgerModal';
import SinglePartyListModal from './SinglePartyListModal';

interface Props {
  visible: boolean;
  onClose: () => void;
}

const LedgerHubModal: React.FC<Props> = ({ visible, onClose }) => {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();

  const [showAllLedger, setShowAllLedger] = useState(false);
  const [showSinglePartyList, setShowSinglePartyList] = useState(false);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.container,
          { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 16) },
        ]}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.headerIconContainer}>
              <BookOpen size={20} color={theme.colors.accent} />
            </View>
            <View style={styles.headerText}>
              <Text style={styles.headerTitle} numberOfLines={1} ellipsizeMode="tail">
                {t.ledger}
              </Text>
              <Text style={styles.headerSubtitle} numberOfLines={1} ellipsizeMode="tail">
                {t.ledgerSubtitle}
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

        {/* Two Ledger Option Buttons */}
        <View style={styles.content}>
          <TouchableOpacity
            style={styles.optionButton}
            onPress={() => setShowAllLedger(true)}
            activeOpacity={0.75}
          >
            <View style={styles.optionLeft}>
              <View style={[styles.optionIconContainer, styles.allPartiesIconBg]}>
                <Users size={24} color={theme.colors.primary} />
              </View>
              <View style={styles.optionTextWrap}>
                <Text style={styles.optionTitle}>{t.allParties}</Text>
                <Text style={styles.optionSubtitle}>{t.allPartiesLedgerDesc}</Text>
              </View>
            </View>
            <ChevronRight size={20} color={theme.colors.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.optionButton}
            onPress={() => setShowSinglePartyList(true)}
            activeOpacity={0.75}
          >
            <View style={styles.optionLeft}>
              <View style={[styles.optionIconContainer, styles.singlePartyIconBg]}>
                <User size={24} color={theme.colors.accent} />
              </View>
              <View style={styles.optionTextWrap}>
                <Text style={styles.optionTitle}>{t.singleParty}</Text>
                <Text style={styles.optionSubtitle}>{t.singlePartyLedgerDesc}</Text>
              </View>
            </View>
            <ChevronRight size={20} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* All Parties Ledger Modal */}
        <AllPartiesLedgerModal
          visible={showAllLedger}
          onClose={() => setShowAllLedger(false)}
        />

        {/* Single Party Selection Modal */}
        <SinglePartyListModal
          visible={showSinglePartyList}
          onClose={() => setShowSinglePartyList(false)}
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
  headerIconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F5EBE1',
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
  closeBtn: {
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
  content: {
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  optionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: theme.spacing.md,
    marginRight: theme.spacing.sm,
  },
  optionIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  allPartiesIconBg: {
    backgroundColor: '#E9ECEF',
  },
  singlePartyIconBg: {
    backgroundColor: '#F5EBE1',
  },
  optionTextWrap: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.text,
  },
  optionSubtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 3,
  },
});

export default LedgerHubModal;
