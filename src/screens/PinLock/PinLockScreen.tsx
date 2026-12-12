import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Image,
  Animated,
  Easing,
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

interface Props {
  lockGeneration: number;
  onUnlock: () => void;
}

export default function PinLockScreen({ lockGeneration, onUnlock }: Props) {
  const insets = useSafeAreaInsets();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState(false);

  const shakeAnim = useRef(new Animated.Value(0)).current;
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pinConfigured = isPinHashConfigured(EXPECTED_PIN_HASH);

  const clearPendingTimer = useCallback(() => {
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  }, []);

  // Reset partial PIN and error whenever a new lock cycle occurs (e.g. background -> foreground)
  useEffect(() => {
    clearPendingTimer();
    shakeAnim.stopAnimation();
    shakeAnim.setValue(0);
    setPin('');
    setError(null);
    setIsValidating(false);
  }, [lockGeneration, clearPendingTimer, shakeAnim]);

  useEffect(() => {
    return () => clearPendingTimer();
  }, [clearPendingTimer]);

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
      if (!pinConfigured || isValidating || pin.length >= PIN_LENGTH) {
        return;
      }

      const nextPin = pin + digit;
      setPin(nextPin);
      if (error) {
        setError(null);
      }

      if (nextPin.length === PIN_LENGTH) {
        setIsValidating(true);
        if (verifyPinHash(nextPin, EXPECTED_PIN_HASH)) {
          setError(null);
          setIsValidating(false);
          setPin('');
          onUnlock();
        } else {
          setError('Incorrect PIN. Please try again.');
          triggerErrorShake();
          clearPendingTimer();
          resetTimerRef.current = setTimeout(() => {
            setPin('');
            setIsValidating(false);
            resetTimerRef.current = null;
          }, 420);
        }
      }
    },
    [pin, pinConfigured, isValidating, error, onUnlock, triggerErrorShake, clearPendingTimer]
  );

  const handleBackspace = useCallback(() => {
    if (!pinConfigured || isValidating || pin.length === 0) {
      return;
    }
    setPin((prev) => prev.slice(0, -1));
    if (error) {
      setError(null);
    }
  }, [pinConfigured, isValidating, pin.length, error]);

  const handleClear = useCallback(() => {
    if (!pinConfigured || isValidating || pin.length === 0) {
      return;
    }
    setPin('');
    setError(null);
  }, [pinConfigured, isValidating, pin.length]);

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
                  <TouchableOpacity
                    key={key}
                    style={[styles.keyAction, !canClear && styles.keyHidden]}
                    onPress={handleClear}
                    disabled={!canClear}
                    activeOpacity={0.6}
                    accessibilityRole="button"
                    accessibilityLabel="Clear PIN"
                  >
                    <Text style={styles.clearText}>Clear</Text>
                  </TouchableOpacity>
                );
              }

              if (key === 'backspace') {
                const canBackspace = pinConfigured && pin.length > 0 && !isValidating;
                return (
                  <TouchableOpacity
                    key={key}
                    style={[styles.keyAction, !canBackspace && styles.keyDisabled]}
                    onPress={handleBackspace}
                    disabled={!canBackspace}
                    activeOpacity={0.6}
                    accessibilityRole="button"
                    accessibilityLabel="Delete last digit"
                  >
                    <Delete
                      size={24}
                      color={canBackspace ? theme.colors.text : theme.colors.textSecondary}
                    />
                  </TouchableOpacity>
                );
              }

              return (
                <TouchableOpacity
                  key={key}
                  style={[styles.keyButton, !pinConfigured && styles.keyDisabled]}
                  onPress={() => handleDigitPress(key)}
                  disabled={!pinConfigured || isValidating}
                  activeOpacity={0.65}
                  accessibilityRole="button"
                  accessibilityLabel={`Digit ${key}`}
                >
                  <Text style={styles.keyText}>{key}</Text>
                </TouchableOpacity>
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
  keyAction: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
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
