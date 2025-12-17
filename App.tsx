import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  PanResponder,
  Pressable,
  type LayoutChangeEvent,
  SafeAreaView,
  StyleSheet,
  Text,
  type View as ViewType,
  View,
} from 'react-native';

const ESP_IP = '192.168.1.201';
const ESP_WS_URL = `ws://${ESP_IP}/ws`;

const DECAY_INTERVAL_MS = 100;
const DUTY_MIN = 1;
const DUTY_MAX = 100;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function yToDuty(y: number, height: number): number {
  if (height <= 0) return DUTY_MIN;
  const normalized = clamp(y / height, 0, 1);
  return clamp(Math.round(normalized * (DUTY_MAX - DUTY_MIN)) + DUTY_MIN, DUTY_MIN, DUTY_MAX);
}

function dutyToY(duty: number, height: number): number {
  if (height <= 0) return 0;
  if (duty <= 0) return 0;
  const normalized = clamp((duty - DUTY_MIN) / (DUTY_MAX - DUTY_MIN), 0, 1);
  return normalized * height;
}

export default function App() {
  const [trackHeight, setTrackHeight] = useState(0);
  const [duty, setDuty] = useState(0); // 0..100 (0 only during decay/idle)
  const [isDragging, setIsDragging] = useState(false);

  const [wsStatus, setWsStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const wsRef = useRef<WebSocket | null>(null);
  const wsSpin = useRef(new Animated.Value(0)).current;
  const wsSpinLoopRef = useRef<Animated.CompositeAnimation | null>(null);

  const trackRef = useRef<ViewType | null>(null);
  const trackTopInWindowRef = useRef(0);
  const isDraggingRef = useRef(false);

  const lastSentDutyRef = useRef<number | null>(null);
  const decayTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const knobY = useRef(new Animated.Value(0)).current;
  const fillHeight = useRef(new Animated.Value(0)).current;

  const isWsConnected = wsStatus === 'connected';

  const sendWs = (text: string) => {
    const ws = wsRef.current;
    if (!ws) return;
    if (ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(text);
    } catch {
      // ignore
    }
  };

  const disconnectWs = () => {
    const ws = wsRef.current;
    wsRef.current = null;
    setWsStatus('disconnected');
    lastSentDutyRef.current = null;

    if (!ws) return;
    try {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send('stop');
      }
    } catch {
      // ignore
    }
    try {
      ws.close();
    } catch {
      // ignore
    }
  };

  const connectWs = () => {
    if (wsRef.current) return;
    setWsStatus('connecting');
    lastSentDutyRef.current = null;

    const ws = new WebSocket(ESP_WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      // If a newer socket replaced this one, ignore.
      if (wsRef.current !== ws) return;
      setWsStatus('connected');
      lastSentDutyRef.current = null;
    };

    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      setWsStatus('disconnected');
      lastSentDutyRef.current = null;
    };

    ws.onerror = () => {
      if (wsRef.current !== ws) return;
      // Let onclose handle final state, but ensure we don't keep “connecting” forever.
      wsRef.current = null;
      setWsStatus('disconnected');
      lastSentDutyRef.current = null;
      try {
        ws.close();
      } catch {
        // ignore
      }
    };
  };

  const stopDecay = () => {
    if (decayTimerRef.current != null) {
      clearInterval(decayTimerRef.current);
      decayTimerRef.current = null;
    }
  };

  const startDecay = () => {
    stopDecay();
    decayTimerRef.current = setInterval(() => {
      if (isDraggingRef.current) return;
      setDuty((prev) => {
        if (prev <= 0) return 0;
        return prev - 1;
      });
    }, DECAY_INTERVAL_MS);
  };

  const refreshTrackTop = () => {
    const track = trackRef.current;
    if (!track) return;
    track.measureInWindow((_x, y) => {
      trackTopInWindowRef.current = y;
    });
  };

  const updateDutyFromRelativeY = (relativeY: number) => {
    if (trackHeight <= 0) return;
    const nextDuty = yToDuty(relativeY, trackHeight);
    setDuty((prev) => (prev === nextDuty ? prev : nextDuty));
  };

  const updateDutyFromPageY = (pageY: number) => {
    if (trackHeight <= 0) return;
    const relativeY = pageY - trackTopInWindowRef.current;
    updateDutyFromRelativeY(relativeY);
  };

  const handleTrackLayout = (e: LayoutChangeEvent) => {
    setTrackHeight(e.nativeEvent.layout.height);
    // Ensure we have an up-to-date window position for absolute mapping.
    requestAnimationFrame(() => refreshTrackTop());
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          stopDecay();
          setIsDragging(true);
          isDraggingRef.current = true;
          refreshTrackTop();

          const pageY = evt.nativeEvent.pageY;
          if (typeof pageY === 'number') {
            updateDutyFromPageY(pageY);
          }
        },
        onPanResponderMove: (evt, gestureState) => {
          const pageY = evt.nativeEvent.pageY;
          if (typeof pageY === 'number') {
            updateDutyFromPageY(pageY);
            return;
          }
          // Fallback: gestureState uses absolute screen coords.
          if (typeof gestureState.moveY === 'number') {
            updateDutyFromPageY(gestureState.moveY);
          }
        },
        onPanResponderRelease: () => {
          setIsDragging(false);
          isDraggingRef.current = false;
          startDecay();
        },
        onPanResponderTerminate: () => {
          setIsDragging(false);
          isDraggingRef.current = false;
          startDecay();
        },
      }),
    // trackHeight is needed for mapping; other values are refs.
    [trackHeight]
  );

  useEffect(() => {
    const nextY = dutyToY(duty, trackHeight);
    Animated.timing(knobY, {
      toValue: nextY,
      duration: isDragging ? 0 : 90,
      useNativeDriver: true,
    }).start();

    const nextFill = trackHeight <= 0 ? 0 : clamp((duty / DUTY_MAX) * trackHeight, 0, trackHeight);
    Animated.timing(fillHeight, {
      toValue: nextFill,
      duration: isDragging ? 0 : 90,
      useNativeDriver: false,
    }).start();
  }, [duty, trackHeight, isDragging, knobY, fillHeight]);

  useEffect(() => {
    if (wsStatus === 'connecting') {
      wsSpin.setValue(0);
      wsSpinLoopRef.current?.stop();
      wsSpinLoopRef.current = Animated.loop(
        Animated.timing(wsSpin, {
          toValue: 1,
          duration: 900,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      );
      wsSpinLoopRef.current.start();
      return;
    }

    wsSpinLoopRef.current?.stop();
    wsSpinLoopRef.current = null;
    wsSpin.setValue(0);
  }, [wsStatus, wsSpin]);

  useEffect(() => {
    if (!isWsConnected) return;

    // Send stop once when duty reaches 0.
    if (duty <= 0) {
      if (lastSentDutyRef.current === 0) return;
      lastSentDutyRef.current = 0;
      sendWs('stop');
      return;
    }

    if (lastSentDutyRef.current === duty) return;
    lastSentDutyRef.current = duty;
    sendWs(`right:${duty}`);
  }, [duty, isWsConnected]);

  useEffect(() => {
    return () => {
      stopDecay();
      wsSpinLoopRef.current?.stop();
      disconnectWs();
    };
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <Text style={styles.title}>Motor Control</Text>

        <View style={styles.wsRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (wsStatus === 'connected') {
                disconnectWs();
                return;
              }
              if (wsStatus === 'connecting') return;
              connectWs();
            }}
            style={({ pressed }) => [
              styles.wsButton,
              wsStatus === 'connected' ? styles.wsButtonConnected : styles.wsButtonDisconnected,
              wsStatus === 'connecting' ? styles.wsButtonConnecting : null,
              pressed ? styles.wsButtonPressed : null,
            ]}
          >
            <Animated.View
              style={{
                transform: [
                  {
                    rotate: wsSpin.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0deg', '360deg'],
                    }),
                  },
                ],
              }}
            >
              <Text style={styles.wsButtonText}>WS</Text>
            </Animated.View>
          </Pressable>

          <Text style={styles.wsStateText}>
            {wsStatus === 'connected'
              ? 'Connected'
              : wsStatus === 'connecting'
                ? 'Connecting…'
                : 'Disconnected'}
          </Text>
        </View>

        <View style={styles.valueRow}>
          <Text style={styles.valueLabel}>Duty</Text>
          <Text style={styles.valueNumber}>{duty}</Text>
          <Text style={styles.valueSuffix}>/ 100</Text>
        </View>

        <View style={styles.trackWrap} {...panResponder.panHandlers}>
          <View ref={trackRef} style={styles.track} onLayout={handleTrackLayout}>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.fill,
                {
                  height: fillHeight,
                },
              ]}
            />
            <Animated.View
              pointerEvents="none"
              style={[
                styles.knob,
                {
                  transform: [{ translateY: knobY }],
                },
              ]}
            />
          </View>
        </View>

        <Text style={styles.hint}>
          Yukarıdan aşağı sürükle (1 → 100). Elini kaldırınca değer 0.1 sn’de 1 azalır.
        </Text>
        <Text style={styles.urlHint}>{ESP_WS_URL}</Text>

        <StatusBar style="auto" />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#fff',
  },
  container: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 24,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#111',
    marginBottom: 18,
  },
  wsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  wsButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  wsButtonConnected: {
    backgroundColor: '#22c55e',
    borderColor: '#16a34a',
  },
  wsButtonDisconnected: {
    backgroundColor: '#ef4444',
    borderColor: '#dc2626',
  },
  wsButtonConnecting: {
    opacity: 0.9,
  },
  wsButtonPressed: {
    opacity: 0.8,
  },
  wsButtonText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: 1,
  },
  wsStateText: {
    marginLeft: 12,
    color: '#444',
    fontSize: 14,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 18,
  },
  valueLabel: {
    fontSize: 16,
    color: '#444',
    marginRight: 10,
  },
  valueNumber: {
    fontSize: 44,
    fontWeight: '800',
    color: '#111',
  },
  valueSuffix: {
    fontSize: 16,
    color: '#444',
    marginLeft: 8,
  },
  trackWrap: {
    width: 110,
    flex: 1,
    maxHeight: 520,
    minHeight: 360,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
  },
  track: {
    width: 80,
    flex: 1,
    borderRadius: 16,
    backgroundColor: '#f2f2f2',
    borderWidth: 1,
    borderColor: '#ddd',
    overflow: 'hidden',
  },
  fill: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#cfcfcf',
  },
  knob: {
    position: 'absolute',
    left: 8,
    right: 8,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#111',
    opacity: 0.92,
  },
  hint: {
    textAlign: 'center',
    color: '#444',
    marginTop: 14,
  },
  urlHint: {
    marginTop: 6,
    fontSize: 12,
    color: '#666',
  },
});
