// React side of the Elitra panel: renders every component from components/*.jsx (see build.py).
// Each component gets props { api, location }: api.get(path) / api.post(path, obj) talk to server.py.
import { Component } from 'react';
import { createRoot } from 'react-dom/client';
import components from '../components/_index.gen.js';

class Boundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <div style={{ color: '#f85149', font: '12px ui-monospace,Consolas,monospace', padding: '6px 10px',
          background: '#0d1117', border: '1px solid #f85149', borderRadius: 8 }}>
          ⚠ {this.props.name}: {String(this.state.error.message || this.state.error)}
        </div>
      );
    }
    return this.props.children;
  }
}

function App({ ctx }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {components.map(({ name, Component: C }) => (
        <Boundary key={name} name={name}><C {...ctx} /></Boundary>
      ))}
    </div>
  );
}

export const count = components.length;
export function mount(container, ctx) {
  const root = createRoot(container);
  root.render(<App ctx={ctx} />);
  return () => root.unmount();
}
