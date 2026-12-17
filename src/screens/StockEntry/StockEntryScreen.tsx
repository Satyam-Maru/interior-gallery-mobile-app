import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, StyleSheet, TouchableOpacity, ScrollView, ScrollView as RNScrollView,
  FlatList, ActivityIndicator, Platform, BackHandler, Alert,
  Modal, KeyboardAvoidingView
} from 'react-native';
import { Text, TextInput } from '../../components';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useIsFocused, useFocusEffect } from '@react-navigation/native';
import { theme } from '../../theme';
import {
  ArrowUpRight, ArrowDownLeft, RotateCcw, ChevronDown,
  Search, X, Trash2, Percent, CreditCard, Banknote, RotateCw,
  Plus, Package, Users, AlertCircle
} from 'lucide-react-native';
import { BillService, ProductService, PartyService, CategoryService } from '../../services/api';
import Toast from 'react-native-toast-message';
import { useLanguage } from '../../context/LanguageContext';
import { useCompany } from '../../context/CompanyContext';

type BillType = 'purchase' | 'sell' | 'purchase_return' | 'sell_return';

interface LineItem {
  id: string; // local key
  product: any | null;
  quantity: string;
  price: string;
}

const BILL_TYPES: { key: BillType; icon: any }[] = [
  { key: 'purchase', icon: ArrowDownLeft },
  { key: 'sell', icon: ArrowUpRight },
  { key: 'purchase_return', icon: RotateCcw },
  { key: 'sell_return', icon: RotateCcw },
];

const uid = () => Math.random().toString(36).slice(2);

const StockEntryScreen = () => {
  const { t } = useLanguage();
  const { company } = useCompany();
  const insets = useSafeAreaInsets();

  // Companies that show invoice number & freight charges
  const showInvoiceFreight = company === 'acp' || company === 'handles';

  // ── Core state ──────────────────────────────────────────
  const [type, setType] = useState<BillType>('purchase');
  const [products, setProducts] = useState<any[]>([]);
  const [parties, setParties] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // ── Quick Create Product Modal State ─────────────────────
  const [showCreateProductModal, setShowCreateProductModal] = useState(false);
  const [newProdName, setNewProdName] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdUnit, setNewProdUnit] = useState('');
  const [newProdCategoryId, setNewProdCategoryId] = useState<number | null>(null);
  const [newProdCategoryName, setNewProdCategoryName] = useState('');
  const [creatingProduct, setCreatingProduct] = useState(false);

  // ── Quick Create Party Modal State ───────────────────────
  const [showCreatePartyModal, setShowCreatePartyModal] = useState(false);
  const [newPartyNameInput, setNewPartyNameInput] = useState('');
  const [creatingParty, setCreatingParty] = useState(false);

  // ── Selection state ─────────────────────────────────────
  const [selectedParty, setSelectedParty] = useState<any>(null);

  // ── Line items ──────────────────────────────────────────
  const [items, setItems] = useState<LineItem[]>([{ id: uid(), product: null, quantity: '', price: '' }]);

  // ── Discounts ───────────────────────────────────────────
  const [discounts, setDiscounts] = useState<string[]>(['']);

  // ── GST ─────────────────────────────────────────────────
  const [isGstBill, setIsGstBill] = useState(false);
  const [cgstPct, setCgstPct] = useState('');
  const [sgstPct, setSgstPct] = useState('');

  // ── Invoice & Freight (ACP / Handles only) ───────────────
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [freightCharges, setFreightCharges] = useState('');
  const [roundOff, setRoundOff] = useState('');

  // ── Optional fields ─────────────────────────────────────
  const [note, setNote] = useState('');
  const [payMode, setPayMode] = useState<'cash' | 'online' | null>(null);
  const [payAmount, setPayAmount] = useState('');

  // ── Modal state ─────────────────────────────────────────
  const [modal, setModal] = useState<
    'none' | 'party' | { itemId: string }
  >('none');
  const [searchQuery, setSearchQuery] = useState('');

  // ── Clear Bill Form Fields ──────────────────────────────
  const clearBillFields = useCallback(() => {
    setSelectedParty(null);
    setItems([{ id: uid(), product: null, quantity: '', price: '' }]);
    setDiscounts(['']);
    setIsGstBill(false);
    setCgstPct('');
    setSgstPct('');
    setInvoiceNumber('');
    setFreightCharges('');
    setRoundOff('');
    setNote('');
    setPayMode(null);
    setPayAmount('');
    setModal('none');
    setSearchQuery('');
    setShowCreateProductModal(false);
    setShowCreatePartyModal(false);
    setNewProdName('');
    setNewProdPrice('');
    setNewProdUnit('');
    setNewProdCategoryId(null);
    setNewProdCategoryName('');
    setNewPartyNameInput('');
  }, []);

  // ── Reset Form ──────────────────────────────────────────
  const resetForm = useCallback(() => {
    setType('purchase');
    clearBillFields();
  }, [clearBillFields]);

  // ── Clear form when swapping away from the Bill screen ──
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const wasFocusedRef = useRef(isFocused);

  useEffect(() => {
    const unsubscribe = navigation.addListener('blur', () => {
      resetForm();
    });
    return unsubscribe;
  }, [navigation, resetForm]);

  useEffect(() => {
    if (wasFocusedRef.current && !isFocused) {
      resetForm();
    }
    wasFocusedRef.current = isFocused;
  }, [isFocused, resetForm]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        resetForm();
      };
    }, [resetForm])
  );

  // ── Fetch ────────────────────────────────────────────────
  useEffect(() => { fetchData(); }, []);

  useEffect(() => {
    const back = () => {
      if (showCreatePartyModal) { setShowCreatePartyModal(false); return true; }
      if (showCreateProductModal) { setShowCreateProductModal(false); return true; }
      if (modal !== 'none') { setModal('none'); return true; }
      return false;
    };
    const h = BackHandler.addEventListener('hardwareBackPress', back);
    return () => h.remove();
  }, [modal, showCreateProductModal, showCreatePartyModal]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [prodRes, entRes, catRes] = await Promise.all([
        ProductService.getProducts(),
        PartyService.getParties(),
        CategoryService.getCategories(),
      ]);
      setProducts(prodRes.data);
      setParties(entRes.data);
      setCategories(catRes.data);
    } catch (e) {
      Toast.show({ type: 'error', text1: 'Fetch Failed', text2: 'Could not load data' });
    } finally {
      setLoading(false);
    }
  };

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
        setCategories(prev => [...prev, catRes.data]);
      } catch (e) {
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
        setCategories(prev => [...prev, catRes.data]);
      } catch (e) {
        Toast.show({ type: 'error', text1: 'Failed', text2: 'Category is required' });
        return;
      }
    }

    if (!finalCatId) {
      Toast.show({ type: 'error', text1: 'Failed', text2: 'Category is required' });
      return;
    }

    const assignedCategoryId: number = finalCatId;

    try {
      setCreatingProduct(true);
      const res = await ProductService.createProduct({
        name: trimmedName,
        price: priceNum,
        quantity: 0,
        category_id: assignedCategoryId,
        unit: newProdUnit.trim() || undefined,
      });
      const created = res.data;
      setProducts(prev => [created, ...prev]);

      if (modal !== 'none' && typeof modal === 'object') {
        const itemId = (modal as { itemId: string }).itemId;
        updateItem(itemId, {
          product: created,
          price: priceNum.toString(),
        });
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

  const handleOpenCreateParty = (initialName?: string) => {
    setNewPartyNameInput(initialName || searchQuery.trim() || '');
    setShowCreatePartyModal(true);
  };

  const handleCreatePartySubmit = async () => {
    const trimmedName = newPartyNameInput.trim();
    if (!trimmedName) {
      Toast.show({ type: 'error', text1: 'Validation', text2: 'Please enter party name' });
      return;
    }

    try {
      setCreatingParty(true);
      const res = await PartyService.createParty({ name: trimmedName });
      const created = res.data;

      // Add to local parties list
      setParties(prev => [created, ...prev]);

      // Automatically select this party for the bill
      setSelectedParty(created);

      Toast.show({ type: 'success', text1: 'Party Created', text2: `${created.name} selected` });
      setShowCreatePartyModal(false);
      setModal('none');
      setSearchQuery('');
    } catch (err: any) {
      const msg = err?.response?.data?.error || err.message || 'Failed to create party';
      Toast.show({ type: 'error', text1: 'Failed', text2: msg });
    } finally {
      setCreatingParty(false);
    }
  };

  // ── Computed totals ──────────────────────────────────────
  const itemSubtotals = items.map(item => {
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

  // ── Helpers ──────────────────────────────────────────────

  const addItem = () =>
    setItems(prev => [...prev, { id: uid(), product: null, quantity: '', price: '' }]);

  const removeItem = (id: string) =>
    setItems(prev => prev.length > 1 ? prev.filter(i => i.id !== id) : prev);

  const updateItem = (id: string, patch: Partial<LineItem>) =>
    setItems(prev => prev.map(i => i.id === id ? { ...i, ...patch } : i));

  const addDiscount = () => setDiscounts(prev => [...prev, '']);
  const removeDiscount = (idx: number) =>
    setDiscounts(prev => prev.length > 1 ? prev.filter((_, i) => i !== idx) : ['']);
  const updateDiscount = (idx: number, val: string) =>
    setDiscounts(prev => prev.map((d, i) => i === idx ? val : d));

  // ── Submit ───────────────────────────────────────────────
  const handleSubmit = async () => {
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

    // GST validation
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

    const payAmt = parseFloat(payAmount) || 0;
    if (payMode && payAmt > netAmount + 0.001) {
      Toast.show({ type: 'error', text1: 'Validation', text2: `Payment exceeds net amount ₹${netAmount.toFixed(2)}` });
      return;
    }

    try {
      setSubmitting(true);
      const billRes = await BillService.createBill({
        type,
        party_id: selectedParty.id,
        items: items.map(i => ({
          product_id: i.product!.id,
          quantity: parseFloat(i.quantity),
          price: parseFloat(i.price),
        })),
        discounts: discounts
          .map(d => parseFloat(d) || 0)
          .filter(d => d > 0),
        is_gst_bill: isGstBill || undefined,
        cgst_percent: isGstBill ? (parseFloat(cgstPct) || 0) : undefined,
        sgst_percent: isGstBill ? (parseFloat(sgstPct) || 0) : undefined,
        invoice_number: showInvoiceFreight && invoiceNumber.trim() ? invoiceNumber.trim() : undefined,
        freight_charges: showInvoiceFreight && freightAmount > 0 ? freightAmount : undefined,
        round_off: roundOffAmount !== 0 ? roundOffAmount : undefined,
        note: note.trim() || undefined,
      });

      const bill = billRes.data;

      // Record payment if amount entered
      if (payMode && payAmt > 0) {
        await BillService.createPayment({
          bill_id: bill.id,
          party_id: selectedParty.id,
          amount: payAmt,
          mode: payMode,
        });
      }

      Toast.show({ type: 'success', text1: 'Bill Created', text2: `Net amount ₹${bill.net_amount}` });
      resetForm();
      fetchData();
    } catch (err: any) {
      const msg = err?.response?.data?.error || err.message || 'Unknown error';
      Toast.show({ type: 'error', text1: 'Failed', text2: msg });
    } finally {
      setSubmitting(false);
    }
  };

  // ── Filter helpers ───────────────────────────────────────
  const filteredParties = parties.filter(p =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const filteredProducts = products.filter(p =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // ── Discount breakdown label ─────────────────────────────
  const discountSteps = (() => {
    const valid = discounts.filter(d => (parseFloat(d) || 0) > 0);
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

  const renderTypeButton = (bt: { key: BillType; icon: any }) => {
    const isSelected = type === bt.key;
    const Icon = bt.icon;
    const label = t[
      bt.key === 'purchase' ? 'purchase'
        : bt.key === 'sell' ? 'sell'
          : bt.key === 'purchase_return' ? 'purchaseReturn'
            : 'sellReturn'
    ];

    return (
      <TouchableOpacity
        key={bt.key}
        style={[styles.typeCard, isSelected && styles.typeCardActive]}
        onPress={() => {
          if (type !== bt.key) {
            setType(bt.key);
            clearBillFields();
          }
        }}
        activeOpacity={0.75}
      >
        <View style={[styles.typeIconContainer, isSelected && styles.typeIconContainerActive]}>
          <Icon size={16} color={isSelected ? '#FFFFFF' : theme.colors.primary} />
        </View>
        <Text
          style={[styles.typeText, isSelected && styles.typeTextActive]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {label}
        </Text>
      </TouchableOpacity>
    );
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
      >
        <View style={styles.header}>
          <Text style={styles.title}>{t.stockEntry}</Text>
          <TouchableOpacity style={styles.refreshButton} onPress={fetchData} activeOpacity={0.7}>
            <RotateCw size={18} color={theme.colors.primary} />
          </TouchableOpacity>
        </View>

        {/* ── Type selector ── */}
        <View style={styles.typeSection}>
          <Text style={styles.label}>{t.typeLabel}</Text>
          <View style={styles.typeContainer}>
            <View style={styles.typeRow}>
              {BILL_TYPES.slice(0, 2).map(renderTypeButton)}
            </View>
            <View style={styles.typeRow}>
              {BILL_TYPES.slice(2, 4).map(renderTypeButton)}
            </View>
          </View>
        </View>

        {/* ── Party picker ── */}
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

        {/* ── Line items ── */}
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

            {/* Product picker */}
            <TouchableOpacity
              style={styles.picker}
              onPress={() => { setSearchQuery(''); setModal({ itemId: item.id }); }}
            >
              <Text style={[styles.pickerText, item.product && { color: theme.colors.text }]}>
                {item.product ? `${item.product.name} (${t.stock}: ${item.product.quantity})` : t.selectProduct}
              </Text>
              <ChevronDown size={18} color={theme.colors.textSecondary} />
            </TouchableOpacity>

            {/* Qty + Price */}
            <View style={styles.row}>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.label}>{t.quantity}</Text>
                <TextInput
                  style={styles.input}
                  placeholder="0"
                  keyboardType="numeric"
                  value={item.quantity}
                  onChangeText={v => updateItem(item.id, { quantity: v })}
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
                  onChangeText={v => updateItem(item.id, { price: v })}
                  placeholderTextColor={theme.colors.textSecondary}
                />
              </View>
            </View>

            {/* Item subtotal */}
            {item.product && item.quantity && item.price && (
              <Text style={styles.subTotalHint}>
                Subtotal: ₹{((parseFloat(item.quantity) || 0) * (parseFloat(item.price) || 0)).toFixed(2)}
              </Text>
            )}
          </View>
        ))}

        {/* ── GST Bill ── */}
        <View style={styles.gstSection}>
          <TouchableOpacity
            style={styles.gstCheckboxRow}
            onPress={() => {
              setIsGstBill(prev => !prev);
              if (isGstBill) { setCgstPct(''); setSgstPct(''); }
            }}
            activeOpacity={0.7}
          >
            <View style={[styles.checkbox, isGstBill && styles.checkboxChecked]}>
              {isGstBill && (
                <Text style={styles.checkboxTick}>✓</Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.gstCheckboxLabel}>GST Bill</Text>
              <Text style={styles.gstCheckboxSub}>Enable to apply CGST & SGST on this bill</Text>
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

        {/* ── Invoice & Freight (ACP / Handles) ── */}
        {showInvoiceFreight && (
          <View style={styles.invoiceFreightSection}>
            <View style={styles.invoiceFreightHeader}>
              <Text style={styles.sectionTitle}>Invoice & Freight</Text>
              <View style={styles.optionalBadge}>
                <Text style={styles.optionalBadgeText}>Optional</Text>
              </View>
            </View>
            <View style={styles.row}>
              <View style={[styles.inputGroup, { flex: 1.4 }]}>
                <Text style={styles.label}>Invoice No.</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. INV-2024-001"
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

        {/* ── Discounts ── */}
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
                onChangeText={v => updateDiscount(idx, v)}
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

        {/* ── Note ── */}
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

        {/* ── Mode of Payment (optional) ── */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>{t.modeOfPayment}</Text>
            <View style={styles.optionalBadge}>
              <Text style={styles.optionalBadgeText}>{t.optional}</Text>
            </View>
          </View>
        </View>
        <View style={styles.payModeRow}>
          <TouchableOpacity
            style={[styles.payModeBtn, payMode === 'cash' && styles.payModeBtnActive]}
            onPress={() => setPayMode(payMode === 'cash' ? null : 'cash')}
          >
            <Banknote size={16} color={payMode === 'cash' ? '#fff' : theme.colors.textSecondary} />
            <Text style={[styles.payModeText, payMode === 'cash' && { color: '#fff' }]}>{t.cash}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.payModeBtn, payMode === 'online' && styles.payModeBtnActive]}
            onPress={() => setPayMode(payMode === 'online' ? null : 'online')}
          >
            <CreditCard size={16} color={payMode === 'online' ? '#fff' : theme.colors.textSecondary} />
            <Text style={[styles.payModeText, payMode === 'online' && { color: '#fff' }]}>{t.online}</Text>
          </TouchableOpacity>
        </View>

        {payMode && (
          <View style={styles.inputGroup}>
            <Text style={styles.label}>{t.paymentAmount}</Text>
            <TextInput
              style={[
                styles.input,
                parseFloat(payAmount) > netAmount + 0.001 && styles.inputError,
              ]}
              placeholder={`Max ₹${netAmount.toFixed(2)}`}
              keyboardType="numeric"
              value={payAmount}
              onChangeText={setPayAmount}
              placeholderTextColor={theme.colors.textSecondary}
            />
            {parseFloat(payAmount) > netAmount + 0.001 && (
              <View style={styles.inlineErrorBox}>
                <AlertCircle size={14} color={theme.colors.error} style={{ flexShrink: 0 }} />
                <Text style={styles.inlineErrorText}>
                  Payment exceeds net amount ₹{netAmount.toFixed(2)}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* ── Round Off (optional) ── */}
        <View style={styles.inputGroup}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.label}>Round Off</Text>
            <Text style={styles.roundOffHint}>Use - for negative (e.g. -0.50)</Text>
          </View>
          <TextInput
            style={styles.input}
            placeholder="0.00 (or -0.50)"
            keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
            value={roundOff}
            onChangeText={(v) => {
              const cleaned = v.replace(/[^0-9.\-+]/g, '');
              setRoundOff(cleaned);
            }}
            placeholderTextColor={theme.colors.textSecondary}
          />
        </View>

        {/* ── Summary card ── */}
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
            <Text style={[styles.summaryTotalLabel, { color: '#000000' }]}>{t.netAmount}</Text>
            <Text style={[styles.summaryTotalValue, { color: '#000000' }]}>
              ₹{netAmount.toFixed(2)}
            </Text>
          </View>
          {payMode && parseFloat(payAmount) > 0 && (
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: theme.colors.success }]}>
                {t.paid} ({payMode})
              </Text>
              <Text style={[styles.summaryValue, { color: theme.colors.success }]}>
                ₹{parseFloat(payAmount).toFixed(2)}
              </Text>
            </View>
          )}
        </View>

        {/* ── Submit ── */}
        <TouchableOpacity
          style={[styles.submitBtn, submitting && { opacity: 0.7 }]}
          onPress={handleSubmit}
          disabled={submitting}
        >
          {submitting
            ? <ActivityIndicator color="#fff" />
            : <Text style={styles.submitText}>
              {type === 'purchase' ? t.confirmPurchase
                : type === 'sell' ? t.confirmSale
                  : t.confirmReturn}
            </Text>
          }
        </TouchableOpacity>
      </ScrollView>

      {/* ────────── Modals ────────── */}

      {/* Party Modal */}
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
                <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                  <X size={16} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>
            <FlatList
              data={filteredParties}
              keyExtractor={i => String(i.id)}
              contentContainerStyle={{ paddingHorizontal: theme.spacing.lg, paddingBottom: 40 }}
              ListHeaderComponent={
                searchQuery.trim().length > 0 && !filteredParties.some(p => p.name.toLowerCase() === searchQuery.trim().toLowerCase()) ? (
                  <TouchableOpacity
                    style={styles.createItemQuickRow}
                    onPress={() => handleOpenCreateParty(searchQuery.trim())}
                    activeOpacity={0.7}
                  >
                    <View style={styles.createItemQuickIcon}>
                      <Plus size={16} color={theme.colors.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.createItemQuickTitle}>
                        + {t.party} "{searchQuery.trim()}"
                      </Text>
                      <Text style={styles.createItemQuickSub}>
                        {t.registerNew} {t.party.toLowerCase()}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ) : undefined
              }
              ListEmptyComponent={
                searchQuery.trim().length > 0 ? (
                  <View style={styles.noResultsBox}>
                    <Users size={38} color={theme.colors.textSecondary} />
                    <Text style={styles.noResultsTitle}>
                      {t.noPartyFound}
                    </Text>
                    <Text style={styles.noResultsSub}>
                      {t.noPartyFound}: "{searchQuery.trim()}"
                    </Text>
                    <TouchableOpacity
                      style={styles.createItemPromptBtn}
                      onPress={() => handleOpenCreateParty(searchQuery.trim())}
                      activeOpacity={0.8}
                    >
                      <Plus size={16} color="#FFF" />
                      <Text style={styles.createItemPromptBtnText}>
                        {t.createParty} "{searchQuery.trim()}"
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <Text style={styles.emptyText}>{t.noPartyFound}</Text>
                )
              }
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

      {/* Product Modal */}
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
                <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                  <X size={16} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>
            <FlatList
              data={filteredProducts}
              keyExtractor={i => String(i.id)}
              contentContainerStyle={{ paddingHorizontal: theme.spacing.lg, paddingBottom: 40 }}
              ListHeaderComponent={
                searchQuery.trim().length > 0 && !filteredProducts.some(p => p.name.toLowerCase() === searchQuery.trim().toLowerCase()) ? (
                  <TouchableOpacity
                    style={styles.createItemQuickRow}
                    onPress={() => handleOpenCreateProduct(searchQuery.trim())}
                    activeOpacity={0.7}
                  >
                    <View style={styles.createItemQuickIcon}>
                      <Plus size={16} color={theme.colors.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.createItemQuickTitle}>
                        + Create "{searchQuery.trim()}"
                      </Text>
                      <Text style={styles.createItemQuickSub}>
                        Tap to add as a new item
                      </Text>
                    </View>
                  </TouchableOpacity>
                ) : undefined
              }
              ListEmptyComponent={
                searchQuery.trim().length > 0 ? (
                  <View style={styles.noResultsBox}>
                    <Package size={38} color={theme.colors.textSecondary} />
                    <Text style={styles.noResultsTitle}>
                      {t.noItemsFound}
                    </Text>
                    <Text style={styles.noResultsSub}>
                      {`No item matches "${searchQuery.trim()}". Create it now to proceed.`}
                    </Text>
                    <TouchableOpacity
                      style={styles.createItemPromptBtn}
                      onPress={() => handleOpenCreateProduct(searchQuery.trim())}
                      activeOpacity={0.8}
                    >
                      <Plus size={16} color="#FFF" />
                      <Text style={styles.createItemPromptBtnText}>
                        Create "{searchQuery.trim()}"
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <Text style={styles.emptyText}>{t.noItemsFound}</Text>
                )
              }
              renderItem={({ item }) => {
                const defaultPrice = parseFloat(item.price).toString();

                return (
                  <TouchableOpacity
                    style={styles.modalItem}
                    onPress={() => {
                      const itemId = (modal as { itemId: string }).itemId;
                      updateItem(itemId, {
                        product: item,
                        price: defaultPrice,
                      });
                      setModal('none');
                    }}
                  >
                    <Text style={styles.modalItemName}>{item.name}</Text>
                    <Text style={styles.modalItemSub}>
                      {`${t.stock}: ${item.quantity}  •  ₹${parseFloat(item.price).toFixed(2)}`}
                    </Text>
                  </TouchableOpacity>
                );
              }}
            />
          </SafeAreaView>
        </View>
      )}

      {/* ── Quick Create Product Modal ── */}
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
                <Text style={styles.quickCreateSubtitle}>Register and select for this entry</Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowCreateProductModal(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>

            {/* Name Input */}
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

            {/* Price & Unit Row */}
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

            {/* Category selection */}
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

            {/* Modal Actions */}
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

      {/* ── Quick Create Party Modal ── */}
      <Modal
        visible={showCreatePartyModal}
        animationType="slide"
        transparent
        statusBarTranslucent
        onRequestClose={() => setShowCreatePartyModal(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.quickCreateOverlay}
        >
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setShowCreatePartyModal(false)}
          />
          <View style={[styles.quickCreateCard, { paddingBottom: Math.max(insets.bottom, 16) + 20 }]}>
            <View style={styles.quickCreateHeader}>
              <View>
                <Text style={styles.quickCreateTitle}>{t.new} {t.party}</Text>
                <Text style={styles.quickCreateSubtitle}>Register and select for this bill</Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowCreatePartyModal(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>

            {/* Name Input */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>{t.party} {t.name}</Text>
              <TextInput
                style={styles.input}
                value={newPartyNameInput}
                onChangeText={setNewPartyNameInput}
                placeholder="Party name..."
                placeholderTextColor={theme.colors.textSecondary}
              />
            </View>

            {/* Modal Actions */}
            <View style={styles.quickCreateActions}>
              <TouchableOpacity
                style={styles.quickCreateCancelBtn}
                onPress={() => setShowCreatePartyModal(false)}
              >
                <Text style={styles.quickCreateCancelText}>{t.discard}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.quickCreateSubmitBtn, creatingParty && { opacity: 0.7 }]}
                onPress={handleCreatePartySubmit}
                disabled={creatingParty}
              >
                {creatingParty ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <Text style={styles.quickCreateSubmitText}>{t.createParty}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
};

// ── Styles ────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.background },
  title: { ...theme.typography.h1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  refreshButton: {
    width: 40,
    height: 40,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Type selector
  typeSection: {
    marginBottom: theme.spacing.xl,
  },
  typeContainer: {
    gap: 10,
  },
  typeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  typeCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    gap: 8,
  },
  typeCardActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  typeIconContainer: {
    width: 28,
    height: 28,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  typeIconContainerActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderColor: 'transparent',
  },
  typeText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.text,
  },
  typeTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  // Form
  inputGroup: { marginBottom: theme.spacing.md },
  label: {
    ...theme.typography.caption, fontWeight: '700',
    textTransform: 'uppercase', color: theme.colors.textSecondary,
    letterSpacing: 0.5, marginBottom: 8,
  },
  picker: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: theme.colors.surface, padding: 16,
    borderRadius: theme.borderRadius.md, borderWidth: 1, borderColor: theme.colors.border,
  },
  pickerText: { ...theme.typography.body, color: theme.colors.textSecondary, flex: 1 },
  input: {
    backgroundColor: theme.colors.surface, padding: 14,
    borderRadius: theme.borderRadius.md, borderWidth: 1, borderColor: theme.colors.border,
    ...theme.typography.body, fontSize: 15,
  },
  row: { flexDirection: 'row', gap: 12 },

  // Section header
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, marginTop: 8 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { ...theme.typography.body, fontWeight: '700', color: theme.colors.text },
  optionalBadge: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  optionalBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  addBtnText: { ...theme.typography.caption, color: theme.colors.primary, fontWeight: '700' },

  // Item card
  itemCard: {
    backgroundColor: theme.colors.surface, borderRadius: theme.borderRadius.md,
    borderWidth: 1, borderColor: theme.colors.border,
    padding: theme.spacing.md, marginBottom: theme.spacing.md, gap: 10,
  },
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemNumber: { ...theme.typography.caption, fontWeight: '700', color: theme.colors.textSecondary, textTransform: 'uppercase' },
  subTotalHint: { ...theme.typography.caption, color: theme.colors.primary, textAlign: 'right', fontWeight: '600' },

  // Discounts
  discountRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  discountLabel: { ...theme.typography.caption, color: theme.colors.textSecondary, width: 70, fontWeight: '600' },
  discountInputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  removeDiscountBtn: { padding: 6 },

  // Pay mode
  payModeRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  payModeBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 12, borderRadius: theme.borderRadius.md,
    borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface,
  },
  payModeBtnActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  payModeText: { fontWeight: '600', color: theme.colors.textSecondary },

  // Summary
  summaryCard: {
    backgroundColor: theme.colors.surface, borderRadius: theme.borderRadius.md,
    borderWidth: 1, borderColor: theme.colors.border,
    padding: theme.spacing.md, gap: 10, marginBottom: theme.spacing.xl,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { ...theme.typography.body, color: theme.colors.textSecondary, flex: 1 },
  summaryValue: { ...theme.typography.body, fontWeight: '600', color: theme.colors.text, textAlign: 'right' },
  summaryTotal: { borderTopWidth: 1, borderTopColor: theme.colors.border, paddingTop: 10, marginTop: 4, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryTotalLabel: { ...theme.typography.body, fontWeight: '700', color: '#000000', flex: 1 },
  summaryTotalValue: { ...theme.typography.h2, fontWeight: '800', color: '#000000', textAlign: 'right' },

  // GST
  gstSection: {
    marginBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  gstCheckboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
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
  checkboxChecked: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  checkboxTick: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 16,
  },
  gstCheckboxLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.text,
  },
  gstCheckboxSub: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 1,
    fontWeight: '500',
  },
  gstActiveBadge: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#6EE7B7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  gstActiveBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  gstInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  gstAmountHint: {
    ...theme.typography.caption,
    color: '#F59E0B',
    fontWeight: '700',
    marginTop: 4,
    textAlign: 'right',
  },

  // Invoice & Freight
  invoiceFreightSection: {
    marginBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 14,
  },
  invoiceFreightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },

  // Submit
  submitBtn: {
    backgroundColor: theme.colors.primary,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
  },
  submitText: { color: '#fff', fontWeight: '700', fontSize: 16 },

  // Modal
  modalOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: theme.colors.background,
    zIndex: 1000,
  },
  modalContainer: { flex: 1, backgroundColor: theme.colors.background },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.md,
  },
  modalTitle: { ...theme.typography.h2 },
  modalSearch: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: theme.colors.surface,
    marginHorizontal: theme.spacing.lg, paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.md, borderWidth: 1, borderColor: theme.colors.border,
    marginBottom: theme.spacing.md,
  },
  modalSearchInput: { flex: 1, height: 48, marginLeft: theme.spacing.sm, ...theme.typography.body },
  modalItem: { padding: theme.spacing.md, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  modalItemName: { ...theme.typography.body, fontWeight: '600' },
  modalItemSub: { ...theme.typography.caption, color: theme.colors.textSecondary, marginTop: 2, textTransform: 'capitalize' },
  emptyText: { ...theme.typography.caption, textAlign: 'center', marginTop: 40, color: theme.colors.textSecondary },

  // Quick Create Item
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
  createItemQuickTitle: {
    ...theme.typography.body,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  createItemQuickSub: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  noResultsBox: {
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 20,
    gap: 10,
  },
  noResultsTitle: {
    ...theme.typography.h3,
    color: theme.colors.text,
    textAlign: 'center',
    marginTop: 8,
  },
  noResultsSub: {
    ...theme.typography.caption,
    fontSize: 13,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    maxWidth: 280,
  },
  createItemPromptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: theme.borderRadius.md,
    marginTop: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  createItemPromptBtnText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 14,
  },
  quickCreateOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  quickCreateCard: {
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
  quickCreateHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: theme.spacing.lg,
  },
  quickCreateTitle: {
    ...theme.typography.h2,
    color: theme.colors.text,
  },
  quickCreateSubtitle: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  catChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  catChipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  catChipText: {
    ...theme.typography.caption,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  catChipTextActive: {
    color: '#FFF',
    fontWeight: '700',
  },
  quickCreateActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: theme.spacing.md,
  },
  quickCreateCancelBtn: {
    flex: 1,
    padding: 14,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickCreateCancelText: {
    ...theme.typography.body,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  quickCreateSubmitBtn: {
    flex: 2,
    padding: 14,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickCreateSubmitText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },

  inlineErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    marginTop: 5,
    width: '100%',
  },
  inlineErrorText: {
    fontSize: 11,
    color: theme.colors.error,
    fontWeight: '600',
    flex: 1,
    flexWrap: 'wrap',
    lineHeight: 15,
  },
  inputError: {
    borderColor: theme.colors.error,
    borderWidth: 1.5,
    backgroundColor: '#FFF5F5',
  },
  roundOffHint: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginBottom: 6,
  },
});

export default StockEntryScreen;
