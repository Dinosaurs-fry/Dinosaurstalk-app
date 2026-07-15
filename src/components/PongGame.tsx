import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, PanResponder, Pressable } from 'react-native';
import { Socket } from 'socket.io-client';

const FIELD_W = 400;
const FIELD_H = 600;

type PongState = {
  status: 'waiting' | 'playing' | 'paused' | 'finished';
  ball: { x: number; y: number };
  paddles: { player: { x: number }; admin: { x: number } };
  score: { player: number; admin: number };
  winner: 'player' | 'admin' | null;
};

export default function PongGame({
  socket,
  role,
  onClose,
}: {
  socket: Socket;
  role: 'admin' | 'player';
  onClose: () => void;
}) {
  const isFlipped = role === 'admin';
  const [state, setState] = useState<PongState | null>(null);
  const [layoutSize, setLayoutSize] = useState({ width: 300, height: 450 });

  useEffect(() => {
    const handleState = (s: PongState) => setState(s);
    socket.on('pong:state', handleState);
    return () => {
      socket.off('pong:state', handleState);
    };
  }, [socket]);

  const scaleX = layoutSize.width / FIELD_W;
  const scaleY = layoutSize.height / FIELD_H;

  const toScreenX = (x: number) => (isFlipped ? FIELD_W - x : x) * scaleX;
  const toScreenY = (y: number) => (isFlipped ? FIELD_H - y : y) * scaleY;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: (_evt, gesture) => {
        const localX = gesture.moveX;
        const serverX = isFlipped
          ? FIELD_W - localX / scaleX
          : localX / scaleX;
        socket.emit('pong:move', Math.max(0, Math.min(FIELD_W, serverX)));
      },
    })
  ).current;

  const startGame = () => socket.emit('pong:start');

  const myScore = state ? (role === 'admin' ? state.score.admin : state.score.player) : 0;
  const oppScore = state ? (role === 'admin' ? state.score.player : state.score.admin) : 0;

  return (
    <View style={styles.overlay}>
      <View style={styles.headerRow}>
        <Pressable onPress={onClose}>
          <Text style={styles.closeText}>{'< 채팅으로'}</Text>
        </Pressable>
        <Text style={styles.scoreText}>
          상대 {oppScore} : 나 {myScore}
        </Text>
      </View>

      <View
        style={styles.field}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          setLayoutSize({ width, height });
        }}
        {...panResponder.panHandlers}
      >
        {!state || state.status === 'waiting' ? (
          <View style={styles.centerBox}>
            <Pressable style={styles.startButton} onPress={startGame}>
              <Text style={styles.startButtonText}>게임 시작</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View
              style={[
                styles.paddle,
                {
                  left: toScreenX(
                    isFlipped ? state.paddles.player.x : state.paddles.admin.x
                  ),
                  top: toScreenY(isFlipped ? 588 : 20),
                  width: 80 * scaleX,
                  backgroundColor: '#9CA3AF',
                },
              ]}
            />
            <View
              style={[
                styles.ball,
                {
                  left: toScreenX(state.ball.x) - 8 * scaleX,
                  top: toScreenY(state.ball.y) - 8 * scaleY,
                  width: 16 * scaleX,
                  height: 16 * scaleY,
                  borderRadius: 8 * scaleX,
                },
              ]}
            />
            <View
              style={[
                styles.paddle,
                {
                  left: toScreenX(
                    isFlipped ? state.paddles.admin.x : state.paddles.player.x
                  ),
                  top: toScreenY(isFlipped ? 20 : 588),
                  width: 80 * scaleX,
                  backgroundColor: '#4F46E5',
                },
              ]}
            />
            {state.status === 'finished' && (
              <View style={styles.finishOverlay}>
                <Text style={styles.finishText}>
                  {state.winner === role ? '승리! 🎉' : '패배 😢'}
                </Text>
                <Pressable style={styles.startButton} onPress={startGame}>
                  <Text style={styles.startButtonText}>다시하기</Text>
                </Pressable>
              </View>
            )}
          </>
        )}
      </View>
      <Text style={styles.hint}>화면을 좌우로 드래그해서 패들을 움직이세요</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#F9FAFB' },
  headerRow: {
    paddingTop: 50,
    paddingBottom: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  closeText: { color: '#4F46E5', fontWeight: '600', fontSize: 15 },
  scoreText: { fontWeight: '700', fontSize: 15, color: '#111827' },
  field: {
    flex: 1,
    margin: 16,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#E5E7EB',
    overflow: 'hidden',
  },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  startButton: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 999,
  },
  startButtonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
  paddle: { position: 'absolute', height: 12, borderRadius: 4 },
  ball: { position: 'absolute', backgroundColor: '#111827' },
  finishOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  finishText: { fontSize: 22, fontWeight: '800', color: '#111827' },
  hint: {
    textAlign: 'center',
    color: '#9CA3AF',
    fontSize: 12,
    paddingBottom: 16,
  },
});
