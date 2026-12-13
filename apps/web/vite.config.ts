import {defineConfig} from 'vite';
const preview=process.env.VITE_PREVIEW==='1';
export default defineConfig({
 plugins:[
  {name:'zouba-local-api',async configureServer(){if(process.env.ZOUBA_BACKEND!=='dotnet')await import('../../tools/dev-api.mjs');}},
  // Design-preview builds are public demos: keep them out of search engines (Netlify _headers format).
  {name:'zouba-preview-noindex',apply:'build',generateBundle(){if(preview)this.emitFile({type:'asset',fileName:'_headers',source:'/*\n  X-Robots-Tag: noindex, nofollow\n'});}},
 ],
 // Uploaded media is served by the API too, from the folder beside its database.
 server:{allowedHosts:['terminal.local'],proxy:{'/api':process.env.API_PROXY||'http://127.0.0.1:5080','/uploads':process.env.API_PROXY||'http://127.0.0.1:5080'}}
});
