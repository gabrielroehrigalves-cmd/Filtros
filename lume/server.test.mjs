import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createLume } from './server.mjs';

test('API local do Lume', async t => {
  const storage = await mkdtemp(join(tmpdir(),'teste-lume-'));
  const server = createLume({storage});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async () => {
    server.close();
    server.closeAllConnections();
    await rm(storage,{recursive:true,force:true});
  });
  const get = (path,opts) => fetch('http://127.0.0.1:' + server.address().port + path,opts);
  const post = (path,body,type='application/json') => get(path,{method:'POST',body,headers:{'Content-Type':type}});
  await t.test('origem e arquivos privados',async () => {
    assert.equal((await get('/')).status,200);
    assert.equal((await get('/api/status',{headers:{Origin:'https://example.org'}})).status,403);
    for (const f of ['/server.mjs','/package.json','/.lume/projects/a.json','/%2Eenv'])
      assert.equal((await get(f)).status,404);
  });
  await t.test('salvar, listar e reabrir', async () => {
    const data = {name:'Pôr do sol',settings:{preset:'luz',intensity:0.33}};
    assert.equal((await post('/api/projects','[1]')).status,400);
    assert.equal((await post('/api/projects','oops')).status,400);
    const saved = await post('/api/projects',JSON.stringify(data));
    assert.equal(saved.status,201);
    const item = await saved.json();
    assert.deepEqual(await (await get('/api/projects')).json(),[item]);
    assert.deepEqual(await (await get('/api/projects/'+item.id)).json(),data);
  });
  await t.test('WebM para MP4',async sub => {
    if (!(await (await get('/api/status')).json()).mp4) return sub.skip('FFmpeg ausente');
    assert.equal((await post('/api/mp4','hello','video/webm')).status,422);
    const sample = spawnSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','testsrc2=size=160x120:rate=10:duration=0.5','-c:v','libvpx','-f','webm','pipe:1'],{windowsHide:true});
    assert.equal(sample.status,0,String(sample.stderr));
    const response = await post('/api/mp4',sample.stdout,'video/webm; codecs=vp8');
    assert.equal(response.status,200);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.toString('ascii',4,8),'ftyp');
    const decoded = spawnSync('ffmpeg',['-loglevel','error','-i','pipe:0','-f','null','-'],{windowsHide:true,input:bytes});
    assert.equal(decoded.status,0,String(decoded.stderr));
  });
});

