import { create } from "zustand";

interface UserSession {
  id: string;
  username: string;
  fullName: string;
  role: "admin" | "staff";
}

interface AppState {
  user: UserSession | null;
  setUser: (user: UserSession | null) => void;
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  setUser: (user) => set({ user })
}));
