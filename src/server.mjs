import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import {servePortal} from './portal-server.mjs';
const routes = { '/': ['../web/index.html','text/html'], '/app.mjs':['../web/app.mjs','text/javascript'], '/style.css':['../web/style.css','text/css'], '/src/engine.mjs':['./engine.mjs','text/javascript'], '/src/fixtures.mjs':['./fixtures.mjs','text/javascript'], '/src/discovery.mjs':['./discovery.mjs','text/javascript'] };
const port=Number(process.env.PORT||4173);
export function makeServer(){return createServer(async (req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(servePortal(req,res,path))return;
  const entry=routes[path];
  if(req.method!=='GET'||!entry){res.writeHead(404);res.end('Not found');return;}
  try {const bytes=await readFile(new URL(entry[0],import.meta.url));res.writeHead(200,{'Content-Type':entry[1]+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'"});res.end(bytes);}
  catch {res.writeHead(500);res.end('Failed to serve demo');}
});}
if(process.argv[1] && new URL(import.meta.url).pathname===process.argv[1])makeServer().listen(port,'127.0.0.1',()=>console.log('Synthetic demo: http://127.0.0.1:'+port));
