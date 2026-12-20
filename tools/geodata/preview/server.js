const http=require('http'),fs=require('fs'),path=require('path');
const types={'.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css'};
http.createServer((req,res)=>{
  const p=path.join(__dirname,decodeURIComponent(req.url.split('?')[0]));
  fs.stat(p,(e,st)=>{ if(e||!st.isFile()){res.writeHead(404);return res.end();}
    const h={'Content-Type':types[path.extname(p)]||'application/octet-stream','Accept-Ranges':'bytes'};
    const r=req.headers.range;
    if(r){const m=/bytes=(\d+)-(\d*)/.exec(r);const s=+m[1],en=m[2]?+m[2]:st.size-1;
      res.writeHead(206,{...h,'Content-Range':`bytes ${s}-${en}/${st.size}`,'Content-Length':en-s+1});fs.createReadStream(p,{start:s,end:en}).pipe(res);}
    else{res.writeHead(200,{...h,'Content-Length':st.size});fs.createReadStream(p).pipe(res);}
  });
}).listen(8765);
