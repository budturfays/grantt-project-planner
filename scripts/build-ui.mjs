import { build } from 'esbuild';
await build({entryPoints:['src/App.jsx'],bundle:true,format:'esm',minify:true,target:'es2022',outfile:'dist/schedule-shell.js',legalComments:'inline',define:{'process.env.NODE_ENV':'"production"'},external:['/app.mjs','html2canvas','dompurify','canvg']});

