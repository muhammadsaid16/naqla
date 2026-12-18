import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/noto-sans-arabic';
import App from './App';
import {UiVersionProvider} from './ui/UiVersions';
import './styles.css';
import './openings.css';
import './learning.css';
import './workspace.css';
import './ui/versions.css';

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() { return { error: true }; }
  render() {
    if (this.state.error) return <main className="fatal-error" dir="rtl"><h1>تعذّر فتح مساحة التدريب.</h1><p>أعد تحميل الصفحة. لو المشكلة مستمرة، جرّب فتحها في متصفح حديث.</p><button type="button" onClick={() => window.location.reload()}>أعد تحميل الصفحة</button></main>;
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(<ErrorBoundary><UiVersionProvider><App /></UiVersionProvider></ErrorBoundary>);
