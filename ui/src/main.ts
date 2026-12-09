import { createApp } from 'vue';
import App from './App.vue';
import { locale } from './lib/i18n';
import './style.css';

// Reflect the detected locale in the document (a11y + browser heuristics).
document.documentElement.lang = locale.value;

createApp(App).mount('#app');