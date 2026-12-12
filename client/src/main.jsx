import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/noto-sans-bengali/400.css';
import '@fontsource/noto-sans-bengali/600.css';
import '@fontsource/noto-sans-bengali/700.css';
import '@fontsource/noto-sans/400.css';
import '@fontsource/noto-sans/600.css';
import App from './App.jsx';
import './styles.css';

// অফলাইন: Service Worker (শুধু build করা অ্যাপে; https বা localhost লাগে) ও PWA manifest
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
if (!document.querySelector('link[rel="manifest"]')) {
  const l = document.createElement('link');
  l.rel = 'manifest';
  l.href = '/manifest.webmanifest';
  document.head.appendChild(l);
  const m = document.createElement('meta');
  m.name = 'theme-color';
  m.content = '#0f2a4a';
  document.head.appendChild(m);
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter><App /></BrowserRouter>
);