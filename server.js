import{createServer}from"http";import{createHash,randomBytes}from"crypto";
const PORT=parseInt(process.env.PORT||"3000");
const CH=process.env.CLIENT_TOKEN?h(process.env.CLIENT_TOKEN):null;
const WH=process.env.WORKER_TOKEN?h(process.env.WORKER_TOKEN):null;
if(!CH||!WH){console.error("Set CLIENT_TOKEN and WORKER_TOKEN");process.exit(1)}
function h(s){return createHash("sha256").update(s).digest("hex")}
const tasks=new Map();
function role(req){const t=(req.headers.authorization||"").replace(/^Bearer\s+/i,"");if(!t)return null;const x=h(t);return x===CH?"client":x===WH?"worker":null}
function rb(req){return new Promise(r=>{let d="";req.on("data",c=>d+=c);req.on("end",()=>r(d))})}
function j(res,s,d){res.writeHead(s,{"Content-Type":"application/json","Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"Authorization, Content-Type","Access-Control-Allow-Methods":"GET, POST, OPTIONS"});res.end(JSON.stringify(d))}
const subs=new Map();
function notify(id,ev){for(const r of(subs.get(id)||[])){try{r.write(`data: ${JSON.stringify(ev)}\n\n`);if(ev.type==="done"||ev.type==="error")r.end()}catch{}}if(ev.type==="done"||ev.type==="error")subs.delete(id)}
createServer(async(req,res)=>{
const url=new URL(req.url,`http://${req.headers.host}`);
if(req.method==="OPTIONS")return j(res,204,{});
if(url.pathname==="/health")return j(res,200,{ok:true,pending:[...tasks.values()].filter(t=>t.status==="pending").length,running:[...tasks.values()].filter(t=>t.status==="running").length});
const R=role(req);if(!R)return j(res,401,{error:"unauthorized"});
if(url.pathname==="/tasks"&&req.method==="POST"&&R==="client"){const b=JSON.parse(await rb(req));const id=randomBytes(8).toString("hex");tasks.set(id,{id,status:"pending",prompt:b.prompt,model:b.model||"sonnet",allowed_tools:b.allowed_tools||["Read","Bash","Glob","Grep"],system_prompt:b.system_prompt||null,working_dir:b.working_dir||null,max_turns:b.max_turns||10,created:Date.now(),started:null,completed:null,result:null,error:null,stream:[]});return j(res,201,{id,status:"pending"})}
if(url.pathname.match(/^\/tasks\/[a-f0-9]+$/)&&req.method==="GET"&&R==="client"){const id=url.pathname.split("/")[2];const t=tasks.get(id);if(!t)return j(res,404,{error:"not found"});return j(res,200,{id:t.id,status:t.status,result:t.result,error:t.error,stream:t.stream,elapsed:t.completed?(t.completed-t.started)/1000:t.started?(Date.now()-t.started)/1000:null})}
if(url.pathname==="/tasks"&&req.method==="GET"&&R==="client"){return j(res,200,[...tasks.values()].sort((a,b)=>b.created-a.created).slice(0,50).map(t=>({id:t.id,status:t.status,prompt:t.prompt.slice(0,100),created:new Date(t.created).toISOString()})))}
if(url.pathname==="/worker/poll"&&req.method==="GET"&&R==="worker"){for(const t of tasks.values()){if(t.status==="pending"){t.status="running";t.started=Date.now();return j(res,200,{id:t.id,prompt:t.prompt,model:t.model,allowed_tools:t.allowed_tools,system_prompt:t.system_prompt,working_dir:t.working_dir,max_turns:t.max_turns})}}return j(res,204,null)}
if(url.pathname.match(/^\/worker\/stream\/[a-f0-9]+$/)&&req.method==="POST"&&R==="worker"){const id=url.pathname.split("/")[3];const t=tasks.get(id);if(!t)return j(res,404,{error:"not found"});const b=JSON.parse(await rb(req));t.stream.push(b);notify(id,b);return j(res,200,{ok:true})}
if(url.pathname.match(/^\/worker\/complete\/[a-f0-9]+$/)&&req.method==="POST"&&R==="worker"){const id=url.pathname.split("/")[3];const t=tasks.get(id);if(!t)return j(res,404,{error:"not found"});const b=JSON.parse(await rb(req));t.status=b.error?"error":"done";t.result=b.result||null;t.error=b.error||null;t.completed=Date.now();notify(id,{type:t.status,result:t.result,error:t.error});return j(res,200,{ok:true})}
j(res,404,{error:"not found"})
}).listen(PORT,()=>console.log(`Queue on port ${PORT}`));
