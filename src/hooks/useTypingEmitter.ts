import { useCallback, useEffect, useRef } from "react";
import { SyncCoordinator } from "@/core/sync/SyncCoordinator";

const HEARTBEAT_MS = 2500;
const IDLE_TIMEOUT_MS = 2200;

interface UseTypingEmitterOptions {
  targetId?: string;
  isGroup: boolean;
  enabled: boolean;
}

/**
 * Throttled composer typing emitter for 1-to-1 and group chats.
 * Sends `isTyping: true` immediately on first keystroke, heartbeats every 2.5s
 * while typing continues, and emits `isTyping: false` after 2.2s idle, on send,
 * when cleared, or on unmount.
 */
export function useTypingEmitter({
  targetId,
  isGroup,
  enabled,
}: UseTypingEmitterOptions) {
  const isTypingRef = useRef(false);
  const lastSentAtRef = useRef(0);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const emit = useCallback(
    (isTyping: boolean) => {
      if (!targetId) return;
      if (isGroup) {
        SyncCoordinator.sendGroupTypingStatus(targetId, isTyping);
      } else {
        SyncCoordinator.sendTypingStatus(targetId, isTyping);
      }
    },
    [isGroup, targetId]
  );

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const notifyTextChange = useCallback(
    (text: string) => {
      if (!enabled || !targetId) return;

      if (text.trim().length === 0) {
        clearIdleTimer();
        if (isTypingRef.current) {
          isTypingRef.current = false;
          emit(false);
        }
        return;
      }

      const now = Date.now();
      if (!isTypingRef.current || now - lastSentAtRef.current >= HEARTBEAT_MS) {
        isTypingRef.current = true;
        lastSentAtRef.current = now;
        emit(true);
      }

      clearIdleTimer();
      idleTimerRef.current = setTimeout(() => {
        idleTimerRef.current = null;
        if (isTypingRef.current) {
          isTypingRef.current = false;
          emit(false);
        }
      }, IDLE_TIMEOUT_MS);
    },
    [clearIdleTimer, emit, enabled, targetId]
  );

  const notifySent = useCallback(() => {
    clearIdleTimer();
    if (isTypingRef.current) {
      isTypingRef.current = false;
      emit(false);
    }
  }, [clearIdleTimer, emit]);

  useEffect(() => {
    return () => {
      clearIdleTimer();
      if (isTypingRef.current) {
        isTypingRef.current = false;
        emit(false);
      }
    };
  }, [clearIdleTimer, emit, enabled, targetId]);

  return { notifyTextChange, notifySent };
}
