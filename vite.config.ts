import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 纯前端单机应用：没有后端、没有账号、没有联网逻辑。
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5173, host: '127.0.0.1' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
