import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile, realpath } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { resolve, dirname, extname, join, sep } from 'node:path';
import { tmpdir } from 'node:os';

const entry = fileURLToPath(import.meta.url);
const root = dirname(entry);
const MiB = 1024 ** 2;
const mime = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8',
  '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp',
  '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.woff2':'font/woff2',
  '.cube':'text/plain', '.bin':'application/octet-stream'
};
const projectName = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const error = (status, message) => Object.assign(new Error(message), {status});

function json(res, status, value) {
  res.writeHead(status, {'Content-Type':mime['.json']});
  res.end(JSON.stringify(value));
}
async function body(req, format, limit) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== format)
    throw error(415,'Formato não suportado.');
  const large = () => error(413,'Arquivo acima do limite de ' + limit + ' MiB.');
  if (Number(req.headers['content-length']) > limit * MiB) throw large();
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    size += chunk.length;
    if (size > limit * MiB) throw large();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function send(res, path, type, head = false) {
  const info = await stat(path);
  if (!info.isFile()) throw error(404,'Arquivo indisponível.');
  res.writeHead(200, {'Content-Type':type, 'Content-Length':info.size});
  if (head) res.end();
  else await pipeline(createReadStream(path), res);
}
function convert(bytes, output, res) {
  return new Promise((ok, fail) => {
    // O FFmpeg recebe somente os bytes em stdin, sem acesso a URLs ou caminhos de entrada.
    const child = spawn('ffmpeg', [
      '-hide_banner','-loglevel','error','-nostdin','-nostats','-n',
      '-max_alloc','134217728','-protocol_whitelist','pipe','-threads','2',
      '-f','matroska,webm','-i','pipe:0','-map','0:v:0','-map','0:a:0?',
      '-map_metadata','-1','-map_chapters','-1','-sn','-dn',
      '-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2',
      '-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p',
      '-threads','3','-c:a','aac','-b:a','160k','-movflags','+faststart', output
    ], {windowsHide:true, stdio:['pipe','ignore','ignore']});
    let timeout = false;
    const cancel = () => child.kill('SIGKILL');
    const timer = setTimeout(() => {timeout=true; cancel();},300000);
    res.once('close',cancel);
    child.stdin.on('error', () => {}); // Entradas inválidas fecham o pipe cedo.
    child.on('error', () => fail(error(503,'FFmpeg indisponível.')));
    child.on('close', code => {
      clearTimeout(timer);
      res.off('close',cancel);
      if (timeout) fail(error(504,'Conversão excedeu cinco minutos.'));
      else if (code !== 0) fail(error(422,'Não foi possível converter o vídeo.'));
      else ok();
    });
    child.stdin.end(bytes);
  });
}

export function createLume({storage = join(root,'.lume')} = {}) {
  const mp4 = spawnSync('ffmpeg',['-version'],{windowsHide:true,timeout:4000}).status === 0;
  let busy = false;
  const base = join(storage,'projects');
  const server = createServer({requestTimeout:120000}, async (req,res) => {
    try {
      const port = server.address().port;
      const host = req.headers.host;
      if (!['127.0.0.1:' + port,'localhost:' + port].includes(host) ||
          (req.headers.origin && req.headers.origin !== 'http://' + host) ||
          req.headers['sec-fetch-site'] === 'cross-site')
        throw error(403,'Somente requisições locais.');
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('X-Frame-Options','DENY');
      res.setHeader('Cross-Origin-Resource-Policy','same-origin');
      res.setHeader('Cache-Control','no-store');
      const path = req.url.split('?')[0];
      const method = req.method;
      if (method === 'GET' && path === '/api/status') return json(res,200,{mp4});
      if (path === '/api/projects') {
        await mkdir(base,{recursive:true, mode:0o700});
        if (method === 'GET') {
          const list = [];
          for (const name of await readdir(base)) {
            if (!name.endsWith('.meta') || !projectName.test(name.slice(0,-5))) continue;
            list.push(JSON.parse(await readFile(join(base,name),'utf8')));
          }
          return json(res,200,list.sort((a,b) => b.updatedAt.localeCompare(a.updatedAt)));
        }
        if (method === 'POST') {
          const raw = await body(req,'application/json',25);
          let data;
          try { data = JSON.parse(raw); } catch { throw error(400,'JSON inválido.'); }
          if (!data || typeof data !== 'object' || Array.isArray(data))
            throw error(400,'O projeto deve ser um objeto.');
          const id = randomUUID();
          const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0,120) : 'Projeto';
          const meta = {id,name,updatedAt:new Date().toISOString()};
          const file = join(base,id);
          await writeFile(file + '.json',raw,{mode:0o600, flag:'wx'});
          await writeFile(file + '.tmp',JSON.stringify(meta),{mode:0o600, flag:'wx'});
          await rename(file + '.tmp',file + '.meta');
          return json(res,201,meta);
        }
      }
      if (method === 'GET' && path.startsWith('/api/projects/')) {
        const id = path.slice(14);
        if (projectName.test(id)) return await send(res,join(base,id + '.json'),mime['.json']);
      }
      if (method === 'POST' && path === '/api/mp4') {
        if (!mp4) throw error(503,'Instale FFmpeg com suporte a H.264 e reinicie o servidor.');
        if (busy) throw error(429,'Aguarde o fim da conversão.');
        busy = true;
        const output = join(tmpdir(),'lume-' + randomUUID() + '.mp4');
        try {
          const bytes = await body(req,'video/webm',128);
          if (bytes.length < 16 || bytes.readUInt32BE() !== 0x1a45dfa3 || !bytes.subarray(0,128).includes('webm'))
            throw error(422,'É necessário um vídeo WebM.');
          await convert(bytes,output,res);
          res.setHeader('Content-Disposition','attachment; filename="lume.mp4"');
          return await send(res,output,'video/mp4');
        } finally {
          busy = false;
          await rm(output,{force:true,maxRetries:2});
        }
      }
      const relative = path === '/' ? 'index.html' : path.slice(1);
      const ext = extname(relative);
      if (!['GET','HEAD'].includes(method) || !Object.hasOwn(mime,ext)
          || !/^(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.[a-z0-9]+$/i.test(relative)
          || /^(?:tests?\/|package\.json|package-lock\.json)/i.test(relative))
        throw error(404,'Recurso não encontrado.');
      const target = await realpath(join(root,relative));
      if (!target.startsWith(await realpath(root) + sep)) throw error(403,'Acesso negado.');
      await send(res,target,mime[ext],method === 'HEAD');
    } catch (err) {
      if (res.headersSent || res.destroyed) return res.destroy();
      if (!req.complete) res.setHeader('Connection','close');
      json(res,err.status || (err.code === 'ENOENT' ? 404 : 500),{error:err.status ? err.message : 'Recurso indisponível.'});
    }
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === entry) {
  const port = Number(process.env.PORT || 4173);
  const server = createLume();
  server.listen(port,'127.0.0.1',() => console.log('Lume disponível em http://127.0.0.1:' + server.address().port));
}
