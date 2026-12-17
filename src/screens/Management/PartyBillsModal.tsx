import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Modal,
  View,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import { FontAwesome } from '@expo/vector-icons';
import {
  ArrowLeft,
  Edit2,
  RotateCw,
  FileText,
  ArrowDownLeft,
  ArrowUpRight,
  RotateCcw,
  Clock,
  X,
  TrendingUp,
  TrendingDown,
  Banknote,
  CreditCard,
} from 'lucide-react-native';
import { Text, TextInput } from '../../components';
import { theme } from '../../theme';
import { BillService, PartyService } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { exportBillPDF } from '../History/billPDF';
import CreateEstimateModal from './CreateEstimateModal';

export interface PartySummary {
  id: number;
  name: string;
}

interface Props {
  visible: boolean;
  party: PartySummary | null;
  onClose: () => void;
  onPartyUpdated?: (updated: PartySummary) => void;
}

type BillType = 'purchase' | 'sell' | 'purchase_return' | 'sell_return';

const TYPE_CONFIG: Record<BillType, {
  color: string;
  bg: string;
  icon: any;
  label: string;
}> = {
  purchase: {
    color: '#475569',
    bg: '#F1F5F9',
    icon: ArrowDownLeft,
    label: 'Purchase',
  },
  sell: {
    color: '#28a745',
    bg: '#28a74515',
    icon: ArrowUpRight,
    label: 'Sell',
  },
  purchase_return: {
    color: '#fd7e14',
    bg: '#fd7e1415',
    icon: RotateCcw,
    label: 'Pur. Return',
  },
  sell_return: {
    color: '#0d6efd',
    bg: '#0d6efd15',
    icon: RotateCcw,
    label: 'Sell Return',
  },
};

const formatIST = (s: string) => {
  if (!s) return '—';
  try {
    let c = s.replace(' ', 'T');
    if (!c.includes('Z') && !c.includes('+')) c += 'Z';
    const d = new Date(c);
    if (isNaN(d.getTime())) return s;
    const ist = new Date(d.getTime() + 5.5 * 3600 * 1000);
    const day = String(ist.getUTCDate()).padStart(2, '0');
    const mon = String(ist.getUTCMonth() + 1).padStart(2, '0');
    const yr = ist.getUTCFullYear();
    let h = ist.getUTCHours();
    const m = String(ist.getUTCMinutes()).padStart(2, '0');
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${day}/${mon}/${yr} • ${h}:${m} ${ampm}`;
  } catch {
    return s;
  }
};

const classifyBill = (bill: any): { debit: number; credit: number } => {
  const amount = parseFloat(bill.net_amount ?? '0') || 0;
  switch (bill.type) {
    case 'sell':
      return { debit: amount, credit: 0 };
    case 'sell_return':
      return { debit: 0, credit: amount };
    case 'purchase':
      return { debit: 0, credit: amount };
    case 'purchase_return':
      return { debit: amount, credit: 0 };
    default:
      return { debit: amount, credit: 0 };
  }
};

const PartyBillsModal: React.FC<Props> = ({ visible, party, onClose, onPartyUpdated }) => {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();

  const [partyName, setPartyName] = useState('');
  const [bills, setBills] = useState<any[]>([]);
  const [partyTxns, setPartyTxns] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Edit party name modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editNameInput, setEditNameInput] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Bill detail modal
  const [selectedBill, setSelectedBill] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);

  // Create estimate modal
  const [showCreateEstimate, setShowCreateEstimate] = useState(false);
  const estimateParty = useMemo(
    () => (party ? { id: party.id, name: partyName || party.name } : null),
    [party, partyName]
  );
  const handleCloseCreateEstimate = useCallback(() => {
    setShowCreateEstimate(false);
  }, []);

  useEffect(() => {
    if (party) {
      setPartyName(party.name);
      setEditNameInput(party.name);
    }
  }, [party]);

  const fetchPartyData = useCallback(async () => {
    if (!party) return;
    try {
      setLoading(true);
      const [billsRes, txnsRes] = await Promise.all([
        BillService.getBills({ party_id: party.id }),
        BillService.getPartyTransactions({ party_id: party.id }),
      ]);
      setBills(billsRes.data ?? []);
      setPartyTxns(txnsRes.data ?? []);
    } catch (error) {
      console.error('Party bills fetch error:', error);
      Toast.show({
        type: 'error',
        text1: t.fetchFailed,
        text2: 'Could not load party bills',
      });
    } finally {
      setLoading(false);
    }
  }, [party, t.fetchFailed]);

  useEffect(() => {
    if (visible && party) {
      fetchPartyData();
    }
  }, [visible, party, fetchPartyData]);

  const { totalCredit, totalDebit } = useMemo(() => {
    let credit = 0;
    let debit = 0;

    for (const bill of bills) {
      const c = classifyBill(bill);
      debit += c.debit;
      credit += c.credit;
    }

    for (const txn of partyTxns) {
      const amt = parseFloat(txn.amount ?? '0') || 0;
      if (txn.type === 'payment_send') {
        debit += amt;
      } else {
        // payment (received) & discount are credits
        credit += amt;
      }
    }

    return { totalCredit: credit, totalDebit: debit };
  }, [bills, partyTxns]);

  const handleOpenEdit = () => {
    setEditNameInput(partyName);
    setShowEditModal(true);
  };

  const openBillDetail = async (bill: any) => {
    try {
      setDetailLoading(true);
      setSelectedBill({ ...bill, _loading: true });
      const res = await BillService.getBillById(bill.id);
      setSelectedBill(res.data);
    } catch {
      Toast.show({ type: 'error', text1: 'Error', text2: 'Could not load bill details' });
      setSelectedBill(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleShareBillPDF = async () => {
    if (!selectedBill || sharingPdf) return;
    try {
      setSharingPdf(true);
      await exportBillPDF(selectedBill);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not generate bill PDF.');
    } finally {
      setSharingPdf(false);
    }
  };

  const handleSaveEdit = async () => {
    const trimmed = editNameInput.trim();
    if (!party || !trimmed) {
      Toast.show({
        type: 'error',
        text1: 'Validation Error',
        text2: 'Please enter a name',
      });
      return;
    }

    try {
      setSavingEdit(true);
      await PartyService.updateParty(party.id, { name: trimmed });
      setPartyName(trimmed);
      setShowEditModal(false);
      onPartyUpdated?.({ id: party.id, name: trimmed });
      Toast.show({
        type: 'success',
        text1: t.updated,
        text2: `${t.party} updated successfully`,
      });
    } catch (error: any) {
      Toast.show({
        type: 'error',
        text1: t.saveFailed,
        text2: error?.response?.data?.error || 'Could not update party',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const renderBillItem = ({ item }: { item: any }) => {
    const cfg = TYPE_CONFIG[item.type as BillType] || TYPE_CONFIG.purchase;
    const Icon = cfg.icon;
    const displayAmount = parseFloat(item.adjusted_net_amount ?? item.net_amount ?? 0);

    return (
      <TouchableOpacity
        style={styles.billCard}
        activeOpacity={0.75}
        onPress={() => openBillDetail(item)}
      >
        <View style={styles.billCardTop}>
          <View style={[styles.typeIndicator, { backgroundColor: cfg.bg }]}>
            <Icon size={18} color={cfg.color} />
          </View>
          <View style={styles.billDetails}>
            <View style={styles.billTitleRow}>
              <Text style={styles.billIdTitle}>Bill #{item.id}</Text>
              <View style={[styles.typeBadge, { backgroundColor: cfg.bg }]}>
                <Text style={[styles.typeBadgeText, { color: cfg.color }]}>{cfg.label}</Text>
              </View>
            </View>
            <View style={styles.billMeta}>
              {item.original_bill_id && (
                <View style={styles.refBadge}>
                  <Text style={styles.refBadgeText}>Ref #{item.original_bill_id}</Text>
                </View>
              )}
              {item.bill_items?.length > 0 && (
                <Text style={styles.billItemCount}>{item.bill_items.length} item(s)</Text>
              )}
            </View>
          </View>
          <View style={styles.billAmount}>
            <Text style={styles.billNet}>
              ₹{displayAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </Text>
            {item.total_returned > 0 && (
              <Text style={styles.billReturnsHint}>
                -₹{parseFloat(item.total_returned).toFixed(0)} {t.returnsApplied}
              </Text>
            )}
          </View>
        </View>

        <View style={styles.billCardDivider} />

        <View style={styles.billCardBottom}>
          <View style={styles.timestampRow}>
            <Clock size={12} color={theme.colors.textSecondary} />
            <Text style={styles.billDate}>{formatIST(item.bill_date)}</Text>
          </View>
          {item.note ? (
            <Text style={styles.billNote} numberOfLines={1}>
              {item.note}
            </Text>
          ) : null}
        </View>
      </TouchableOpacity>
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
        {/* Header: Party name with edit option */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <ArrowLeft size={20} color={theme.colors.text} />
            </TouchableOpacity>
            <View style={styles.headerTextWrap}>
              <Text style={styles.headerTitle} numberOfLines={1} ellipsizeMode="tail">
                {partyName}
              </Text>
              <Text style={styles.headerSubtitle} numberOfLines={1}>
                {bills.length} {bills.length === 1 ? 'bill' : 'bills'}
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={handleOpenEdit}
              activeOpacity={0.7}
              accessibilityLabel="Edit party"
            >
              <Edit2 size={18} color={theme.colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={fetchPartyData}
              activeOpacity={0.7}
              accessibilityLabel="Refresh"
            >
              <RotateCw size={18} color={theme.colors.primary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Bill List with Create Estimate button + Credit/Debit Stats in header */}
        {loading && bills.length === 0 ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        ) : (
          <FlatList
            data={bills}
            keyExtractor={(item) => String(item.id)}
            onRefresh={fetchPartyData}
            refreshing={loading}
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: Math.max(insets.bottom, 16) + 24 },
            ]}
            ListHeaderComponent={() => (
              <View style={styles.topSection}>
                {/* Create Estimate button */}
                <TouchableOpacity
                  style={styles.createEstimateBtn}
                  onPress={() => setShowCreateEstimate(true)}
                  activeOpacity={0.8}
                >
                  <FileText size={18} color="#FFF" />
                  <Text style={styles.createEstimateText}>Create Estimate</Text>
                </TouchableOpacity>

                {/* Total Credit & Total Debit stats */}
                <View style={styles.statsRow}>
                  <View style={styles.statCard}>
                    <View style={styles.statHeader}>
                      <TrendingUp size={15} color={theme.colors.success} />
                      <Text style={styles.statLabel}>Total Credit</Text>
                    </View>
                    <Text
                      style={[styles.statValue, { color: theme.colors.success }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      ₹{totalCredit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </Text>
                  </View>

                  <View style={styles.statCard}>
                    <View style={styles.statHeader}>
                      <TrendingDown size={15} color={theme.colors.error} />
                      <Text style={styles.statLabel}>Total Debit</Text>
                    </View>
                    <Text
                      style={[styles.statValue, { color: theme.colors.error }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      ₹{totalDebit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </Text>
                  </View>
                </View>

                <Text style={styles.sectionTitle}>Bills</Text>
              </View>
            )}
            renderItem={renderBillItem}
            ListEmptyComponent={
              !loading ? (
                <View style={styles.emptyContainer}>
                  <Text style={styles.emptyText}>{t.noBills}</Text>
                </View>
              ) : undefined
            }
          />
        )}

        {/* Edit Party Modal */}
        <Modal
          visible={showEditModal}
          animationType="slide"
          transparent
          statusBarTranslucent
          onRequestClose={() => setShowEditModal(false)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.modalBackdrop}
          >
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={() => setShowEditModal(false)}
            />
            <View style={[styles.modalCard, { paddingBottom: Math.max(insets.bottom, 16) + 20 }]}>
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>
                    {t.edit} {t.party}
                  </Text>
                  <Text style={styles.modalSubtitle}>
                    {t.updateDetailsFor} {t.party.toLowerCase()}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.closeButton}
                  onPress={() => setShowEditModal(false)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <X size={20} color={theme.colors.text} />
                </TouchableOpacity>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>{t.name}</Text>
                <TextInput
                  style={styles.input}
                  placeholder={`${t.party} name...`}
                  value={editNameInput}
                  onChangeText={setEditNameInput}
                  placeholderTextColor={theme.colors.textSecondary}
                  returnKeyType="done"
                  onSubmitEditing={handleSaveEdit}
                />
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={[styles.submitButton, savingEdit && { opacity: 0.7 }]}
                  onPress={handleSaveEdit}
                  disabled={savingEdit}
                >
                  {savingEdit ? (
                    <ActivityIndicator color="#FFF" />
                  ) : (
                    <Text style={styles.submitText}>{t.saveChanges}</Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={() => setShowEditModal(false)}
                >
                  <Text style={styles.cancelText}>{t.discard}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* Bill Detail Modal */}
        <Modal
          visible={!!selectedBill}
          animationType="slide"
          presentationStyle="fullScreen"
          statusBarTranslucent
          onRequestClose={() => setSelectedBill(null)}
        >
          <SafeAreaView style={styles.detailContainer} edges={['top', 'bottom']}>
            {selectedBill?._loading || detailLoading ? (
              <View style={styles.center}>
                <ActivityIndicator size="large" color={theme.colors.primary} />
              </View>
            ) : selectedBill && (
              <>
                <View style={styles.detailHeader}>
                  <TouchableOpacity onPress={() => setSelectedBill(null)}>
                    <X size={24} color={theme.colors.text} />
                  </TouchableOpacity>
                  <Text style={styles.detailTitle}>{t.billDetails}</Text>
                  <View style={{ width: 24 }} />
                </View>

                <ScrollView contentContainerStyle={styles.detailContent}>
                  {(() => {
                    const cfg = TYPE_CONFIG[selectedBill.type as BillType] || TYPE_CONFIG.purchase;
                    return (
                      <View style={[styles.detailMetaCard, { borderLeftColor: cfg.color }]}>
                        <View style={styles.detailMetaRow}>
                          <Text style={styles.detailMetaLabel}>Bill #</Text>
                          <Text style={styles.detailMetaValue}>{selectedBill.id}</Text>
                        </View>
                        <View style={styles.detailMetaRow}>
                          <Text style={styles.detailMetaLabel}>{t.typeLabel}</Text>
                          <View style={[styles.typeBadge, { backgroundColor: cfg.bg }]}>
                            <Text style={[styles.typeBadgeText, { color: cfg.color }]}>{cfg.label}</Text>
                          </View>
                        </View>
                        <View style={styles.detailMetaRow}>
                          <Text style={styles.detailMetaLabel}>{t.partyLabel}</Text>
                          <Text style={styles.detailMetaValue}>
                            {selectedBill.parties?.name || partyName || '—'}
                          </Text>
                        </View>
                        <View style={styles.detailMetaRow}>
                          <Text style={styles.detailMetaLabel}>{t.dateTimeLabel}</Text>
                          <Text style={styles.detailMetaValue}>{formatIST(selectedBill.bill_date)}</Text>
                        </View>
                        {selectedBill.invoice_number ? (
                          <View style={styles.detailMetaRow}>
                            <Text style={styles.detailMetaLabel}>Invoice #</Text>
                            <Text style={styles.detailMetaValue}>{selectedBill.invoice_number}</Text>
                          </View>
                        ) : null}
                        {selectedBill.original_bill_id && (
                          <View style={styles.detailMetaRow}>
                            <Text style={styles.detailMetaLabel}>Original Bill</Text>
                            <Text style={styles.detailMetaValue}>#{selectedBill.original_bill_id}</Text>
                          </View>
                        )}
                        {selectedBill.note && (
                          <View style={styles.detailMetaRow}>
                            <Text style={styles.detailMetaLabel}>{t.note}</Text>
                            <Text style={[styles.detailMetaValue, { flex: 1, textAlign: 'right' }]}>
                              {selectedBill.note}
                            </Text>
                          </View>
                        )}
                      </View>
                    );
                  })()}

                  {/* Line items */}
                  <Text style={styles.sectionLabel}>{t.lineItems}</Text>
                  {(selectedBill.bill_items || []).map((item: any) => (
                    <View key={item.id} style={styles.lineItemRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.lineItemName}>
                          {item.products?.name || `Product #${item.product_id}`}
                        </Text>
                        <Text style={styles.lineItemMeta}>
                          {item.quantity} × ₹{parseFloat(item.price).toFixed(2)}
                        </Text>
                      </View>
                      <Text style={styles.lineItemTotal}>
                        ₹{parseFloat(item.sub_total).toFixed(2)}
                      </Text>
                    </View>
                  ))}

                  {/* Amount breakdown */}
                  <View style={styles.amountCard}>
                    <View style={styles.amountRow}>
                      <Text style={styles.amountLabel}>{t.totalBeforeDiscount}</Text>
                      <Text style={styles.amountValue}>
                        ₹{parseFloat(selectedBill.total_amount || 0).toFixed(2)}
                      </Text>
                    </View>
                    {(() => {
                      const activeDiscounts = (selectedBill.discounts || []).filter(
                        (d: any) => (parseFloat(d) || 0) > 0
                      );
                      let running = parseFloat(selectedBill.total_amount || 0);
                      return activeDiscounts.map((d: any, i: number) => {
                        const pct = parseFloat(d) || 0;
                        const discAmount = running * (pct / 100);
                        running -= discAmount;
                        const label = activeDiscounts.length > 1
                          ? `${t.discountStep} ${i + 1} (${pct}%)`
                          : `${t.discountStep} (${pct}%)`;
                        return (
                          <View key={i} style={styles.amountRow}>
                            <Text style={styles.amountLabel}>{label}</Text>
                            <Text style={styles.amountValue}>- ₹{discAmount.toFixed(2)}</Text>
                          </View>
                        );
                      });
                    })()}
                    {selectedBill.is_gst_bill && (
                      <>
                        {Number(selectedBill.cgst_percent) > 0 && (
                          <View style={styles.amountRow}>
                            <Text style={styles.amountLabel}>
                              CGST ({selectedBill.cgst_percent}%)
                            </Text>
                            <Text style={styles.amountValue}>
                              + ₹{(
                                (selectedBill.discounts || []).reduce(
                                  (acc: number, d: any) => acc * (1 - (parseFloat(d) || 0) / 100),
                                  parseFloat(selectedBill.total_amount || 0)
                                ) *
                                (Number(selectedBill.cgst_percent) / 100)
                              ).toFixed(2)}
                            </Text>
                          </View>
                        )}
                        {Number(selectedBill.sgst_percent) > 0 && (
                          <View style={styles.amountRow}>
                            <Text style={styles.amountLabel}>
                              SGST ({selectedBill.sgst_percent}%)
                            </Text>
                            <Text style={styles.amountValue}>
                              + ₹{(
                                (selectedBill.discounts || []).reduce(
                                  (acc: number, d: any) => acc * (1 - (parseFloat(d) || 0) / 100),
                                  parseFloat(selectedBill.total_amount || 0)
                                ) *
                                (Number(selectedBill.sgst_percent) / 100)
                              ).toFixed(2)}
                            </Text>
                          </View>
                        )}
                      </>
                    )}
                    {Number(selectedBill.freight_charges) > 0 && (
                      <View style={styles.amountRow}>
                        <Text style={styles.amountLabel}>Freight Charges</Text>
                        <Text style={styles.amountValue}>
                          + ₹{Number(selectedBill.freight_charges).toFixed(2)}
                        </Text>
                      </View>
                    )}
                    {Number(selectedBill.round_off || 0) !== 0 && (
                      <View style={styles.amountRow}>
                        <Text style={styles.amountLabel}>Round Off</Text>
                        <Text style={styles.amountValue}>
                          {Number(selectedBill.round_off) < 0
                            ? `- ₹${Math.abs(Number(selectedBill.round_off)).toFixed(2)}`
                            : `+ ₹${Number(selectedBill.round_off).toFixed(2)}`}
                        </Text>
                      </View>
                    )}
                    <View style={[styles.amountRow, styles.amountTotalRow]}>
                      <Text style={styles.amountTotalLabel}>
                        {selectedBill.total_returned > 0 ? 'Original Total' : t.netAmount}
                      </Text>
                      <Text style={styles.amountTotalValue}>
                        ₹{parseFloat(selectedBill.net_amount || 0).toFixed(2)}
                      </Text>
                    </View>
                    {selectedBill.total_returned > 0 && (
                      <>
                        <View style={styles.amountRow}>
                          <Text style={styles.amountLabel}>{t.returnsApplied}</Text>
                          <Text style={[styles.amountValue, { fontWeight: '700' }]}>
                            - ₹{parseFloat(selectedBill.total_returned).toFixed(2)}
                          </Text>
                        </View>
                        <View style={[styles.amountRow, styles.amountTotalRow]}>
                          <Text style={styles.amountTotalLabel}>{t.adjustedBillAmount}</Text>
                          <Text style={styles.amountTotalValue}>
                            ₹{parseFloat(selectedBill.adjusted_net_amount).toFixed(2)}
                          </Text>
                        </View>
                      </>
                    )}
                  </View>

                  {/* Linked Return Bills */}
                  {(selectedBill.return_bills || []).length > 0 && (
                    <View style={{ gap: 8 }}>
                      <Text style={styles.sectionLabel}>{t.linkedReturnBills}</Text>
                      {selectedBill.return_bills.map((rb: any) => (
                        <View key={rb.id} style={styles.paymentRow}>
                          <View style={styles.paymentModeIcon}>
                            <RotateCcw size={16} color={theme.colors.textSecondary} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.paymentAmount}>
                              - ₹{parseFloat(rb.net_amount).toFixed(2)}
                            </Text>
                            <Text style={styles.paymentMeta}>
                              Return Bill #{rb.id}  •  {formatIST(rb.bill_date)}
                              {rb.note ? `  •  ${rb.note}` : ''}
                            </Text>
                          </View>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* Payments */}
                  <Text style={styles.sectionLabel}>{t.paymentsLabel}</Text>
                  {(selectedBill.payments || []).length === 0 ? (
                    <Text style={styles.emptySubText}>No payments recorded yet</Text>
                  ) : (
                    (selectedBill.payments || []).map((p: any) => (
                      <View key={p.id} style={styles.paymentRow}>
                        <View style={styles.paymentModeIcon}>
                          {p.mode === 'cash' ? (
                            <Banknote size={16} color={theme.colors.success} />
                          ) : (
                            <CreditCard size={16} color={theme.colors.primary} />
                          )}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.paymentAmount}>
                            ₹{parseFloat(p.amount).toFixed(2)}
                          </Text>
                          <Text style={styles.paymentMeta}>
                            {p.mode.toUpperCase()}  •  {formatIST(p.paid_at)}
                            {p.note ? `  •  ${p.note}` : ''}
                          </Text>
                        </View>
                      </View>
                    ))
                  )}

                  {/* Outstanding */}
                  <View style={styles.outstandingCard}>
                    <View style={styles.outstandingRow}>
                      <Text style={styles.outstandingLabel}>{t.totalPaid}</Text>
                      <Text style={[styles.outstandingValue, { color: theme.colors.success }]}>
                        ₹{parseFloat(selectedBill.total_paid || 0).toFixed(2)}
                      </Text>
                    </View>
                    <View style={styles.outstandingRow}>
                      <Text style={styles.outstandingLabel}>{t.outstanding}</Text>
                      <Text
                        style={[
                          styles.outstandingValue,
                          {
                            color:
                              (selectedBill.outstanding || 0) > 0.01
                                ? theme.colors.error
                                : theme.colors.text,
                          },
                        ]}
                      >
                        ₹{parseFloat(selectedBill.outstanding || 0).toFixed(2)}
                      </Text>
                    </View>
                  </View>

                  {/* Share PDF / WhatsApp */}
                  <TouchableOpacity
                    style={styles.whatsappBtn}
                    onPress={handleShareBillPDF}
                    disabled={sharingPdf}
                    activeOpacity={0.8}
                  >
                    <View style={styles.whatsappBtnInner}>
                      {sharingPdf ? (
                        <ActivityIndicator size={20} color="#fff" />
                      ) : (
                        <FontAwesome name="whatsapp" size={22} color="#fff" />
                      )}
                      <Text style={styles.whatsappBtnText}>
                        {sharingPdf ? 'Generating PDF...' : 'Send on WhatsApp'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                </ScrollView>
              </>
            )}
          </SafeAreaView>
        </Modal>

        {/* Create Estimate Modal */}
        <CreateEstimateModal
          visible={showCreateEstimate}
          party={estimateParty}
          onClose={handleCloseCreateEstimate}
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
  headerIconBtn: {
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
  headerTextWrap: {
    flex: 1,
    flexShrink: 1,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.colors.text,
  },
  headerSubtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
  },
  topSection: {
    gap: 14,
    marginBottom: 12,
  },
  createEstimateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.primary,
    paddingVertical: 14,
    borderRadius: theme.borderRadius.md,
  },
  createEstimateText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '700',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  statCard: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  statHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '800',
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 2,
  },
  billCard: {
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    marginBottom: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  billCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  typeIndicator: {
    width: 40,
    height: 40,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  billDetails: {
    flex: 1,
    minWidth: 0,
  },
  billTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  billIdTitle: {
    ...theme.typography.body,
    fontWeight: '700',
    color: theme.colors.text,
  },
  billMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  typeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  typeBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  refBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: theme.colors.primary + '15',
  },
  refBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  billItemCount: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    fontSize: 11,
  },
  billAmount: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    flexShrink: 0,
    marginLeft: 8,
  },
  billNet: {
    ...theme.typography.h3,
    fontWeight: '800',
    color: '#000000',
  },
  billReturnsHint: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  billCardDivider: {
    height: 1,
    backgroundColor: theme.colors.border,
    marginVertical: 10,
    opacity: 0.6,
  },
  billCardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  timestampRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  billDate: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    fontSize: 11,
  },
  billNote: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    fontSize: 11,
    flex: 1,
    textAlign: 'right',
  },
  emptyContainer: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    color: theme.colors.textSecondary,
  },

  // Edit Modal
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  modalCard: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: theme.spacing.xl,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.xl,
  },
  modalTitle: {
    ...theme.typography.h2,
    color: theme.colors.text,
  },
  modalSubtitle: {
    ...theme.typography.caption,
    marginTop: 4,
    color: theme.colors.textSecondary,
  },
  closeButton: {
    padding: 6,
    borderRadius: 16,
    backgroundColor: theme.colors.background,
  },
  inputGroup: {
    marginBottom: theme.spacing.xl,
  },
  label: {
    ...theme.typography.caption,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: theme.spacing.sm,
    color: theme.colors.textSecondary,
  },
  input: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: theme.colors.text,
  },
  modalActions: {
    gap: 12,
  },
  submitButton: {
    backgroundColor: theme.colors.primary,
    paddingVertical: 16,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: {
    color: '#FFF',
    fontWeight: 'bold',
    fontSize: 16,
  },
  cancelButton: {
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    color: theme.colors.textSecondary,
    fontWeight: '600',
  },

  // Bill Detail Modal
  detailContainer: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  detailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  detailTitle: {
    ...theme.typography.h2,
  },
  detailContent: {
    padding: theme.spacing.lg,
    gap: 16,
  },
  detailMetaCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: theme.spacing.md,
    borderLeftWidth: 4,
    gap: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  detailMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  detailMetaLabel: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  detailMetaValue: {
    ...theme.typography.body,
    fontWeight: '600',
    color: theme.colors.text,
  },
  sectionLabel: {
    ...theme.typography.caption,
    fontWeight: '800',
    textTransform: 'uppercase',
    color: theme.colors.textSecondary,
    letterSpacing: 0.5,
  },
  lineItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  lineItemName: {
    ...theme.typography.body,
    fontWeight: '600',
  },
  lineItemMeta: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  lineItemTotal: {
    ...theme.typography.body,
    fontWeight: '700',
    color: theme.colors.text,
  },
  amountCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: theme.spacing.md,
    gap: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  amountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  amountLabel: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    flex: 1,
  },
  amountValue: {
    ...theme.typography.body,
    fontWeight: '600',
    textAlign: 'right',
  },
  amountTotalRow: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: 10,
    marginTop: 4,
    alignItems: 'center',
  },
  amountTotalLabel: {
    ...theme.typography.body,
    fontWeight: '700',
    color: '#000000',
    flex: 1,
  },
  amountTotalValue: {
    ...theme.typography.h2,
    fontWeight: '800',
    color: '#000000',
    textAlign: 'right',
  },
  paymentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  paymentModeIcon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  paymentAmount: {
    ...theme.typography.body,
    fontWeight: '700',
  },
  paymentMeta: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  emptySubText: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  outstandingCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: theme.spacing.md,
    gap: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  outstandingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  outstandingLabel: {
    ...theme.typography.body,
    fontWeight: '600',
    flex: 1,
  },
  outstandingValue: {
    ...theme.typography.h3,
    fontWeight: '800',
    textAlign: 'right',
  },
  whatsappBtn: {
    backgroundColor: '#25D366',
    padding: 15,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
  },
  whatsappBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  whatsappBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
});

export default PartyBillsModal;
