"use client";

import { create } from "zustand";

interface UIState {
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  setSidebar: (open: boolean) => void;
  sidebarCollapsed: boolean;
  toggleSidebarCollapsed: () => void;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  toggleCart: () => void;
  /** The search at the top of every page. */
  searchOpen: boolean;
  searchText: string;
  openSearch: (text?: string) => void;
  setSearchText: (text: string) => void;
  closeSearch: () => void;
}

export const useUIStore = create<UIState>((set) => ({
  sidebarOpen: false,
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setSidebar: (open) => set({ sidebarOpen: open }),
  sidebarCollapsed: false,
  toggleSidebarCollapsed: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  cartOpen: false,
  setCartOpen: (open) => set({ cartOpen: open }),
  toggleCart: () => set((s) => ({ cartOpen: !s.cartOpen })),
  searchOpen: false,
  searchText: "",
  openSearch: (text) => set((s) => ({ searchOpen: true, searchText: text ?? s.searchText })),
  setSearchText: (searchText) => set({ searchText, searchOpen: true }),
  closeSearch: () => set({ searchOpen: false }),
}));