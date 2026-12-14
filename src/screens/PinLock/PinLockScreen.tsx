import React, { useState, useEffect, useRef, useCallback, memo } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  Image,
  Animated,
  Easing,
  Text as RNText,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Delete, Lock } from 'lucide-react-native';
import { Text } from '../../components';
import { theme } from '../../theme';
import { isPinHashConfigured, verifyPinHash } from '../../utils/hash';

const PIN_LENGTH = 6;
const EXPECTED_PIN_HASH = process.env.EXPO_PUBLIC_PIN_HASH;

const KEYPAD_ROWS: Array<Array<string>> = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['clear', '0', 'backspace'],
];

interface DigitKeyProps {
  digit: string;
  disabled: boolean;
  onPressDigit: (digit: string) => void;
}

const DigitKey = memo(function DigitKey({ digit, disabled, onPressDigit }: DigitKeyProps) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.keyButton,
        pressed && !disabled && styles.keyButtonPressed,
        disabled && styles.keyDisabled,
      ]}
      onPressIn={() => onPressDigit(digit)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`Digit ${digit}`}
    >
      <RNText style={styles.keyText}>{digit}</RNText>
    </Pressable>
  );
});

interface Props {
  lockGeneration: number;
  onUnlock: () => void;
}

export default function PinLockScreen({ lockGeneration, onUnlock }: Props) {
  const insets = useSafeAreaInsets();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState(false);

  const pinRef = useRef('');
  const isValidatingRef = useRef(false);
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);

  const pinConfigured = isPinHashConfigured(EXPECTED_PIN_HASH);

  const clearPendingTimers = useCallback(() => {
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  // Reset partial PIN and error whenever a new lock cycle occurs (e.g. background -> foreground)
  useEffect(() => {
    clearPendingTimers();
    shakeAnim.stopAnimation();
    shakeAnim.setValue(0);
    pinRef.current = '';
    isValidatingRef.current = false;
    setPin('');
    setError(null);
    setIsValidating(false);
  }, [lockGeneration, clearPendingTimers, shakeAnim]);

  useEffect(() => {
    return () => clearPendingTimers();
  }, [clearPendingTimers]);

  const triggerErrorShake = useCallback(() => {
    shakeAnim.stopAnimation();
    shakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: -10, duration: 55, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 10, duration: 55, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -8, duration: 55, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 8, duration: 55, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -4, duration: 50, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 50, easing: Easing.linear, useNativeDriver: true }),
    ]).start();
  }, [shakeAnim]);

  const handleDigitPress = useCallback(
    (digit: string) => {
      if (!pinConfigured || isValidatingRef.current || pinRef.current.length >= PIN_LENGTH) {
        return;
      }

      const nextPin = pinRef.current + digit;
      pinRef.current = nextPin;
      setPin(nextPin);
      setError((prev) => (prev ? null : prev));

      if (nextPin.length === PIN_LENGTH) {
        isValidatingRef.current = true;
        setIsValidating(true);

        // Let the 6th dot paint before running verification & mounting the main app
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = null;
          if (verifyPinHash(nextPin, EXPECTED_PIN_HASH)) {
            pinRef.current = '';
            isValidatingRef.current = false;
            setError(null);
            setIsValidating(false);
            setPin('');
            onUnlock();
          } else {
            setError('Incorrect PIN. Please try again.');
            triggerErrorShake();
            clearPendingTimers();
            resetTimerRef.current = setTimeout(() => {
              pinRef.current = '';
              isValidatingRef.current = false;
              setPin('');
              setIsValidating(false);
              resetTimerRef.current = null;
            }, 420);
          }
        });
      }
    },
    [pinConfigured, onUnlock, triggerErrorShake, clearPendingTimers]
  );

  const handleBackspace = useCallback(() => {
    if (!pinConfigured || isValidatingRef.current || pinRef.current.length === 0) {
      return;
    }
    const nextPin = pinRef.current.slice(0, -1);
    pinRef.current = nextPin;
    setPin(nextPin);
    setError((prev) => (prev ? null : prev));
  }, [pinConfigured]);

  const handleClear = useCallback(() => {
    if (!pinConfigured || isValidatingRef.current || pinRef.current.length === 0) {
      return;
    }
    pinRef.current = '';
    setPin('');
    setError(null);
  }, [pinConfigured]);

  const statusMessage = !pinConfigured
    ? 'PIN is not configured. Set EXPO_PUBLIC_PIN_HASH in .env.'
    : error;

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: Math.max(insets.top, 20),
          paddingBottom: Math.max(insets.bottom, 20),
        },
      ]}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.logoWrap}>
          <Image
            source={require('../../../assets/Logo.jpeg')}
            style={styles.logo}
            resizeMode="contain"
          />
          <View style={styles.lockBadge}>
            <Lock size={14} color="#FFFFFF" />
          </View>
        </View>
        <Text style={styles.title}>Interior Gallery</Text>
        <Text style={styles.subtitle}>Enter 6-digit PIN to unlock</Text>
      </View>

      {/* PIN Dots */}
      <View style={styles.dotsSection}>
        <Animated.View
          style={[
            styles.dotsRow,
            { transform: [{ translateX: shakeAnim }] },
          ]}
        >
          {Array.from({ length: PIN_LENGTH }).map((_, index) => {
            const isFilled = index < pin.length;
            const isError = Boolean(error) && isFilled;
            return (
              <View
                key={index}
                style={[
                  styles.dot,
                  isFilled && styles.dotFilled,
                  isError && styles.dotError,
                ]}
              />
            );
          })}
        </Animated.View>

        <View style={styles.messageBox}>
          {statusMessage ? (
            <Text style={styles.errorText}>{statusMessage}</Text>
          ) : null}
        </View>
      </View>

      {/* Numeric Keypad */}
      <View style={styles.keypad}>
        {KEYPAD_ROWS.map((row, rowIndex) => (
          <View key={rowIndex} style={styles.keypadRow}>
            {row.map((key) => {
              if (key === 'clear') {
                const canClear = pinConfigured && pin.length > 0 && !isValidating;
                return (
                  <Pressable
                    key={key}
                    style={({ pressed }) => [
                      styles.keyAction,
                      pressed && canClear && styles.keyActionPressed,
                      !canClear && styles.keyHidden,
                    ]}
                    onPressIn={handleClear}
                    disabled={!canClear}
                    accessibilityRole="button"
                    accessibilityLabel="Clear PIN"
                  >
                    <RNText style={styles.clearText}>Clear</RNText>
                  </Pressable>
                );
              }

              if (key === 'backspace') {
                const canBackspace = pinConfigured && pin.length > 0 && !isValidating;
                return (
                  <Pressable
                    key={key}
                    style={({ pressed }) => [
                      styles.keyAction,
                      pressed && canBackspace && styles.keyActionPressed,
                      !canBackspace && styles.keyDisabled,
                    ]}
                    onPressIn={handleBackspace}
                    disabled={!canBackspace}
                    accessibilityRole="button"
                    accessibilityLabel="Delete last digit"
                  >
                    <Delete
                      size={24}
                      color={canBackspace ? theme.colors.text : theme.colors.textSecondary}
                    />
                  </Pressable>
                );
              }

              return (
                <DigitKey
                  key={key}
                  digit={key}
                  disabled={!pinConfigured || isValidating}
                  onPressDigit={handleDigitPress}
                />
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.background,
    paddingHorizontal: 24,
    justifyContent: 'space-between',
  },
  header: {
    alignItems: 'center',
    paddingTop: 20,
  },
  logoWrap: {
    position: 'relative',
    marginBottom: 14,
  },
  logo: {
    width: 76,
    height: 76,
    borderRadius: 18,
  },
  lockBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.colors.primary,
    borderWidth: 2,
    borderColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: theme.colors.text,
    letterSpacing: 0.2,
  },
  subtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 6,
    fontWeight: '500',
  },
  dotsSection: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  dot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    backgroundColor: theme.colors.surface,
  },
  dotFilled: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primary,
  },
  dotError: {
    borderColor: theme.colors.error,
    backgroundColor: theme.colors.error,
  },
  messageBox: {
    minHeight: 24,
    marginTop: 14,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.error,
    textAlign: 'center',
  },
  keypad: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingBottom: 12,
  },
  keypadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
  },
  keyButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  keyButtonPressed: {
    backgroundColor: '#E2E8F0',
    transform: [{ scale: 0.94 }],
  },
  keyAction: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyActionPressed: {
    backgroundColor: '#E2E8F0',
    transform: [{ scale: 0.94 }],
  },
  keyDisabled: {
    opacity: 0.35,
  },
  keyHidden: {
    opacity: 0,
  },
  keyText: {
    fontSize: 26,
    fontWeight: '600',
    color: theme.colors.text,
  },
  clearText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
});
