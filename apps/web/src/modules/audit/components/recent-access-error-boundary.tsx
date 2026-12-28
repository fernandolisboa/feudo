"use client";

import { Component, type ReactNode } from "react";

type BoundaryState = { hasError: boolean };

// "Seus acessos recentes" is one section of Privacidade, not the page
// itself: a failed read here falls back to nothing rendered, never to an
// error the household has to deal with, and never takes the rest of the page
// (export, deletion) down with it.
export class RecentAccessErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}
