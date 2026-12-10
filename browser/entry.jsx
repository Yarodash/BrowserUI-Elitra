// Entry of the React console: ElitraUI.mount(container, {api, onPoll, height, state}) -> unmount().
// All data is in store.js, all visuals in ui/App.jsx. ctx.state.draft mirrors the site-style draft flag.
import { Component } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../ui/App.jsx';
import { createStore } from './store.js';

class Boundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <div style={{ color: '#f85149', font: '12px monospace', padding: '6px 10px', background: '#161b22', border: '1px solid #f85149', borderRadius: 8 }}>
          ⚠ консоль: {String(this.state.error.message || this.state.error)}
        </div>
      );
    }
    return this.props.children;
  }
}

export function mount(container, ctx) {
  ctx = ctx || {};
  ctx.state = ctx.state || {};
  const store = createStore(ctx);
  const root = createRoot(container);
  root.render(<Boundary><App store={store} /></Boundary>);
  return () => { store.stop(); root.unmount(); };
}
