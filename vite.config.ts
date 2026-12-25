import { defineConfig } from 'vite';
import {readFileSync} from 'node:fs';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({base:'./', define:{__APP_VERSION__:JSON.stringify(JSON.parse(readFileSync(new URL('./package.json',import.meta.url),'utf8')).version)}, plugins:[react(),tailwindcss()], server:{port:5173,strictPort:true}});
