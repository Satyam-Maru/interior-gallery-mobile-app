import React, { useState, useEffect, useMemo } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl, ActivityIndicator, Dimensions, TouchableOpacity } from 'react-native';
import { Text } from '../../components';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '../../theme';
import { Package, ArrowUpRight, ArrowDownLeft, AlertCircle, RotateCw, ArrowLeft, ChevronRight } from 'lucide-react-native';
import { DashboardService } from '../../services/api';
import LineChart from 'react-native-chart-kit/dist/line-chart';
import PieChart from 'react-native-chart-kit/dist/PieChart';
import { useLanguage } from '../../context/LanguageContext';
import { useCompany } from '../../context/CompanyContext';
import { getFormattedDate, toGujaratiNumerals } from '../../i18n/translations';
import CategoryStockModal, { CategoryStockItem } from './CategoryStockModal';

const COMPANY_LABELS: Record<string, string> = {
  acp: 'ACP',
  handles: 'Handles',
  interior: 'Shop',
};

const screenWidth = Dimensions.get('window').width;

const StatCard = ({ title, value, icon: Icon, color, isCurrency, lang }: any) => (
  <View style={styles.statCard}>
    <View style={[styles.iconContainer, { backgroundColor: color + '15' }]}>
      <Icon size={24} color={color} />
    </View>
    <View style={{ flex: 1 }}>
      <Text style={styles.statTitle}>{title}</Text>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
        {isCurrency
          ? `₹${lang === 'gu' ? toGujaratiNumerals(value) : value}`
          : (lang === 'gu' ? toGujaratiNumerals(value) : value)}
      </Text>
    </View>
  </View>
);

const DashboardScreen = () => {
  const { language, t, setLanguage } = useLanguage();
  const { company, setCompany } = useCompany();
  const [loading, setLoading] = useState(true);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [stats, setStats] = useState<any>({
    totalStock: 0,
    totalPurchases: 0,
    totalSales: 0,
    totalOutstanding: 0,
    dailyTrend: [],
    categoryDistribution: []
  });

  const fetchData = async () => {
    try {
      setLoading(true);
      const res = await DashboardService.getStats();
      setStats(res.data);
    } catch (error) {
      console.error('Stats fetch error:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const chartConfig = {
    backgroundColor: '#ffffff',
    backgroundGradientFrom: '#ffffff',
    backgroundGradientTo: '#ffffff',
    decimalPlaces: 0,
    color: (opacity = 1) => `rgba(13, 110, 253, ${opacity})`,
    labelColor: (opacity = 1) => `rgba(108, 117, 125, ${opacity})`,
    style: { borderRadius: 16 },
    propsForDots: {
      r: '4',
      strokeWidth: '2',
      stroke: theme.colors.primary,
    },
  };

  const trendData = {
    labels: stats.dailyTrend.map((d: any) =>
      language === 'gu' ? toGujaratiNumerals(d.date.split('-')[2]) : d.date.split('-')[2]
    ),
    datasets: [
      {
        data: stats.dailyTrend.map((d: any) => d.sales),
        color: (opacity = 1) => `rgba(40, 167, 69, ${opacity})`,
        strokeWidth: 2
      },
      {
        data: stats.dailyTrend.map((d: any) => d.purchases),
        color: (opacity = 1) => `rgba(220, 53, 69, ${opacity})`,
        strokeWidth: 2
      }
    ],
    legend: [t.sales, t.purchases]
  };

  const categoryDistribution: CategoryStockItem[] = stats.categoryDistribution ?? [];

  const { pieData, totalCategoryStock } = useMemo(() => {
    const colors = [theme.colors.primary, theme.colors.accent, '#20c997', '#ffc107', '#fd7e14', '#6C757D'];
    const positive = [...categoryDistribution]
      .filter((c) => c.value > 0)
      .sort((a, b) => b.value - a.value);
    const total = positive.reduce((sum, item) => sum + item.value, 0);

    const topItems = positive.slice(0, 5);
    const othersSum = positive.slice(5).reduce((sum, item) => sum + item.value, 0);

    const slices = topItems.map((cat, index) => ({
      name: cat.name,
      population: cat.value,
      color: colors[index % colors.length],
      legendFontColor: '#7F7F7F',
      legendFontSize: 12,
    }));

    if (othersSum > 0) {
      slices.push({
        name: `${t.othersCategory} (${positive.length - 5})`,
        population: othersSum,
        color: colors[5],
        legendFontColor: '#7F7F7F',
        legendFontSize: 12,
      });
    }

    return { pieData: slices, totalCategoryStock: total };
  }, [categoryDistribution, t.othersCategory]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={fetchData} colors={[theme.colors.primary]} />
        }
      >
        {/* Header with back button, refresh button and language toggle */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => setCompany(null)}
              activeOpacity={0.7}
              accessibilityLabel="Back to company selection"
            >
              <ArrowLeft size={20} color={theme.colors.primary} />
            </TouchableOpacity>
            <View style={styles.headerTitleWrap}>
              <Text style={styles.greeting} numberOfLines={1}>
                {company ? (COMPANY_LABELS[company] || company) : ''}
              </Text>
              <Text style={styles.date} numberOfLines={1}>
                {getFormattedDate(language)}
              </Text>
            </View>
          </View>
          <View style={styles.headerRight}>
            <TouchableOpacity
              style={styles.refreshButton}
              onPress={fetchData}
              activeOpacity={0.7}
            >
              <RotateCw size={18} color={theme.colors.primary} />
            </TouchableOpacity>
            {/* Language pill toggle */}
            <View style={styles.langToggle}>
              <TouchableOpacity
                style={[styles.langOption, language === 'en' && styles.langOptionActive]}
                onPress={() => setLanguage('en')}
                activeOpacity={0.8}
              >
                <Text style={[styles.langOptionText, language === 'en' && styles.langOptionTextActive]}>
                  EN
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.langOption, language === 'gu' && styles.langOptionActive]}
                onPress={() => setLanguage('gu')}
                activeOpacity={0.8}
              >
                <Text style={[styles.langOptionText, language === 'gu' && styles.langOptionTextActive]}>
                  ગુ
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View style={styles.statsGrid}>
          <StatCard
            title={t.totalStock}
            value={stats.totalStock.toLocaleString()}
            icon={Package}
            color={theme.colors.primary}
            lang={language}
          />

          <StatCard
            title={t.purchases}
            value={stats.totalPurchases.toLocaleString()}
            icon={ArrowDownLeft}
            color={theme.colors.error}
            isCurrency
            lang={language}
          />
          <StatCard
            title={t.sales}
            value={stats.totalSales.toLocaleString()}
            icon={ArrowUpRight}
            color={theme.colors.success}
            isCurrency
            lang={language}
          />
          <StatCard
            title={t.outstandingLabel}
            value={(stats.totalOutstanding ?? 0).toLocaleString()}
            icon={AlertCircle}
            color="#fd7e14"
            isCurrency
            lang={language}
          />
        </View>

        <View style={styles.chartSection}>
          <Text style={styles.chartTitle}>{t.last7DaysTrend}</Text>
          {stats.dailyTrend.length > 0 ? (
            <LineChart
              data={trendData}
              width={screenWidth - 80}
              height={220}
              chartConfig={chartConfig}
              bezier
              style={styles.chart}
            />
          ) : (
            <ActivityIndicator color={theme.colors.primary} />
          )}
        </View>

        <View style={styles.chartSection}>
          <Text style={styles.chartTitle}>{t.stockByCategory}</Text>
          {pieData.length > 0 ? (
            <View style={styles.pieContainer}>
              <PieChart
                data={pieData}
                width={screenWidth - 48}
                height={190}
                chartConfig={chartConfig}
                accessor="population"
                backgroundColor="transparent"
                paddingLeft={(screenWidth / 4).toString()}
                absolute
                hasLegend={false}
              />
              <View style={styles.topCatList}>
                {pieData.map((item, index) => {
                  const pct = totalCategoryStock > 0
                    ? Math.round((item.population / totalCategoryStock) * 100)
                    : 0;
                  return (
                    <View key={`${item.name}-${index}`} style={styles.topCatRow}>
                      <View style={styles.topCatLeft}>
                        <View style={[styles.legendDot, { backgroundColor: item.color }]} />
                        <Text style={styles.topCatName} numberOfLines={1}>
                          {item.name}
                        </Text>
                      </View>
                      <View style={styles.topCatRight}>
                        <Text style={styles.topCatValue}>
                          {language === 'gu'
                            ? toGujaratiNumerals(item.population.toLocaleString())
                            : item.population.toLocaleString()}
                        </Text>
                        <Text style={styles.topCatPct}>
                          ({language === 'gu' ? toGujaratiNumerals(pct) : pct}%)
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
              {categoryDistribution.length > 5 && (
                <TouchableOpacity
                  style={styles.expandListButton}
                  onPress={() => setShowCategoryModal(true)}
                  activeOpacity={0.75}
                >
                  <Text style={styles.expandListButtonText}>
                    {t.viewAllCategories} ({language === 'gu' ? toGujaratiNumerals(categoryDistribution.length) : categoryDistribution.length} {t.categoriesCount})
                  </Text>
                  <ChevronRight size={16} color={theme.colors.primary} />
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <Text style={styles.emptyText}>{t.noCategoryData}</Text>
          )}
        </View>

        {loading && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator color={theme.colors.primary} />
            <Text style={styles.loadingText}>{t.updatingStatistics}</Text>
          </View>
        )}
      </ScrollView>

      <CategoryStockModal
        visible={showCategoryModal}
        categories={categoryDistribution}
        onClose={() => setShowCategoryModal(false)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    padding: theme.spacing.lg,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.xl,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 1,
  },
  headerTitleWrap: {
    flex: 1,
  },
  greeting: {
    ...theme.typography.h1,
    color: theme.colors.primary,
  },
  date: {
    ...theme.typography.caption,
    fontSize: 14,
    marginTop: 4,
  },
  // ── Language toggle ──────────────────────────────────────
  langToggle: {
    flexDirection: 'row',
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 3,
    gap: 2,
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  langOption: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16,
  },
  langOptionActive: {
    backgroundColor: theme.colors.primary,
  },
  langOptionText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  langOptionTextActive: {
    color: '#FFF',
  },
  // ── Stats ────────────────────────────────────────────────
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.md,
  },
  statCard: {
    width: '48%',
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    marginBottom: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  iconContainer: {
    padding: theme.spacing.sm,
    borderRadius: theme.borderRadius.sm,
    marginRight: theme.spacing.sm,
  },
  statTitle: {
    ...theme.typography.caption,
    fontSize: 10,
    textTransform: 'uppercase',
    color: theme.colors.textSecondary,
  },
  statValue: {
    ...theme.typography.h2,
    fontSize: 18,
    marginTop: 2,
    color: theme.colors.text,
  },
  chartSection: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chartTitle: {
    ...theme.typography.h3,
    fontSize: 16,
    marginBottom: 16,
    color: theme.colors.text,
  },
  pieContainer: {
    alignItems: 'center',
  },
  topCatList: {
    width: '100%',
    marginTop: 8,
    gap: 8,
  },
  topCatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 8,
  },
  topCatLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 8,
  },
  topCatName: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.text,
    flex: 1,
  },
  topCatRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  topCatValue: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  topCatPct: {
    fontSize: 11,
    color: theme.colors.textSecondary,
  },
  expandListButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    width: '100%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  expandListButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.primary,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  chart: {
    marginVertical: 8,
    borderRadius: 16,
  },
  emptyText: {
    ...theme.typography.caption,
    textAlign: 'center',
    marginVertical: 20,
  },
  loadingContainer: {
    alignItems: 'center',
    marginTop: theme.spacing.xl,
    marginBottom: 40,
  },
  loadingText: {
    ...theme.typography.caption,
    marginTop: 8,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  refreshButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default DashboardScreen;
