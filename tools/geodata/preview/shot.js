const {chromium}=require('playwright');
(async()=>{
 const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const pg=await b.newPage({viewport:{width:411,height:700},deviceScaleFactor:2});
 pg.on('console',m=>{ if(m.type()==='error') console.log('console:',m.text().slice(0,200)); });
 const views=[['germany',51.1,10.4,5.3],['thueringen',50.9,11.2,8],['erfurt',50.977,11.03,12],['erfurt_center',50.978,11.029,15.2]];
 for (const [n,lat,lon,z] of views){
   await pg.goto(`http://localhost:8765/index.html?lat=${lat}&lon=${lon}&z=${z}`);
   await pg.waitForFunction('window.idle===true',null,{timeout:120000}).catch(()=>console.log('timeout',n));
   const errs=await pg.evaluate('window.errors'); if(errs&&errs.length) console.log(n,'errors',errs.slice(0,5));
   await pg.screenshot({path:`shot_${n}.png`}); console.log('shot',n);
 }
 await b.close();
})();
