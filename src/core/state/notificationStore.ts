import { Vibration } from "react-native";
import { create } from "zustand";

export interface InAppNotification {
  id: string;
  title: string;
  body: string;
  avatarEmoji?: string;
  route?: string;
  actionLabel?: string;
  createdAt: number;
}

interface NotificationState {
  current: InAppNotification | null;
  notify: (input: Omit<InAppNotification, "id" | "createdAt">) => void;
  dismiss: () => void;
}

const AUTO_DISMISS_MS = 4500;
let dismissTimer: ReturnType<typeof setTimeout> | null = null;

function clearDismissTimer() {
  if (dismissTimer) {
    clearTimeout(dismissTimer);
    dismissTimer = null;
  }
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  current: null,

  notify: (input) => {
    clearDismissTimer();

    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const notification: InAppNotification = {
      ...input,
      id,
      createdAt: Date.now(),
    };

    set({ current: notification });

    try {
      Vibration.vibrate(35);
    } catch {
      // Ignore vibration failures on unsupported hardware/emulators.
    }

    dismissTimer = setTimeout(() => {
      dismissTimer = null;
      if (get().current?.id === id) {
        set({ current: null });
      }
    }, AUTO_DISMISS_MS);
  },

  dismiss: () => {
    clearDismissTimer();
    set({ current: null });
  },
}));
