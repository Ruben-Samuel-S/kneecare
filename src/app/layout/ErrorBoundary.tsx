import { Component, type ReactNode } from 'react';
import { PageProblem } from './PageProblem';

interface Props {
  /** A new key (the path) clears the error, so the sidebar leads out of a broken page. */
  resetKey: string;
  children: ReactNode;
}

interface State {
  error: unknown;
  key: string;
}

/** Keeps the app frame, status bar and a running recording alive when one page crashes. */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error ?? new Error('Unknown error') };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey === state.key ? null : { error: null, key: props.resetKey };
  }

  override render() {
    return this.state.error === null ? (
      this.props.children
    ) : (
      <PageProblem error={this.state.error} />
    );
  }
}
