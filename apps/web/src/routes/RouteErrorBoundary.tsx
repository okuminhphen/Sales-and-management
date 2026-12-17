import { Component, type ErrorInfo, type ReactNode } from "react";

import { Button, FeedbackState } from "../components/ui";

type Props = { children: ReactNode };
type State = { failed: boolean };

export default class RouteErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Rendering a safe recovery screen is intentional; no sensitive error details are logged.
  }

  render() {
    if (this.state.failed) {
      return (
        <FeedbackState
          action={<Button onClick={() => window.location.reload()}>Tải lại ứng dụng</Button>}
          message="Không thể tải phần giao diện này. Kết nối có thể đã bị gián đoạn hoặc ứng dụng vừa được cập nhật."
          state="error"
          title="Giao diện chưa tải được"
        />
      );
    }
    return this.props.children;
  }
}
