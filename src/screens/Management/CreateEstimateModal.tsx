import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ScrollView as RNScrollView,
  FlatList,
  ActivityIndicator,
  Platform,
  Modal,
  KeyboardAvoidingView,
  Alert,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import { FontAwesome } from '@expo/vector-icons';
import {
  ArrowLeft,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronDown,
  Search,
  X,
  Trash2,
  Percent,
  Plus,
  Package,
  Users,
  CheckCircle2,
} from 'lucide-react-native';
import { Text, TextInput } from '../../components';
import { theme } from '../../theme';
import { ProductService, PartyService, CategoryService } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { useCompany } from '../../context/CompanyContext';
import { exportBillPDF } from '../History/billPDF';
import type { PartySummary } from './PartyBillsModal';

interface Props {
  visible: boolean;
  party: PartySummary | null;
  onClose: () => void;
}

type EstimateType = 'sell' | 'purchase';

interface LineItem {
  id: string;
  product: any | null;
  quantity: string;
  price: string;
}

const uid = () => Math.random().toString(36).slice(2);

const CreateEstimateModal: React.FC<Props> = ({ visible, party, onClose }) => {
  const { t } = useLanguage();
  const { company } = useCompany();
  const insets = useSafeAreaInsets();

  const showInvoiceFreight = company === 'acp' || company === 'handles';

  // Core data
  const [type, setType] = useState<EstimateType>('sell');
  const [products, setProducts] = useState<any[]>([]);
  const [parties, setParties] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Form state
  const [selectedParty, setSelectedParty] = useState<any>(null);
  const [items, setItems] = useState<LineItem[]>([{ id: uid(), product: null, quantity: '', price: '' }]);
  const [discounts, setDiscounts] = useState<string[]>(['']);
  const [isGstBill, setIsGstBill] = useState(false);
  const [cgstPct, setCgstPct] = useState('');
  const [sgstPct, setSgstPct] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [freightCharges, setFreightCharges] = useState('');
  const [roundOff, setRoundOff] = useState('');
  const [note, setNote] = useState('');

  // Pickers
  const [modal, setModal] = useState<'none' | 'party' | { itemId: string }>('none');
  const [searchQuery, setSearchQuery] = useState('');

  // Quick Create Product Modal
  const [showCreateProductModal, setShowCreateProductModal] = useState(false);
  const [newProdName, setNewProdName] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdUnit, setNewProdUnit] = useState('');
  const [newProdCategoryId, setNewProdCategoryId] = useState<number | null>(null);
  const [newProdCategoryName, setNewProdCategoryName] = useState('');
  const [creatingProduct, setCreatingProduct] = useState(false);

  // Created estimate state (shows Share on WhatsApp view)
  const [createdEstimate, setCreatedEstimate] = useState<any | null>(null);
  const [sharingPdf, setSharingPdf] = useState(false);

  const partyRef = useRef(party);
  partyRef.current = party;
  const wasVisibleRef = useRef(false);

  const resetForm = useCallback(() => {
    setType('sell');
    setSelectedParty(partyRef.current ?? null);
    setItems([{ id: uid(), product: null, quantity: '', price: '' }]);
    setDiscounts(['']);
    setIsGstBill(false);
    setCgstPct('');
    setSgstPct('');
    setInvoiceNumber('');
    setFreightCharges('');
    setRoundOff('');
    setNote('');
    setModal('none');
    setSearchQuery('');
    setShowCreateProductModal(false);
    setCreatedEstimate(null);
  }, []);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [prodRes, entRes, catRes] = await Promise.all([
        ProductService.getProducts(),
        PartyService.getParties(),
        CategoryService.getCategories(),
      ]);
      setProducts(prodRes.data ?? []);
      setParties(entRes.data ?? []);
      setCategories(catRes.data ?? []);
    } catch {
      Toast.show({ type: 'error', text1: 'Fetch Failed', text2: 'Could not load products/parties' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible && !wasVisibleRef.current) {
      resetForm();
      fetchData();
    }
    wasVisibleRef.current = visible;
  }, [visible, resetForm, fetchData]);

  // Totals
  const itemSubtotals = items.map((item) => {
    const q = parseFloat(item.quantity) || 0;
    const p = parseFloat(item.price) || 0;
    return q * p;
  });
  const totalAmount = itemSubtotals.reduce((a, b) => a + b, 0);
  const netAmountAfterDiscount = discounts.reduce((acc, d) => {
    const pct = parseFloat(d) || 0;
    return acc * (1 - pct / 100);
  }, totalAmount);
  const cgstAmount = isGstBill ? netAmountAfterDiscount * ((parseFloat(cgstPct) || 0) / 100) : 0;
  const sgstAmount = isGstBill ? netAmountAfterDiscount * ((parseFloat(sgstPct) || 0) / 100) : 0;
  const freightAmount = showInvoiceFreight ? (parseFloat(freightCharges) || 0) : 0;
  const parsedRoundOff = parseFloat(roundOff);
  const roundOffAmount = Number.isFinite(parsedRoundOff) ? parsedRoundOff : 0;
  const subTotalBeforeRoundOff = netAmountAfterDiscount + cgstAmount + sgstAmount + freightAmount;
  const netAmount = Math.max(0, subTotalBeforeRoundOff + roundOffAmount);

  const discountSteps = (() => {
    const valid = discounts.filter((d) => (parseFloat(d) || 0) > 0);
    const steps: { label: string; amount: number; value: number }[] = [];
    let running = totalAmount;
    discounts.forEach((d, i) => {
      const pct = parseFloat(d) || 0;
      if (pct > 0) {
        const discAmount = running * (pct / 100);
        running -= discAmount;
        const label = valid.length > 1
          ? `${t.discountStep} ${i + 1} (${pct}%)`
          : `${t.discountStep} (${pct}%)`;
        steps.push({ label, amount: discAmount, value: running });
      }
    });
    return steps;
  })();

  const addItem = () =>
    setItems((prev) => [...prev, { id: uid(), product: null, quantity: '', price: '' }]);

  const removeItem = (id: string) =>
    setItems((prev) => (prev.length > 1 ? prev.filter((i) => i.id !== id) : prev));

  const updateItem = (id: string, patch: Partial<LineItem>) =>
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  const addDiscount = () => setDiscounts((prev) => [...prev, '']);
  const removeDiscount = (idx: number) =>
    setDiscounts((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : ['']));
  const updateDiscount = (idx: number, val: string) =>
    setDiscounts((prev) => prev.map((d, i) => (i === idx ? val : d)));

  const handleOpenCreateProduct = (initialName?: string) => {
    setNewProdName(initialName || searchQuery.trim() || '');
    setNewProdPrice('');
    setNewProdUnit('');
    setNewProdCategoryId(categories.length > 0 ? categories[0].id : null);
    setNewProdCategoryName('');
    setShowCreateProductModal(true);
  };

  const handleCreateProductSubmit = async () => {
    const trimmedName = newProdName.trim();
    if (!trimmedName) {
      Toast.show({ type: 'error', text1: 'Validation', text2: 'Please enter item name' });
      return;
    }
    const priceNum = parseFloat(newProdPrice);
    if (isNaN(priceNum) || priceNum <= 0) {
      Toast.show({ type: 'error', text1: 'Validation', text2: 'Please enter a valid price' });
      return;
    }

    let finalCatId = newProdCategoryId;
    if (!finalCatId && newProdCategoryName.trim()) {
      try {
        const catRes = await CategoryService.createCategory({ name: newProdCategoryName.trim() });
        finalCatId = catRes.data.id;
        setCategories((prev) => [...prev, catRes.data]);
      } catch {
        Toast.show({ type: 'error', text1: 'Failed', text2: 'Could not create category' });
        return;
      }
    }

    if (!finalCatId && categories.length > 0) {
      finalCatId = categories[0].id;
    }

    if (!finalCatId) {
      try {
        const catRes = await CategoryService.createCategory({ name: 'General' });
        finalCatId = catRes.data.id;
        setCategories((prev) => [...prev, catRes.data]);
      } catch {
        Toast.show({ type: 'error', text1: 'Failed', text2: 'Category is required' });
        return;
      }
    }

    try {
      setCreatingProduct(true);
      const res = await ProductService.createProduct({
        name: trimmedName,
        price: priceNum,
        quantity: 0,
        category_id: finalCatId!,
        unit: newProdUnit.trim() || undefined,
      });
      const created = res.data;
      setProducts((prev) => [created, ...prev]);

      if (modal !== 'none' && typeof modal === 'object') {
        const itemId = modal.itemId;
        updateItem(itemId, { product: created, price: priceNum.toString() });
      }

      Toast.show({ type: 'success', text1: 'Item Created', text2: `${created.name} created & selected` });
      setShowCreateProductModal(false);
      setModal('none');
      setSearchQuery('');
    } catch (err: any) {
      const msg = err?.response?.data?.error || err.message || 'Failed to create item';
      Toast.show({ type: 'error', text1: 'Failed', text2: msg });
    } finally {
      setCreatingProduct(false);
    }
  };

  const handleCreateEstimate = () => {
    if (!selectedParty) {
      Toast.show({ type: 'error', text1: 'Validation', text2: 'Please select a party' });
      return;
    }
    for (const item of items) {
      if (!item.product) {
        Toast.show({ type: 'error', text1: 'Validation', text2: 'Please select a product for every item' });
        return;
      }
      const q = parseFloat(item.quantity);
      const p = parseFloat(item.price);
      if (!q || q <= 0) {
        Toast.show({ type: 'error', text1: 'Validation', text2: `Invalid quantity for ${item.product.name}` });
        return;
      }
      if (!p || p <= 0) {
        Toast.show({ type: 'error', text1: 'Validation', text2: `Invalid price for ${item.product.name}` });
        return;
      }
    }

    if (isGstBill) {
      const cgst = parseFloat(cgstPct) || 0;
      const sgst = parseFloat(sgstPct) || 0;
      if (cgst < 0 || cgst > 100) {
        Toast.show({ type: 'error', text1: 'Validation', text2: 'CGST % must be between 0 and 100' });
        return;
      }
      if (sgst < 0 || sgst > 100) {
        Toast.show({ type: 'error', text1: 'Validation', text2: 'SGST % must be between 0 and 100' });
        return;
      }
    }

    const trimmedRoundOff = roundOff.trim();
    if (trimmedRoundOff !== '' && trimmedRoundOff !== '-' && trimmedRoundOff !== '+' && !Number.isFinite(parsedRoundOff)) {
      Toast.show({ type: 'error', text1: 'Validation', text2: 'Enter a valid Round Off amount (e.g. -0.50 or 0.50)' });
      return;
    }
    if (subTotalBeforeRoundOff + roundOffAmount < 0) {
      Toast.show({ type: 'error', text1: 'Validation', text2: 'Round off cannot make net amount negative' });
      return;
    }

    const estimateNo = Math.floor(100000 + Math.random() * 900000);
    const estimateObj = {
      id: estimateNo,
      company_bill_no: estimateNo,
      is_estimate: true,
      type,
      party_id: selectedParty.id,
      parties: { id: selectedParty.id, name: selectedParty.name },
      bill_date: new Date().toISOString(),
      total_amount: totalAmount,
      discounts: discounts.map((d) => parseFloat(d) || 0).filter((d) => d > 0),
      net_amount: netAmount,
      is_gst_bill: isGstBill,
      cgst_percent: isGstBill ? (parseFloat(cgstPct) || 0) : 0,
      sgst_percent: isGstBill ? (parseFloat(sgstPct) || 0) : 0,
      invoice_number: showInvoiceFreight && invoiceNumber.trim() ? invoiceNumber.trim() : null,
      freight_charges: showInvoiceFreight && freightAmount > 0 ? freightAmount : 0,
      round_off: roundOffAmount,
      note: note.trim() || null,
      bill_items: items.map((item, idx) => {
        const q = parseFloat(item.quantity);
        const p = parseFloat(item.price);
        return {
          id: idx + 1,
          product_id: item.product.id,
          quantity: q,
          price: p,
          sub_total: q * p,
          products: item.product,
        };
      }),
      payments: [],
      total_paid: 0,
      outstanding: 0,
    };

    setCreatedEstimate(estimateObj);
    Toast.show({
      type: 'success',
      text1: 'Estimate Created',
      text2: `Net amount ₹${netAmount.toFixed(2)} (ledger unchanged)`,
    });
  };

  const handleShareWhatsApp = async () => {
    if (!createdEstimate || sharingPdf) return;
    try {
      setSharingPdf(true);
      await exportBillPDF(createdEstimate);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not generate estimate PDF.');
    } finally {
      setSharingPdf(false);
    }
  };

  const filteredParties = parties.filter((p) =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const filteredProducts = products.filter((p) =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={onClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <ArrowLeft size={20} color={theme.colors.text} />
          </TouchableOpacity>
          <View style={styles.headerTextWrap}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Create Estimate
            </Text>
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {selectedParty?.name || 'Draft estimate (does not update ledger)'}
            </Text>
          </View>
          <View style={styles.estimateBadge}>
            <Text style={styles.estimateBadgeText}>NO LEDGER</Text>
          </View>
        </View>

        {loading && products.length === 0 ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        ) : createdEstimate ? (
          /* ── Post-creation screen with Share on WhatsApp ── */
          <ScrollView contentContainerStyle={styles.createdContent}>
            <View style={styles.successCard}>
              <CheckCircle2 size={44} color={theme.colors.success} />
              <Text style={styles.successTitle}>Estimate Ready</Text>
              <Text style={styles.successSub}>
                Estimate #{createdEstimate.invoice_number || `EST-${createdEstimate.id}`} created for{' '}
                {createdEstimate.parties?.name}. Ledger and stock were not updated.
              </Text>
            </View>

            <View style={styles.summaryCard}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>{t.party}</Text>
                <Text style={styles.summaryValue}>{createdEstimate.parties?.name}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Items</Text>
                <Text style={styles.summaryValue}>{createdEstimate.bill_items.length}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>{t.totalBeforeDiscount}</Text>
                <Text style={styles.summaryValue}>
                  ₹{Number(createdEstimate.total_amount).toFixed(2)}
                </Text>
              </View>
              {Number(createdEstimate.round_off || 0) !== 0 && (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Round Off</Text>
                  <Text style={styles.summaryValue}>
                    {Number(createdEstimate.round_off) < 0
                      ? `- ₹${Math.abs(Number(createdEstimate.round_off)).toFixed(2)}`
                      : `+ ₹${Number(createdEstimate.round_off).toFixed(2)}`}
                  </Text>
                </View>
              )}
              <View style={[styles.summaryRow, styles.summaryTotal]}>
                <Text style={styles.summaryTotalLabel}>{t.netAmount}</Text>
                <Text style={styles.summaryTotalValue}>
                  ₹{Number(createdEstimate.net_amount).toFixed(2)}
                </Text>
              </View>
            </View>

            <View style={styles.createdItemsBox}>
              <Text style={styles.sectionTitle}>{t.itemsLabel}</Text>
              {createdEstimate.bill_items.map((bi: any) => (
                <View key={bi.id} style={styles.createdItemRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.createdItemName}>{bi.products?.name}</Text>
                    <Text style={styles.createdItemMeta}>
                      {bi.quantity} × ₹{Number(bi.price).toFixed(2)}
                    </Text>
                  </View>
                  <Text style={styles.createdItemAmt}>
                    ₹{Number(bi.sub_total).toFixed(2)}
                  </Text>
                </View>
              ))}
            </View>

            {/* Share on WhatsApp button */}
            <TouchableOpacity
              style={[styles.whatsappBtn, sharingPdf && { opacity: 0.7 }]}
              onPress={handleShareWhatsApp}
              disabled={sharingPdf}
              activeOpacity={0.85}
            >
              {sharingPdf ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <FontAwesome name="whatsapp" size={22} color="#fff" />
              )}
              <Text style={styles.whatsappBtnText}>
                {sharingPdf ? 'Generating PDF...' : 'Share on WhatsApp'}
              </Text>
            </TouchableOpacity>

            <View style={styles.createdActionsRow}>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={resetForm}
                activeOpacity={0.8}
              >
                <Text style={styles.secondaryBtnText}>Create Another</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.doneBtn}
                onPress={onClose}
                activeOpacity={0.8}
              >
                <Text style={styles.doneBtnText}>{t.done}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        ) : (
          /* ── Estimate Form (same as Bill Creation) ── */
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
          >
            {/* Type selector */}
            <View style={styles.typeSection}>
              <Text style={styles.label}>{t.typeLabel}</Text>
              <View style={styles.typeRow}>
                {(
                  [
                    { key: 'sell' as EstimateType, label: t.sell, Icon: ArrowUpRight },
                    { key: 'purchase' as EstimateType, label: t.purchase, Icon: ArrowDownLeft },
                  ]
                ).map((bt) => {
                  const isSelected = type === bt.key;
                  const Icon = bt.Icon;
                  return (
                    <TouchableOpacity
                      key={bt.key}
                      style={[styles.typeCard, isSelected && styles.typeCardActive]}
                      onPress={() => setType(bt.key)}
                      activeOpacity={0.75}
                    >
                      <View style={[styles.typeIconContainer, isSelected && styles.typeIconContainerActive]}>
                        <Icon size={16} color={isSelected ? '#FFFFFF' : theme.colors.primary} />
                      </View>
                      <Text style={[styles.typeText, isSelected && styles.typeTextActive]}>
                        {bt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Party picker */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>{t.party} *</Text>
              <TouchableOpacity
                style={styles.picker}
                onPress={() => { setSearchQuery(''); setModal('party'); }}
              >
                <Text style={[styles.pickerText, selectedParty && { color: theme.colors.text }]}>
                  {selectedParty ? selectedParty.name : t.selectParty}
                </Text>
                <ChevronDown size={20} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Line items */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{t.itemsLabel}</Text>
              <TouchableOpacity style={styles.addBtn} onPress={addItem}>
                <Plus size={14} color={theme.colors.primary} />
                <Text style={styles.addBtnText}>{t.addItem.replace(/^\+\s*/, '')}</Text>
              </TouchableOpacity>
            </View>

            {items.map((item, idx) => (
              <View key={item.id} style={styles.itemCard}>
                <View style={styles.itemHeader}>
                  <Text style={styles.itemNumber}>Item {idx + 1}</Text>
                  {items.length > 1 && (
                    <TouchableOpacity onPress={() => removeItem(item.id)}>
                      <Trash2 size={16} color={theme.colors.error} />
                    </TouchableOpacity>
                  )}
                </View>

                <TouchableOpacity
                  style={styles.picker}
                  onPress={() => { setSearchQuery(''); setModal({ itemId: item.id }); }}
                >
                  <Text style={[styles.pickerText, item.product && { color: theme.colors.text }]}>
                    {item.product ? `${item.product.name} (${t.stock}: ${item.product.quantity})` : t.selectProduct}
                  </Text>
                  <ChevronDown size={18} color={theme.colors.textSecondary} />
                </TouchableOpacity>

                <View style={styles.row}>
                  <View style={[styles.inputGroup, { flex: 1 }]}>
                    <Text style={styles.label}>{t.quantity}</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="0"
                      keyboardType="numeric"
                      value={item.quantity}
                      onChangeText={(v) => updateItem(item.id, { quantity: v })}
                      placeholderTextColor={theme.colors.textSecondary}
                    />
                  </View>
                  <View style={[styles.inputGroup, { flex: 1 }]}>
                    <Text style={styles.label}>{t.price}</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="0.00"
                      keyboardType="numeric"
                      value={item.price}
                      onChangeText={(v) => updateItem(item.id, { price: v })}
                      placeholderTextColor={theme.colors.textSecondary}
                    />
                  </View>
                </View>

                {item.product && item.quantity && item.price && (
                  <Text style={styles.subTotalHint}>
                    Subtotal: ₹{((parseFloat(item.quantity) || 0) * (parseFloat(item.price) || 0)).toFixed(2)}
                  </Text>
                )}
              </View>
            ))}

            {/* GST Bill */}
            <View style={styles.gstSection}>
              <TouchableOpacity
                style={styles.gstCheckboxRow}
                onPress={() => {
                  setIsGstBill((prev) => !prev);
                  if (isGstBill) { setCgstPct(''); setSgstPct(''); }
                }}
                activeOpacity={0.7}
              >
                <View style={[styles.checkbox, isGstBill && styles.checkboxChecked]}>
                  {isGstBill && <Text style={styles.checkboxTick}>✓</Text>}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.gstCheckboxLabel}>GST Estimate</Text>
                  <Text style={styles.gstCheckboxSub}>Enable to include CGST & SGST</Text>
                </View>
                {isGstBill && (
                  <View style={styles.gstActiveBadge}>
                    <Text style={styles.gstActiveBadgeText}>Active</Text>
                  </View>
                )}
              </TouchableOpacity>

              {isGstBill && (
                <View style={[styles.row, { marginTop: 4, paddingHorizontal: 14, paddingBottom: 14 }]}>
                  <View style={[styles.inputGroup, { flex: 1 }]}>
                    <Text style={styles.label}>CGST %</Text>
                    <View style={styles.gstInputWrap}>
                      <TextInput
                        style={[styles.input, { flex: 1 }]}
                        placeholder="0"
                        keyboardType="numeric"
                        value={cgstPct}
                        onChangeText={setCgstPct}
                        placeholderTextColor={theme.colors.textSecondary}
                      />
                      <Percent size={16} color={theme.colors.textSecondary} style={{ marginLeft: 8 }} />
                    </View>
                    {cgstPct !== '' && cgstAmount > 0 && (
                      <Text style={styles.gstAmountHint}>+ ₹{cgstAmount.toFixed(2)}</Text>
                    )}
                  </View>
                  <View style={[styles.inputGroup, { flex: 1 }]}>
                    <Text style={styles.label}>SGST %</Text>
                    <View style={styles.gstInputWrap}>
                      <TextInput
                        style={[styles.input, { flex: 1 }]}
                        placeholder="0"
                        keyboardType="numeric"
                        value={sgstPct}
                        onChangeText={setSgstPct}
                        placeholderTextColor={theme.colors.textSecondary}
                      />
                      <Percent size={16} color={theme.colors.textSecondary} style={{ marginLeft: 8 }} />
                    </View>
                    {sgstPct !== '' && sgstAmount > 0 && (
                      <Text style={styles.gstAmountHint}>+ ₹{sgstAmount.toFixed(2)}</Text>
                    )}
                  </View>
                </View>
              )}
            </View>

            {/* Estimate No. & Freight (ACP / Handles) */}
            {showInvoiceFreight && (
              <View style={styles.invoiceFreightSection}>
                <View style={styles.invoiceFreightHeader}>
                  <Text style={styles.sectionTitle}>Reference & Freight</Text>
                  <View style={styles.optionalBadge}>
                    <Text style={styles.optionalBadgeText}>Optional</Text>
                  </View>
                </View>
                <View style={styles.row}>
                  <View style={[styles.inputGroup, { flex: 1.4 }]}>
                    <Text style={styles.label}>Estimate No.</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. EST-2026-001"
                      value={invoiceNumber}
                      onChangeText={setInvoiceNumber}
                      placeholderTextColor={theme.colors.textSecondary}
                      autoCapitalize="characters"
                    />
                  </View>
                  <View style={[styles.inputGroup, { flex: 1 }]}>
                    <Text style={styles.label}>Freight (₹)</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="0.00"
                      keyboardType="numeric"
                      value={freightCharges}
                      onChangeText={setFreightCharges}
                      placeholderTextColor={theme.colors.textSecondary}
                    />
                  </View>
                </View>
              </View>
            )}

            {/* Discounts */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{t.discountPercent}</Text>
              <TouchableOpacity style={styles.addBtn} onPress={addDiscount}>
                <Plus size={14} color={theme.colors.primary} />
                <Text style={styles.addBtnText}>{t.addDiscount.replace(/^\+\s*/, '')}</Text>
              </TouchableOpacity>
            </View>

            {discounts.map((d, idx) => (
              <View key={idx} style={styles.discountRow}>
                <Text style={styles.discountLabel}>{t.discountStep} {idx + 1}</Text>
                <View style={styles.discountInputWrap}>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    placeholder="0"
                    keyboardType="numeric"
                    value={d}
                    onChangeText={(v) => updateDiscount(idx, v)}
                    placeholderTextColor={theme.colors.textSecondary}
                  />
                  <Percent size={16} color={theme.colors.textSecondary} style={{ marginLeft: 8 }} />
                </View>
                {discounts.length > 1 && (
                  <TouchableOpacity onPress={() => removeDiscount(idx)} style={styles.removeDiscountBtn}>
                    <X size={14} color={theme.colors.error} />
                  </TouchableOpacity>
                )}
              </View>
            ))}

            {/* Note */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>{t.note}</Text>
              <TextInput
                style={[styles.input, { minHeight: 48 }]}
                placeholder="Optional note..."
                value={note}
                onChangeText={setNote}
                placeholderTextColor={theme.colors.textSecondary}
                multiline
                scrollEnabled={false}
              />
            </View>

            {/* Round Off */}
            <View style={styles.inputGroup}>
              <View style={styles.roundOffHeader}>
                <Text style={styles.label}>Round Off</Text>
                <Text style={styles.roundOffHint}>Use - for negative (e.g. -0.50)</Text>
              </View>
              <TextInput
                style={styles.input}
                placeholder="0.00 (or -0.50)"
                keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
                value={roundOff}
                onChangeText={(v) => setRoundOff(v.replace(/[^0-9.\-+]/g, ''))}
                placeholderTextColor={theme.colors.textSecondary}
              />
            </View>

            {/* Summary */}
            <View style={styles.summaryCard}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>{t.totalBeforeDiscount}</Text>
                <Text style={styles.summaryValue}>₹{totalAmount.toFixed(2)}</Text>
              </View>
              {discountSteps.map((step, i) => (
                <View key={i} style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>{step.label}</Text>
                  <Text style={styles.summaryValue}>- ₹{step.amount.toFixed(2)}</Text>
                </View>
              ))}
              {showInvoiceFreight && freightAmount > 0 && (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Freight Charges</Text>
                  <Text style={[styles.summaryValue, { color: '#6366F1' }]}>+ ₹{freightAmount.toFixed(2)}</Text>
                </View>
              )}
              {isGstBill && (cgstAmount > 0 || sgstAmount > 0) && (
                <>
                  {cgstAmount > 0 && (
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>CGST ({parseFloat(cgstPct) || 0}%)</Text>
                      <Text style={[styles.summaryValue, { color: '#F59E0B' }]}>+ ₹{cgstAmount.toFixed(2)}</Text>
                    </View>
                  )}
                  {sgstAmount > 0 && (
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>SGST ({parseFloat(sgstPct) || 0}%)</Text>
                      <Text style={[styles.summaryValue, { color: '#F59E0B' }]}>+ ₹{sgstAmount.toFixed(2)}</Text>
                    </View>
                  )}
                </>
              )}
              {roundOffAmount !== 0 && (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Round Off</Text>
                  <Text style={styles.summaryValue}>
                    {roundOffAmount < 0
                      ? `- ₹${Math.abs(roundOffAmount).toFixed(2)}`
                      : `+ ₹${roundOffAmount.toFixed(2)}`}
                  </Text>
                </View>
              )}
              <View style={[styles.summaryRow, styles.summaryTotal]}>
                <Text style={styles.summaryTotalLabel}>{t.netAmount}</Text>
                <Text style={styles.summaryTotalValue}>₹{netAmount.toFixed(2)}</Text>
              </View>
            </View>

            {/* Submit Estimate */}
            <TouchableOpacity style={styles.submitBtn} onPress={handleCreateEstimate} activeOpacity={0.85}>
              <Text style={styles.submitText}>Create Estimate</Text>
            </TouchableOpacity>
          </ScrollView>
        )}

        {/* Party Picker Overlay */}
        {modal === 'party' && (
          <View style={styles.modalOverlay}>
            <SafeAreaView style={styles.modalContainer}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{t.selectParty}</Text>
                <TouchableOpacity onPress={() => setModal('none')}>
                  <X size={24} color={theme.colors.text} />
                </TouchableOpacity>
              </View>
              <View style={styles.modalSearch}>
                <Search size={18} color={theme.colors.textSecondary} />
                <TextInput
                  style={styles.modalSearchInput}
                  placeholder={t.searchByName}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchQuery('')}>
                    <X size={16} color={theme.colors.textSecondary} />
                  </TouchableOpacity>
                )}
              </View>
              <FlatList
                data={filteredParties}
                keyExtractor={(i) => String(i.id)}
                contentContainerStyle={{ paddingHorizontal: theme.spacing.lg, paddingBottom: 40 }}
                ListEmptyComponent={<Text style={styles.emptyText}>{t.noPartyFound}</Text>}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.modalItem}
                    onPress={() => { setSelectedParty(item); setModal('none'); }}
                  >
                    <Text style={styles.modalItemName}>{item.name}</Text>
                  </TouchableOpacity>
                )}
              />
            </SafeAreaView>
          </View>
        )}

        {/* Product Picker Overlay */}
        {modal !== 'none' && typeof modal === 'object' && (
          <View style={styles.modalOverlay}>
            <SafeAreaView style={styles.modalContainer}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{t.selectProduct}</Text>
                <TouchableOpacity onPress={() => setModal('none')}>
                  <X size={24} color={theme.colors.text} />
                </TouchableOpacity>
              </View>
              <View style={styles.modalSearch}>
                <Search size={18} color={theme.colors.textSecondary} />
                <TextInput
                  style={styles.modalSearchInput}
                  placeholder={t.searchProduct}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchQuery('')}>
                    <X size={16} color={theme.colors.textSecondary} />
                  </TouchableOpacity>
                )}
              </View>
              <FlatList
                data={filteredProducts}
                keyExtractor={(i) => String(i.id)}
                contentContainerStyle={{ paddingHorizontal: theme.spacing.lg, paddingBottom: 40 }}
                ListHeaderComponent={
                  searchQuery.trim().length > 0 &&
                  !filteredProducts.some((p) => p.name.toLowerCase() === searchQuery.trim().toLowerCase()) ? (
                    <TouchableOpacity
                      style={styles.createItemQuickRow}
                      onPress={() => handleOpenCreateProduct(searchQuery.trim())}
                      activeOpacity={0.7}
                    >
                      <View style={styles.createItemQuickIcon}>
                        <Plus size={16} color={theme.colors.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.createItemQuickTitle}>+ Create "{searchQuery.trim()}"</Text>
                        <Text style={styles.createItemQuickSub}>Tap to add as a new item</Text>
                      </View>
                    </TouchableOpacity>
                  ) : undefined
                }
                ListEmptyComponent={
                  searchQuery.trim().length > 0 ? (
                    <View style={styles.noResultsBox}>
                      <Package size={38} color={theme.colors.textSecondary} />
                      <Text style={styles.noResultsTitle}>{t.noItemsFound}</Text>
                      <Text style={styles.noResultsSub}>
                        {`No item matches "${searchQuery.trim()}". Create it now to proceed.`}
                      </Text>
                      <TouchableOpacity
                        style={styles.createItemPromptBtn}
                        onPress={() => handleOpenCreateProduct(searchQuery.trim())}
                        activeOpacity={0.8}
                      >
                        <Plus size={16} color="#FFF" />
                        <Text style={styles.createItemPromptBtnText}>Create "{searchQuery.trim()}"</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <Text style={styles.emptyText}>{t.noItemsFound}</Text>
                  )
                }
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.modalItem}
                    onPress={() => {
                      updateItem(modal.itemId, {
                        product: item,
                        price: parseFloat(item.price).toString(),
                      });
                      setModal('none');
                    }}
                  >
                    <Text style={styles.modalItemName}>{item.name}</Text>
                    <Text style={styles.modalItemSub}>
                      {`${t.stock}: ${item.quantity}  •  ₹${parseFloat(item.price).toFixed(2)}`}
                    </Text>
                  </TouchableOpacity>
                )}
              />
            </SafeAreaView>
          </View>
        )}

        {/* Quick Create Product Modal */}
        <Modal
          visible={showCreateProductModal}
          animationType="slide"
          transparent
          statusBarTranslucent
          onRequestClose={() => setShowCreateProductModal(false)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.quickCreateOverlay}
          >
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={() => setShowCreateProductModal(false)}
            />
            <View style={[styles.quickCreateCard, { paddingBottom: Math.max(insets.bottom, 16) + 20 }]}>
              <View style={styles.quickCreateHeader}>
                <View>
                  <Text style={styles.quickCreateTitle}>New Item</Text>
                  <Text style={styles.quickCreateSubtitle}>Register and select for this estimate</Text>
                </View>
                <TouchableOpacity onPress={() => setShowCreateProductModal(false)}>
                  <X size={20} color={theme.colors.text} />
                </TouchableOpacity>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>{t.productName || 'Item Name'} *</Text>
                <TextInput
                  style={styles.input}
                  value={newProdName}
                  onChangeText={setNewProdName}
                  placeholder="Item name..."
                  placeholderTextColor={theme.colors.textSecondary}
                />
              </View>

              <View style={styles.row}>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.label}>{t.price} (₹) *</Text>
                  <TextInput
                    style={styles.input}
                    value={newProdPrice}
                    onChangeText={setNewProdPrice}
                    placeholder="0.00"
                    placeholderTextColor={theme.colors.textSecondary}
                    keyboardType="numeric"
                  />
                </View>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.label}>{t.unit || 'Unit'}</Text>
                  <TextInput
                    style={styles.input}
                    value={newProdUnit}
                    onChangeText={setNewProdUnit}
                    placeholder="e.g. pcs, sqft"
                    placeholderTextColor={theme.colors.textSecondary}
                  />
                </View>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>{t.category} *</Text>
                {categories.length > 0 ? (
                  <RNScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {categories.map((cat: any) => {
                      const isSel = newProdCategoryId === cat.id;
                      return (
                        <TouchableOpacity
                          key={cat.id}
                          style={[styles.catChip, isSel && styles.catChipActive]}
                          onPress={() => setNewProdCategoryId(cat.id)}
                        >
                          <Text style={[styles.catChipText, isSel && styles.catChipTextActive]}>
                            {cat.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </RNScrollView>
                ) : (
                  <TextInput
                    style={styles.input}
                    value={newProdCategoryName}
                    onChangeText={setNewProdCategoryName}
                    placeholder="Enter category name..."
                    placeholderTextColor={theme.colors.textSecondary}
                  />
                )}
              </View>

              <View style={styles.quickCreateActions}>
                <TouchableOpacity
                  style={styles.quickCreateCancelBtn}
                  onPress={() => setShowCreateProductModal(false)}
                >
                  <Text style={styles.quickCreateCancelText}>{t.discard}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.quickCreateSubmitBtn, creatingProduct && { opacity: 0.7 }]}
                  onPress={handleCreateProductSubmit}
                  disabled={creatingProduct}
                >
                  {creatingProduct ? (
                    <ActivityIndicator color="#FFF" />
                  ) : (
                    <Text style={styles.quickCreateSubmitText}>{t.createItem}</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </SafeAreaView>
      </GestureHandlerRootView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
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
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextWrap: { flex: 1, flexShrink: 1 },
  headerTitle: { fontSize: 17, fontWeight: '700', color: theme.colors.text },
  headerSubtitle: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 1 },
  estimateBadge: {
    backgroundColor: theme.colors.primary + '12',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: theme.colors.primary + '25',
  },
  estimateBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.primary,
    letterSpacing: 0.4,
  },

  content: { padding: theme.spacing.lg, paddingBottom: 40 },
  typeSection: { marginBottom: theme.spacing.md },
  label: {
    ...theme.typography.caption,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: theme.colors.textSecondary,
    marginBottom: 6,
    letterSpacing: 0.4,
  },
  typeRow: { flexDirection: 'row', gap: 10 },
  typeCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.surface,
    padding: 12,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
  },
  typeCardActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  typeIconContainer: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  typeIconContainerActive: { backgroundColor: 'rgba(255,255,255,0.2)' },
  typeText: { fontSize: 13, fontWeight: '600', color: theme.colors.text },
  typeTextActive: { color: '#FFFFFF', fontWeight: '700' },

  inputGroup: { marginBottom: theme.spacing.md },
  picker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    padding: 12,
    marginBottom: 6,
  },
  pickerText: { ...theme.typography.body, color: theme.colors.textSecondary, flex: 1 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  sectionTitle: {
    ...theme.typography.caption,
    fontWeight: '800',
    textTransform: 'uppercase',
    color: theme.colors.textSecondary,
    letterSpacing: 0.5,
  },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, paddingHorizontal: 8 },
  addBtnText: { fontSize: 13, fontWeight: '700', color: theme.colors.primary },
  itemCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  itemNumber: { ...theme.typography.caption, fontWeight: '700', color: theme.colors.primary },
  row: { flexDirection: 'row', gap: theme.spacing.md },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    ...theme.typography.body,
    color: theme.colors.text,
  },
  subTotalHint: { ...theme.typography.caption, textAlign: 'right', color: theme.colors.primary, fontWeight: '600', marginTop: 4 },

  gstSection: {
    marginBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  gstCheckboxRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: theme.colors.border,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxChecked: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  checkboxTick: { color: '#fff', fontSize: 13, fontWeight: '800', lineHeight: 16 },
  gstCheckboxLabel: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  gstCheckboxSub: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 1, fontWeight: '500' },
  gstActiveBadge: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#6EE7B7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  gstActiveBadgeText: { fontSize: 11, fontWeight: '700', color: '#059669', textTransform: 'uppercase' },
  gstInputWrap: { flexDirection: 'row', alignItems: 'center' },
  gstAmountHint: { ...theme.typography.caption, color: '#F59E0B', fontWeight: '700', marginTop: 4, textAlign: 'right' },

  invoiceFreightSection: {
    marginBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 14,
  },
  invoiceFreightHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  optionalBadge: {
    backgroundColor: theme.colors.border,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
  },
  optionalBadgeText: { fontSize: 10, fontWeight: '700', color: theme.colors.textSecondary, textTransform: 'uppercase' },

  discountRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md, marginBottom: theme.spacing.sm },
  discountLabel: { ...theme.typography.body, width: 90, color: theme.colors.textSecondary },
  discountInputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  removeDiscountBtn: { padding: 6 },

  summaryCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    gap: 10,
    marginBottom: theme.spacing.lg,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { ...theme.typography.body, color: theme.colors.textSecondary, flex: 1 },
  summaryValue: { ...theme.typography.body, fontWeight: '600', color: theme.colors.text, textAlign: 'right' },
  summaryTotal: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: 10,
    marginTop: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryTotalLabel: { ...theme.typography.body, fontWeight: '700', color: '#000000', flex: 1 },
  summaryTotalValue: { ...theme.typography.h2, fontWeight: '800', color: '#000000', textAlign: 'right' },

  submitBtn: {
    backgroundColor: theme.colors.primary,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  submitText: { color: '#fff', fontWeight: '700', fontSize: 16 },

  // Post-creation view
  createdContent: { padding: theme.spacing.lg, gap: 16, paddingBottom: 40 },
  successCard: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.lg,
    alignItems: 'center',
    gap: 8,
  },
  successTitle: { fontSize: 20, fontWeight: '800', color: theme.colors.text },
  successSub: { fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center', lineHeight: 19 },
  createdItemsBox: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
    gap: 10,
  },
  createdItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  createdItemName: { fontSize: 14, fontWeight: '600', color: theme.colors.text },
  createdItemMeta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  createdItemAmt: { fontSize: 14, fontWeight: '700', color: theme.colors.text },

  whatsappBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#25D366',
    paddingVertical: 15,
    borderRadius: theme.borderRadius.md,
  },
  whatsappBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  createdActionsRow: { flexDirection: 'row', gap: 12 },
  secondaryBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
  },
  secondaryBtnText: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  doneBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
  },
  doneBtnText: { fontSize: 14, fontWeight: '700', color: '#fff' },

  // Picker modals
  modalOverlay: { ...StyleSheet.absoluteFill, backgroundColor: theme.colors.background, zIndex: 1000 },
  modalContainer: { flex: 1, backgroundColor: theme.colors.background },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
  },
  modalTitle: { ...theme.typography.h2 },
  modalSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    marginHorizontal: theme.spacing.lg,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: theme.spacing.md,
  },
  modalSearchInput: { flex: 1, height: 48, marginLeft: theme.spacing.sm, ...theme.typography.body },
  modalItem: { padding: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  modalItemName: { ...theme.typography.body, fontWeight: '600' },
  modalItemSub: { ...theme.typography.caption, color: theme.colors.textSecondary, marginTop: 2, textTransform: 'capitalize' },
  emptyText: { ...theme.typography.caption, textAlign: 'center', marginTop: 40, color: theme.colors.textSecondary },

  // Quick Create Product
  createItemQuickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.surface,
    padding: 14,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    borderStyle: 'dashed',
    marginBottom: 12,
  },
  createItemQuickIcon: {
    width: 32,
    height: 32,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  createItemQuickTitle: { ...theme.typography.body, fontWeight: '700', color: theme.colors.primary },
  createItemQuickSub: { ...theme.typography.caption, color: theme.colors.textSecondary, marginTop: 2 },
  noResultsBox: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 20, gap: 10 },
  noResultsTitle: { ...theme.typography.h3, color: theme.colors.text, textAlign: 'center', marginTop: 8 },
  noResultsSub: { ...theme.typography.caption, fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center', maxWidth: 280 },
  createItemPromptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: theme.borderRadius.md,
    marginTop: 10,
  },
  createItemPromptBtnText: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  quickCreateOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.45)' },
  quickCreateCard: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: theme.spacing.xl,
  },
  quickCreateHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: theme.spacing.lg },
  quickCreateTitle: { ...theme.typography.h2, color: theme.colors.text },
  quickCreateSubtitle: { ...theme.typography.caption, color: theme.colors.textSecondary, marginTop: 2 },
  catChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  catChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  catChipText: { ...theme.typography.caption, fontWeight: '600', color: theme.colors.textSecondary },
  catChipTextActive: { color: '#FFF', fontWeight: '700' },
  quickCreateActions: { flexDirection: 'row', gap: 12, marginTop: theme.spacing.md },
  quickCreateCancelBtn: {
    flex: 1,
    padding: 14,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
  },
  quickCreateCancelText: { ...theme.typography.body, fontWeight: '600', color: theme.colors.textSecondary },
  quickCreateSubmitBtn: {
    flex: 2,
    padding: 14,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
  },
  quickCreateSubmitText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  roundOffHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  roundOffHint: { fontSize: 11, color: theme.colors.textSecondary, marginBottom: 6 },
});

export default CreateEstimateModal;
