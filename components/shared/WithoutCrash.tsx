"use client";

import { Component, type ReactNode } from "react";

/** A part of a page that may fail to start (3D graphics the browser doesn't have): it goes, and the page stays. */
export class WithoutCrash extends Component<{ children: ReactNode; onFail?: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onFail?.();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
