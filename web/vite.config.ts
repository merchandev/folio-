import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {cpSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
// PDF resources are served from this application, including in Docker and offline dev.
for(const folder of ['cmaps','standard_fonts','wasm','iccs']){
  const destination=fileURLToPath(new URL('./public/pdfjs/'+folder,import.meta.url));
  mkdirSync(destination,{recursive:true});
  cpSync(fileURLToPath(new URL('./node_modules/pdfjs-dist/'+folder,import.meta.url)),destination,{recursive:true});
}
cpSync(fileURLToPath(new URL('./node_modules/pdfjs-dist/LICENSE',import.meta.url)),fileURLToPath(new URL('./public/pdfjs/LICENSE-pdfjs',import.meta.url)));
cpSync(fileURLToPath(new URL('./node_modules/page-flip/LICENSE',import.meta.url)),fileURLToPath(new URL('./public/pdfjs/LICENSE-page-flip',import.meta.url)));
export default defineConfig({plugins:[react(),tailwindcss()],server:{proxy:{'/api':'http://localhost:3001','/uploads':'http://localhost:3001'}}});
