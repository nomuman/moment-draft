const test=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {execFileSync}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const {join}=require('node:path');
const fs=require('node:fs/promises');
const os=require('node:os');
test('a cut includes the chosen moment at the start, middle and end of a clip',async()=>{
  const dir=await fs.mkdtemp(join(os.tmpdir(),'seconds-'));
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage({offline:true,locale:'en',viewport:{width:320,height:720}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(6000);
    await page.goto(pathToFileURL(join(__dirname,'../seconds.html')).href);
    assert.ok(await page.isDisabled('#save'));
    for (const duration of [8,2]){
      const video=join(dir,'trip-'+duration+'.webm');
      execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=160x100:r=20:d='+duration,'-c:v','libvpx',video]);
      await page.setInputFiles('#file',video);
      await page.waitForSelector('#pin:enabled');
      for(const point of [0,duration/2,duration-.05]){
        await page.evaluate(t=>{document.querySelector('video').currentTime=t},point);
        await page.click('#pin');await page.waitForSelector('#save:enabled');
        if(duration===2)assert.match(await page.innerText('#notice'),/whole clip/);
        else if(point===0)assert.match(await page.innerText('#notice'),/middle/);
        const [a,b,c]=await page.evaluate(()=>Array.from(document.querySelectorAll('time'),el=>Number(el.dataset.t)));
        assert.ok(a<=point&&Math.abs(b-point)<.01&&c>=point-.05&&c<=duration);
        assert.ok(Math.abs(c-a-Math.min(duration,6))<.12);
      }
      await page.evaluate(()=>{document.querySelector('video').currentTime=0.99});
      await page.click('#pin');await page.waitForSelector('#save:enabled');
      if(duration===8){
        const range=await page.textContent('#status');
        await page.locator('#bias').press('End');
        await page.waitForSelector('#save:enabled');
        assert.notEqual(await page.textContent('#status'),range);
        assert.equal(await page.locator('time').nth(1).textContent(),'0.990');
      }
      else assert.ok(await page.isDisabled('#bias'));
      const [download]=await Promise.all([page.waitForEvent('download'),page.click('#save')]);
      const png=await fs.readFile(await download.path());
      assert.equal(png.toString('ascii',1,4),'PNG');
      assert.equal(png.readUInt32BE(20),442);
      assert.ok(!png.includes(Buffer.from('trip-')));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.click('#reset');
      assert.ok(await page.isDisabled('#save'));
      assert.equal(await page.locator('video[controls]').getAttribute('src'),null);
    }
    await page.setInputFiles('#file',{name:'broken.webm',mimeType:'video/webm',buffer:Buffer.from('bad')});
    await page.waitForSelector('#error:visible');
    assert.ok(await page.isDisabled('#pin'));
    assert.deepEqual(errors,[]);
  } finally{await browser.close();await fs.rm(dir,{recursive:true,force:true})}
});

test('preview both cuts without losing the moment, then clear during playback', async t => {
  const dir=await fs.mkdtemp(join(os.tmpdir(),'preview-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const video=join(dir,'moving.webm');
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=160x100:r=20:d=14','-c:v','libvpx',video]);
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage({offline:true,locale:'ja',viewport:{width:320,height:720}});
  page.setDefaultTimeout(5000);
  await page.goto(pathToFileURL(join(__dirname,'../seconds.html')).href);
  await page.setInputFiles('#file',video);
  await page.waitForSelector('#pin:enabled');
  await page.evaluate(()=>{document.querySelector('video').currentTime=7});
  await page.click('#pin');
  for(const start of [1.05,6.95]){
    await page.click('#opposite');
    await page.click('#preview');
    await page.waitForFunction(t=>{
      const v=document.querySelector('#cut');
      return v.muted && !v.paused && v.currentTime>=t && v.currentTime<t+1;
    },start);
    assert.equal(await page.locator('time').nth(1).textContent(),'7.000');
    assert.equal(await page.locator('video').first().evaluate(v=>v.currentTime),7);
    if(start<2){
      await page.locator('#cut').evaluate(v=>{v.currentTime=7.2});
      await page.waitForSelector('#cut',{state:'hidden'});
    }
  }
  await page.click('#reset');
  assert.equal(await page.locator('#cut').getAttribute('src'),null);
  assert.ok(await page.isDisabled('#preview'));
  assert.ok(await page.isDisabled('#save'));
});
