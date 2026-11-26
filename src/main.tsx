import React from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    setTimeout(() => this.setState({ hasError: false }), 100);
  }

  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

const root = createRoot(document.getElementById("root")!);

// PROTOTYPE, throwaway: /v2 loads the v2 mock (fake data, no backend) instead of the real app.
if (window.location.pathname.startsWith("/v2")) {
  void import("./v2-prototype/PrototypeApp").then(({ PrototypeApp }) => root.render(<PrototypeApp />));
} else {
  void import("./App.tsx").then(({ default: App }) =>
    root.render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    )
  );
}
