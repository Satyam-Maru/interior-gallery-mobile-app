import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  Platform,
  ScrollView,
  TextInput,
  KeyboardAvoidingView,
  Animated,
} from 'react-native';
import { Text } from '../../components';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '../../theme';
import {
  X,
  Calendar,
  TrendingDown,
  TrendingUp,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Scale,
  FileDown,
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  Tag,
} from 'lucide-react-native';
import { BillService } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { useCompany } from '../../context/CompanyContext';
import { formatCurrency } from '../../i18n/translations';
import Toast from 'react-native-toast-message';
import DateTimePicker from '@react-native-community/datetimepicker';
import { exportLedgerPDF } from './ledgerPDF';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

interface Party {
  id: number;
  name: string;
}

interface LedgerEntry {
  id: number;
  bill_date: string;
  type: 'sell' | 'purchase' | 'sell_return' | 'purchase_return' | 'payment' | 'payment_send' | 'discount';
  payment_mode?: string | null;
  net_amount?: number;
  note?: string | null;
  debit: number;
  credit: number;
  label: string;
  isTransaction?: boolean;
}

interface MonthGroup {
  monthKey: string;
  monthLabel: string;
  entries: LedgerEntry[];
  totalDebit: number;
  totalCredit: number;
}

interface Props {
  visible: boolean;
  party: Party | null;
  onClose: () => void;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function getMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-');
  return `${MONTH_NAMES[parseInt(month, 10) - 1]} ${year}`;
}

function getMonthKey(dateStr: string): string {
  const d = new Date(dateStr);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatSignedCurrency(amount: number): string {
  const isNegative = amount < 0;
  const absFormatted = Math.abs(amount).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${isNegative ? '-' : ''}₹${absFormatted}`;
}

function formatDateDisplay(dateStr: string): string {
  const d = new Date(dateStr);
  return `${String(d.getDate()).padStart(2, '0')} ${MONTH_NAMES[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`;
}

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

// sell            -> Debit (Party purchases from us)
// sell_return     -> Credit
// purchase        -> Credit (We purchase from party)
// purchase_return -> Debit
function classifyBill(bill: any): { debit: number; credit: number; label: string } {
  const amount = parseFloat(bill.net_amount ?? '0');
  switch (bill.type) {
    case 'sell':            return { debit: amount, credit: 0,      label: 'Sales'            };
    case 'sell_return':     return { debit: 0,      credit: amount, label: 'Sales Return'      };
    case 'purchase':        return { debit: 0,      credit: amount, label: 'Purchase'          };
    case 'purchase_return': return { debit: amount, credit: 0,      label: 'Purchase Return'   };
    default:                return { debit: amount, credit: 0,      label: bill.type           };
  }
}

function formatPaymentModeText(mode?: string | null): string {
  const normalized = mode?.toLowerCase().trim();
  if (normalized === 'upi') return 'UPI';
  if (normalized === 'cheque') return 'Cheque';
  if (normalized === 'bank_transfer' || normalized === 'bank transfer') return 'Bank Transfer';
  return 'cash';
}

// ─────────────────────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────────────────────

// Company display names
const COMPANY_LABELS: Record<string, string> = {
  acp:      'Interior Gallery (ACP)',
  handles:  'Interior Gallery (Handles)',
  interior: 'Interior Gallery',
};

const PartyLedgerModal: React.FC<Props> = ({ visible, party, onClose }) => {
  const { language } = useLanguage();
  const { company } = useCompany();
  const insets = useSafeAreaInsets();

  const defaultEnd = endOfDay(new Date());
  const defaultStart = (() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 3);
    d.setHours(0, 0, 0, 0);
    return d;
  })();

  const [startDate, setStartDate] = useState<Date>(defaultStart);
  const [endDate, setEndDate] = useState<Date>(defaultEnd);
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);
  const [bills, setBills] = useState<any[]>([]);
  const [partyTxns, setPartyTxns] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [collapsedMonths, setCollapsedMonths] = useState<Set<string>>(new Set());

  // ── Add Transaction Sheet ────────────────────────────────────────────────
  const [showAddTxn, setShowAddTxn] = useState(false);
  const [txnType, setTxnType] = useState<'payment' | 'payment_send' | 'discount'>('payment');
  const [paymentMode, setPaymentMode] = useState<'cash' | 'upi' | 'cheque' | 'bank_transfer'>('cash');
  const [txnAmount, setTxnAmount] = useState('');
  const [txnNote, setTxnNote] = useState('');
  const [txnDate, setTxnDate] = useState<Date>(new Date());
  const [showTxnDatePicker, setShowTxnDatePicker] = useState(false);
  const [savingTxn, setSavingTxn] = useState(false);

  const fetchLedger = useCallback(async () => {
    if (!party) return;
    try {
      setLoading(true);
      const [billsRes, txnsRes] = await Promise.all([
        BillService.getBills({
          party_id: party.id,
          endDate: endOfDay(endDate).toISOString(),
        }),
        BillService.getPartyTransactions({
          party_id: party.id,
          endDate: endOfDay(endDate).toISOString(),
        }),
      ]);
      setBills(billsRes.data ?? []);
      setPartyTxns(txnsRes.data ?? []);
    } catch (e) {
      console.error('Ledger fetch error:', e);
      Toast.show({ type: 'error', text1: 'Failed to load ledger' });
    } finally {
      setLoading(false);
    }
  }, [party, endDate]);

  useEffect(() => {
    if (visible && party) {
      fetchLedger();
    }
  }, [visible, party, fetchLedger]);

  const {
    monthGroups,
    openingDebit,
    openingCredit,
    grandDebit,
    grandCredit,
    allEntries,
  } = useMemo(() => {
    const startBoundary = startOfDay(startDate).getTime();
    const endBoundary = endOfDay(endDate).getTime();

    let preDebit = 0;
    let preCredit = 0;
    const inRangeBills: any[] = [];

    for (const b of bills) {
      const bTime = new Date(b.bill_date).getTime();
      if (bTime < startBoundary) {
        const { debit, credit } = classifyBill(b);
        preDebit += debit;
        preCredit += credit;
      } else if (bTime <= endBoundary) {
        inRangeBills.push(b);
      }
    }

    // Merge party transactions into pre-range and in-range buckets
    const inRangeTxns: any[] = [];
    for (const t of partyTxns) {
      const tTime = new Date(t.transaction_date).getTime();
      if (tTime < startBoundary) {
        const amt = parseFloat(t.amount ?? '0');
        if (t.type === 'payment_send') {
          preDebit += amt;
        } else {
          // payment (receive) & discount are credits
          preCredit += amt;
        }
      } else if (tTime <= endBoundary) {
        inRangeTxns.push(t);
      }
    }

    // Net opening amount prior to startDate (including all earlier dates)
    const preNet = preDebit - preCredit;
    const openingDebit = preNet > 0 ? preNet : 0;
    const openingCredit = preNet < 0 ? Math.abs(preNet) : 0;

    const entries: LedgerEntry[] = [
      ...inRangeBills.map((bill) => {
        const { debit, credit, label } = classifyBill(bill);
        return {
          id: bill.id,
          bill_date: bill.bill_date,
          type: bill.type as LedgerEntry['type'],
          net_amount: bill.net_amount,
          note: bill.note,
          debit,
          credit,
          label,
          isTransaction: false,
        };
      }),
      ...inRangeTxns.map((t) => {
        const amt = parseFloat(t.amount ?? '0');
        const isPaymentSend = t.type === 'payment_send';
        let label = 'By discount';
        if (t.type === 'payment') {
          label = `By ${formatPaymentModeText(t.payment_mode)}`;
        } else if (isPaymentSend) {
          label = `To ${formatPaymentModeText(t.payment_mode)}`;
        }
        return {
          id: t.id, // DB row id from party_transactions table
          bill_date: t.transaction_date,
          type: t.type as LedgerEntry['type'],
          payment_mode: t.payment_mode,
          net_amount: t.amount,
          note: t.note,
          debit: isPaymentSend ? amt : 0,
          credit: isPaymentSend ? 0 : amt,
          label,
          isTransaction: true,
        };
      }),
    ];

    entries.sort((a, b) => new Date(a.bill_date).getTime() - new Date(b.bill_date).getTime());

    const groupMap = new Map<string, LedgerEntry[]>();
    for (const entry of entries) {
      const mk = getMonthKey(entry.bill_date);
      if (!groupMap.has(mk)) groupMap.set(mk, []);
      groupMap.get(mk)!.push(entry);
    }

    let periodDebit = 0;
    let periodCredit = 0;

    const monthGroups: MonthGroup[] = Array.from(groupMap.entries()).map(([mk, grpEntries]) => {
      const totalDebit  = grpEntries.reduce((s, e) => s + e.debit, 0);
      const totalCredit = grpEntries.reduce((s, e) => s + e.credit, 0);
      periodDebit  += totalDebit;
      periodCredit += totalCredit;
      return {
        monthKey: mk,
        monthLabel: getMonthLabel(mk),
        entries: [...grpEntries].reverse(),
        totalDebit,
        totalCredit,
      };
    });

    monthGroups.reverse();

    const grandDebit = openingDebit + periodDebit;
    const grandCredit = openingCredit + periodCredit;

    // Flat list in chronological order for PDF export
    const allEntries = [...entries];
    return {
      monthGroups,
      openingDebit,
      openingCredit,
      grandDebit,
      grandCredit,
      allEntries,
    };
  }, [bills, partyTxns, startDate, endDate]);

  const netBalance = grandDebit - grandCredit;

  // ── PDF Export ────────────────────────────────────────────────────────────
  const handleExport = async () => {
    if (!party || (allEntries.length === 0 && openingDebit === 0 && openingCredit === 0)) {
      Toast.show({ type: 'info', text1: 'Nothing to export', text2: 'No transactions or opening balance found.' });
      return;
    }
    try {
      setExporting(true);
      const companyName = 'Interior Gallery';
      await exportLedgerPDF({
        companyName,
        partyName: party.name,
        startDate,
        endDate,
        openingDebit,
        openingCredit,
        entries: allEntries,
        grandDebit,
        grandCredit,
      });
    } catch (e: any) {
      console.error('PDF export error:', e);
      Toast.show({ type: 'error', text1: 'Export Failed', text2: e?.message ?? 'Could not generate PDF' });
    } finally {
      setExporting(false);
    }
  };

  const toggleMonth = (monthKey: string) => {
    setCollapsedMonths((prev) => {
      const next = new Set(prev);
      next.has(monthKey) ? next.delete(monthKey) : next.add(monthKey);
      return next;
    });
  };

  // ── Save Transaction ────────────────────────────────────────────────────
  const handleSaveTxn = async () => {
    const amt = parseFloat(txnAmount);
    if (!party || isNaN(amt) || amt <= 0) {
      Toast.show({ type: 'error', text1: 'Enter a valid amount' });
      return;
    }
    try {
      setSavingTxn(true);
      const isPaymentType = txnType === 'payment' || txnType === 'payment_send';
      await BillService.createPartyTransaction({
        party_id: party.id,
        type: txnType,
        amount: amt,
        payment_mode: isPaymentType ? paymentMode : undefined,
        transaction_date: txnDate.toISOString(),
        note: txnNote.trim() || undefined,
      });
      const successMsg =
        txnType === 'payment'
          ? 'Payment received recorded'
          : txnType === 'payment_send'
          ? 'Payment sent recorded'
          : 'Discount recorded';
      Toast.show({ type: 'success', text1: successMsg });
      setShowAddTxn(false);
      setTxnAmount('');
      setTxnNote('');
      setTxnDate(new Date());
      setTxnType('payment');
      setPaymentMode('cash');
      fetchLedger();
    } catch (e: any) {
      console.error('Save txn error:', e);
      Toast.show({ type: 'error', text1: 'Failed to save', text2: e?.message });
    } finally {
      setSavingTxn(false);
    }
  };

  const onChangeStart = (_: any, selected?: Date) => {
    setShowStartPicker(false);
    if (selected) setStartDate(startOfDay(selected));
  };
  const onChangeEnd = (_: any, selected?: Date) => {
    setShowEndPicker(false);
    if (selected) setEndDate(endOfDay(selected));
  };

  const renderEntry = (entry: LedgerEntry) => (
    <View key={`${entry.isTransaction ? 'txn' : 'bill'}-${entry.id}`} style={[styles.entryRow, entry.isTransaction && styles.entryRowTxn]}>
      <View style={styles.entryLeft}>
        <View style={[styles.entryDot, entry.isTransaction ? styles.dotTxn : (entry.debit > 0 ? styles.dotDebit : styles.dotCredit)]} />
        <View style={styles.entryInfo}>
          <View style={styles.entryLabelRow}>
            <Text style={[styles.entryLabel, entry.isTransaction && styles.entryLabelTxn]}>{entry.label}</Text>
            {entry.isTransaction && (
              <View style={styles.txnBadge}>
                <Text style={styles.txnBadgeText}>
                  {entry.type === 'payment' ? 'RCVD' : entry.type === 'payment_send' ? 'SENT' : 'DISC'}
                </Text>
              </View>
            )}
          </View>
          <Text style={styles.entryDate}>{`${formatDateDisplay(entry.bill_date)} · Vch #${entry.id}`}</Text>
          {entry.note ? <Text style={styles.entryNote} numberOfLines={1}>{entry.note}</Text> : null}
        </View>
      </View>
      <View style={styles.entryAmounts}>
        <Text style={[styles.entryAmount, entry.debit > 0 ? styles.debitText : styles.zeroText]}>
          {entry.debit > 0 ? formatCurrency(entry.debit, language) : '—'}
        </Text>
        <Text style={[styles.entryAmount, entry.credit > 0 ? styles.creditText : styles.zeroText]}>
          {entry.credit > 0 ? formatCurrency(entry.credit, language) : '—'}
        </Text>
      </View>
    </View>
  );

  const renderMonthGroup = (group: MonthGroup) => {
    const isCollapsed = collapsedMonths.has(group.monthKey);
    return (
      <View key={group.monthKey} style={styles.monthBlock}>
        <TouchableOpacity style={styles.monthHeader} onPress={() => toggleMonth(group.monthKey)} activeOpacity={0.7}>
          <View style={styles.monthHeaderLeft}>
            {isCollapsed
              ? <ChevronRight size={16} color={theme.colors.textSecondary} />
              : <ChevronDown size={16} color={theme.colors.textSecondary} />}
            <Text style={styles.monthTitle}>{group.monthLabel}</Text>
          </View>
          <View style={styles.monthSummary}>
            <Text style={[styles.monthAmount, styles.debitText]}>{formatCurrency(group.totalDebit, language)}</Text>
            <Text style={styles.monthSumDivider}> / </Text>
            <Text style={[styles.monthAmount, styles.creditText]}>{formatCurrency(group.totalCredit, language)}</Text>
          </View>
        </TouchableOpacity>

        {!isCollapsed && (
          <View style={styles.entriesContainer}>
            {group.entries.map(renderEntry)}
            <View style={styles.monthSubtotalRow}>
              <Text style={styles.subtotalLabel}>Month Total</Text>
              <View style={styles.subtotalAmounts}>
                <Text style={[styles.subtotalAmount, styles.debitText]}>{formatCurrency(group.totalDebit, language)}</Text>
                <Text style={[styles.subtotalAmount, styles.creditText]}>{formatCurrency(group.totalCredit, language)}</Text>
              </View>
            </View>
          </View>
        )}
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top']}>

        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <BookOpen size={20} color={theme.colors.accent} />
            <View style={styles.headerText}>
              <Text style={styles.headerTitle} numberOfLines={1} ellipsizeMode="tail">{party?.name ?? ''}</Text>
              <Text style={styles.headerSubtitle} numberOfLines={1} ellipsizeMode="tail">Ledger Account</Text>
            </View>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={[styles.exportBtn, exporting && { opacity: 0.6 }]}
              onPress={handleExport}
              disabled={exporting}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              {exporting
                ? <ActivityIndicator size="small" color="#FFF" />
                : <FileDown size={17} color="#FFF" />}
              <Text style={styles.exportBtnText}>PDF</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <X size={20} color={theme.colors.text} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Date Filter */}
        <View style={styles.filterCard}>
          <View style={styles.filterRow}>
            <View style={styles.filterItem}>
              <Text style={styles.filterLabel}>FROM</Text>
              <TouchableOpacity style={styles.dateButton} onPress={() => setShowStartPicker(true)}>
                <Calendar size={13} color={theme.colors.accent} />
                <Text style={styles.dateButtonText}>{formatDateDisplay(startDate.toISOString())}</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.filterDivider} />
            <View style={styles.filterItem}>
              <Text style={styles.filterLabel}>TO</Text>
              <TouchableOpacity style={styles.dateButton} onPress={() => setShowEndPicker(true)}>
                <Calendar size={13} color={theme.colors.accent} />
                <Text style={styles.dateButtonText}>{formatDateDisplay(endDate.toISOString())}</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.applyButton} onPress={fetchLedger}>
              <Text style={styles.applyButtonText}>Apply</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Column Headers */}
        <View style={styles.columnHeaders}>
          <Text style={styles.colHeader}>Particulars</Text>
          <View style={styles.colHeaderRight}>
            <Text style={[styles.colHeader, styles.debitText]}>Debit</Text>
            <Text style={[styles.colHeader, styles.creditText]}>Credit</Text>
          </View>
        </View>

        {/* Body */}
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
            <Text style={styles.loadingText}>Loading ledger...</Text>
          </View>
        ) : bills.length === 0 ? (
          <View style={styles.center}>
            <Scale size={48} color={theme.colors.border} />
            <Text style={styles.emptyTitle}>No Transactions Found</Text>
            <Text style={styles.emptySubtitle}>No records found for this party</Text>
          </View>
        ) : (
          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 100 }}
            showsVerticalScrollIndicator={false}
          >
            {/* Top row: Opening Balance */}
            <View style={styles.openingRow}>
              <View style={styles.openingLeft}>
                <View style={styles.openingBadge}>
                  <Text style={styles.openingBadgeText}>OPENING</Text>
                </View>
                <View style={styles.entryInfo}>
                  <Text style={styles.openingLabel}>Opening Balance</Text>
                  <Text style={styles.openingDate}>{`Prior to ${formatDateDisplay(startDate.toISOString())}`}</Text>
                </View>
              </View>
              <View style={styles.entryAmounts}>
                <Text style={[styles.entryAmount, openingDebit > 0 ? styles.debitText : styles.zeroText, styles.openingAmount]}>
                  {openingDebit > 0 ? formatCurrency(openingDebit, language) : '—'}
                </Text>
                <Text style={[styles.entryAmount, openingCredit > 0 ? styles.creditText : styles.zeroText, styles.openingAmount]}>
                  {openingCredit > 0 ? formatCurrency(openingCredit, language) : '—'}
                </Text>
              </View>
            </View>

            {monthGroups.length === 0 ? (
              <View style={styles.emptyRangeBlock}>
                <Text style={styles.emptyRangeTitle}>No Transactions in Selected Period</Text>
                <Text style={styles.emptyRangeSubtitle}>
                  {`All activity occurred prior to ${formatDateDisplay(startDate.toISOString())}`}
                </Text>
              </View>
            ) : (
              monthGroups.map(renderMonthGroup)
            )}

            {/* Grand Total */}
            <View style={styles.grandTotalCard}>
              <View style={styles.grandTotalRow}>
                <Text style={styles.grandTotalLabel}>Grand Total (Debit - Credit)</Text>
                <Text style={styles.grandTotalAmount}>
                  {formatSignedCurrency(grandDebit - grandCredit)}
                </Text>
              </View>
            </View>
          </ScrollView>
        )}

        {/* FAB: Add Payment / Discount */}
        <TouchableOpacity
          style={[styles.fab, loading && { opacity: 0.4 }]}
          onPress={() => setShowAddTxn(true)}
          disabled={loading}
          activeOpacity={0.85}
        >
          <Plus size={22} color="#FFF" />
        </TouchableOpacity>

        {/* Date Pickers */}
        {showStartPicker && (
          <DateTimePicker
            value={startDate}
            mode="date"
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            onChange={onChangeStart}
            maximumDate={endDate}
          />
        )}
        {showEndPicker && (
          <DateTimePicker
            value={endDate}
            mode="date"
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            onChange={onChangeEnd}
            minimumDate={startDate}
            maximumDate={new Date()}
          />
        )}

        {/* ── Add Transaction Bottom Sheet ───────────────────────────── */}
        <Modal
          visible={showAddTxn}
          animationType="slide"
          transparent
          onRequestClose={() => setShowAddTxn(false)}
        >
          <KeyboardAvoidingView
            style={styles.sheetOverlay}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <TouchableOpacity style={styles.sheetBackdrop} activeOpacity={1} onPress={() => setShowAddTxn(false)} />
            <View style={styles.sheetContainer}>
              {/* Sheet Handle */}
              <View style={styles.sheetHandle} />

              <View style={styles.sheetHeader}>
                <Text style={styles.sheetTitle}>Record Payment / Discount</Text>
                <TouchableOpacity onPress={() => setShowAddTxn(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                  <X size={20} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              </View>

              {/* Type Selector */}
              <View style={styles.typeRow}>
                {(
                  [
                    { key: 'payment', label: 'Received', Icon: ArrowDownLeft },
                    { key: 'payment_send', label: 'Send', Icon: ArrowUpRight },
                    { key: 'discount', label: 'Discount', Icon: Tag },
                  ] as const
                ).map(({ key, label, Icon }) => {
                  const isActive = txnType === key;
                  return (
                    <TouchableOpacity
                      key={key}
                      style={[styles.typeBtn, isActive && styles.typeBtnActive]}
                      onPress={() => setTxnType(key)}
                      activeOpacity={0.8}
                    >
                      <Icon size={15} color={isActive ? '#FFF' : theme.colors.textSecondary} />
                      <Text style={[styles.typeBtnText, isActive && styles.typeBtnTextActive]} numberOfLines={1}>
                        {label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Payment Method Selector (when Payment Receive or Payment Send is active) */}
              {(txnType === 'payment' || txnType === 'payment_send') && (
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>PAYMENT METHOD</Text>
                  <View style={styles.modeRow}>
                    {(
                      [
                        { key: 'cash', label: 'Cash' },
                        { key: 'upi', label: 'UPI' },
                        { key: 'cheque', label: 'Cheque' },
                        { key: 'bank_transfer', label: 'Bank Transfer' },
                      ] as const
                    ).map((m) => {
                      const isSelected = paymentMode === m.key;
                      return (
                        <TouchableOpacity
                          key={m.key}
                          style={[styles.modeChip, isSelected && styles.modeChipActive]}
                          onPress={() => setPaymentMode(m.key)}
                          activeOpacity={0.8}
                        >
                          <Text style={[styles.modeChipText, isSelected && styles.modeChipTextActive]}>
                            {m.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Amount */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>AMOUNT (₹)</Text>
                <TextInput
                  style={styles.amountInput}
                  value={txnAmount}
                  onChangeText={setTxnAmount}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={theme.colors.textSecondary}
                  returnKeyType="done"
                />
              </View>

              {/* Date */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>DATE</Text>
                <TouchableOpacity style={styles.datePickerBtn} onPress={() => setShowTxnDatePicker(true)}>
                  <Calendar size={14} color={theme.colors.accent} />
                  <Text style={styles.datePickerBtnText}>{formatDateDisplay(txnDate.toISOString())}</Text>
                </TouchableOpacity>
              </View>

              {/* Note */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>NOTE (OPTIONAL)</Text>
                <TextInput
                  style={styles.noteInput}
                  value={txnNote}
                  onChangeText={setTxnNote}
                  placeholder="Add a note..."
                  placeholderTextColor={theme.colors.textSecondary}
                  multiline
                  numberOfLines={2}
                  returnKeyType="done"
                />
              </View>

              {/* Save Button */}
              <TouchableOpacity
                style={[styles.saveBtn, savingTxn && { opacity: 0.6 }]}
                onPress={handleSaveTxn}
                disabled={savingTxn}
                activeOpacity={0.85}
              >
                {savingTxn
                  ? <ActivityIndicator size="small" color="#FFF" />
                  : (
                    <Text style={styles.saveBtnText}>
                      Save {txnType === 'payment' ? 'Payment Receive' : txnType === 'payment_send' ? 'Payment Send' : 'Discount'}
                    </Text>
                  )
                }
              </TouchableOpacity>

              {showTxnDatePicker && (
                <DateTimePicker
                  value={txnDate}
                  mode="date"
                  display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                  onChange={(_: any, d?: Date) => {
                    setShowTxnDatePicker(false);
                    if (d) setTxnDate(d);
                  }}
                  maximumDate={new Date()}
                />
              )}
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </SafeAreaView>
    </Modal>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container:        { flex: 1, backgroundColor: theme.colors.background },
  header:           { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.border, gap: 8 },
  headerLeft:       { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, flexShrink: 1 },
  headerText:       { flex: 1, flexShrink: 1 },
  headerTitle:      { fontSize: 18, fontWeight: '700', color: theme.colors.text },
  headerSubtitle:   { fontSize: 12, color: theme.colors.textSecondary, marginTop: 1 },
  headerActions:    { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  exportBtn:        { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: theme.colors.primary, paddingHorizontal: 12, paddingVertical: 8, borderRadius: theme.borderRadius.sm },
  exportBtnText:    { color: '#FFF', fontSize: 12, fontWeight: '700' },
  closeBtn:         { width: 36, height: 36, borderRadius: 18, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center' },

  filterCard:       { margin: theme.spacing.md, marginBottom: 0, backgroundColor: theme.colors.surface, borderRadius: theme.borderRadius.md, borderWidth: 1, borderColor: theme.colors.border, padding: theme.spacing.md },
  filterRow:        { flexDirection: 'row', alignItems: 'center', gap: 8 },
  filterItem:       { flex: 1 },
  filterLabel:      { fontSize: 10, fontWeight: '700', color: theme.colors.textSecondary, letterSpacing: 0.8, marginBottom: 4 },
  dateButton:       { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.colors.background, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.sm, paddingHorizontal: 8, paddingVertical: 8 },
  dateButtonText:   { fontSize: 11, color: theme.colors.text, fontWeight: '500' },
  filterDivider:    { width: 1, height: 36, backgroundColor: theme.colors.border, marginTop: 18 },
  applyButton:      { backgroundColor: theme.colors.primary, paddingHorizontal: 14, paddingVertical: 10, borderRadius: theme.borderRadius.sm, marginTop: 18, alignItems: 'center', justifyContent: 'center' },
  applyButtonText:  { color: '#FFF', fontSize: 13, fontWeight: '700' },

  columnHeaders:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: theme.spacing.md, paddingVertical: 10, marginTop: theme.spacing.sm, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  colHeader:        { fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.6 },
  colHeaderRight:   { flexDirection: 'row', gap: 20 },

  scrollArea:       { flex: 1 },

  monthBlock:       { marginHorizontal: theme.spacing.md, marginTop: theme.spacing.md, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.md, overflow: 'hidden' },
  monthHeader:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#F0F0F0', paddingHorizontal: theme.spacing.md, paddingVertical: 12 },
  monthHeaderLeft:  { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  monthTitle:       { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  monthSummary:     { flexDirection: 'row', alignItems: 'center' },
  monthAmount:      { fontSize: 12, fontWeight: '600' },
  monthSumDivider:  { fontSize: 12, color: theme.colors.textSecondary },

  entriesContainer: { backgroundColor: theme.colors.background },
  entryRow:         { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: theme.spacing.md, paddingVertical: 10, borderTopWidth: 1, borderTopColor: theme.colors.border },
  entryLeft:        { flexDirection: 'row', alignItems: 'flex-start', flex: 1, gap: 10 },
  entryDot:         { width: 8, height: 8, borderRadius: 4, marginTop: 4 },
  dotDebit:         { backgroundColor: theme.colors.error },
  dotCredit:        { backgroundColor: theme.colors.success },
  entryInfo:        { flex: 1 },
  entryLabel:       { fontSize: 13, fontWeight: '600', color: theme.colors.text },
  entryDate:        { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  entryNote:        { fontSize: 11, color: theme.colors.textSecondary, fontStyle: 'italic', marginTop: 2 },
  entryAmounts:     { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  entryAmount:      { fontSize: 12, fontWeight: '600', minWidth: 72, textAlign: 'right' },

  monthSubtotalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: theme.spacing.md, paddingVertical: 10, backgroundColor: '#FAFAFA', borderTopWidth: 1, borderTopColor: theme.colors.border },
  subtotalLabel:    { fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  subtotalAmounts:  { flexDirection: 'row', gap: 8 },
  subtotalAmount:   { fontSize: 12, fontWeight: '700', minWidth: 72, textAlign: 'right' },

  grandTotalCard:   { margin: theme.spacing.md, marginTop: theme.spacing.lg, backgroundColor: '#FFFFFF', borderRadius: theme.borderRadius.md, borderWidth: 1.5, borderColor: '#000000', padding: theme.spacing.md, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4 },
  grandTotalRow:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  grandTotalLabel:  { fontSize: 13, fontWeight: '700', color: '#000000', textTransform: 'uppercase', letterSpacing: 0.5 },
  grandTotalAmount: { fontSize: 18, fontWeight: '800', color: '#000000' },

  openingRow:       { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: theme.spacing.md, paddingVertical: 12, backgroundColor: '#F5F5F5', borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  openingLeft:      { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10 },
  openingBadge:     { backgroundColor: theme.colors.primary, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 4 },
  openingBadgeText: { fontSize: 9, fontWeight: '800', color: '#FFF', letterSpacing: 0.5 },
  openingLabel:     { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  openingDate:      { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  openingAmount:    { fontWeight: '700' },
  emptyRangeBlock:  { padding: theme.spacing.xl, alignItems: 'center', gap: 6 },
  emptyRangeTitle:  { fontSize: 14, fontWeight: '600', color: theme.colors.textSecondary },
  emptyRangeSubtitle:{ fontSize: 12, color: theme.colors.textSecondary, textAlign: 'center' },

  debitText:        { color: theme.colors.error },
  creditText:       { color: theme.colors.success },
  zeroText:         { color: theme.colors.textSecondary },
  center:           { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, paddingBottom: 60 },
  loadingText:      { fontSize: 14, color: theme.colors.textSecondary, marginTop: 8 },
  emptyTitle:       { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  emptySubtitle:    { fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center' },

  // ── Transaction entry variants ───────────────────────────────────────────
  entryRowTxn:      { backgroundColor: '#F0FDF4' },
  entryLabelRow:    { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  entryLabelTxn:    { color: '#16a34a' },
  dotTxn:           { backgroundColor: '#16a34a' },
  txnBadge:         { backgroundColor: '#dcfce7', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4 },
  txnBadgeText:     { fontSize: 9, fontWeight: '800', color: '#15803d', letterSpacing: 0.4 },

  // ── FAB ─────────────────────────────────────────────────────────────────
  fab: {
    position: 'absolute',
    bottom: 28,
    right: 20,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 5,
  },

  // ── Bottom Sheet ─────────────────────────────────────────────────────────
  sheetOverlay:     { flex: 1, justifyContent: 'flex-end' },
  sheetBackdrop:    { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheetContainer:   { backgroundColor: '#FFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: theme.spacing.lg, paddingBottom: 36 },
  sheetHandle:      { width: 40, height: 4, borderRadius: 2, backgroundColor: '#E0E0E0', alignSelf: 'center', marginBottom: 16 },
  sheetHeader:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  sheetTitle:       { fontSize: 17, fontWeight: '700', color: theme.colors.text },

  typeRow:          { flexDirection: 'row', gap: 8, marginBottom: 20 },
  typeBtn:          { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 11, paddingHorizontal: 6, borderRadius: theme.borderRadius.md, borderWidth: 1.5, borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
  typeBtnActive:    { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  typeBtnText:      { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary, flexShrink: 1 },
  typeBtnTextActive:{ color: '#FFF' },

  fieldGroup:       { marginBottom: 16 },
  fieldLabel:       { fontSize: 10, fontWeight: '700', color: theme.colors.textSecondary, letterSpacing: 0.8, marginBottom: 6 },
  amountInput:      { fontSize: 22, fontWeight: '700', color: theme.colors.text, borderBottomWidth: 2, borderBottomColor: theme.colors.primary, paddingBottom: 8, paddingHorizontal: 2 },
  datePickerBtn:    { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.sm, paddingHorizontal: 12, paddingVertical: 10 },
  datePickerBtnText:{ fontSize: 14, color: theme.colors.text, fontWeight: '500' },
  noteInput:        { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: theme.colors.text, minHeight: 64, textAlignVertical: 'top' },

  saveBtn:          { backgroundColor: theme.colors.primary, paddingVertical: 15, borderRadius: theme.borderRadius.md, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  saveBtnText:      { color: '#FFF', fontSize: 16, fontWeight: '700' },

  modeRow:          { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  modeChip:         { paddingHorizontal: 14, paddingVertical: 8, borderRadius: theme.borderRadius.sm, backgroundColor: theme.colors.surface, borderWidth: 1.5, borderColor: theme.colors.border },
  modeChipActive:   { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  modeChipText:     { fontSize: 13, fontWeight: '600', color: theme.colors.textSecondary },
  modeChipTextActive:{ color: '#FFF' },
});

export default PartyLedgerModal;
