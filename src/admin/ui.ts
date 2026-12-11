import { ISSUER } from '../config.ts';
import { esc } from '../http.ts';
import { readUsers } from '../store/file.ts';
import type { User } from '../types.ts';
import type { Realm } from '../core/realm.ts';

export const page = (title: string, body: string) => `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>
:root{color-scheme:light dark;--bg:#0f1115;--card:#181b22;--bd:#2a2f3a;--fg:#e8eaf0;--mut:#8b93a5;--acc:#7c9cff}
@media(prefers-color-scheme:light){:root{--bg:#f6f7fb;--card:#fff;--bd:#dfe3ec;--fg:#1a1d26;--mut:#6b7385;--acc:#3b5bdb}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif;display:grid;place-items:start center;padding:48px 16px}
main{width:100%;max-width:560px}h1{font-size:22px;margin:0 0 4px}p.sub{color:var(--mut);margin:0 0 24px}
.warn{font-size:12px;color:var(--mut);border:1px dashed var(--bd);border-radius:8px;padding:6px 10px;margin-bottom:20px}
a.user,.row{display:flex;align-items:center;gap:12px;background:var(--card);border:1px solid var(--bd);border-radius:12px;padding:12px 14px;margin-bottom:10px;color:inherit;text-decoration:none}
a.user:hover{border-color:var(--acc)}.av{width:38px;height:38px;border-radius:50%;background:var(--acc);color:#fff;display:grid;place-items:center;font-weight:600;flex:none}
.grow{flex:1;min-width:0}.mut{color:var(--mut);font-size:13px}.tag{display:inline-block;font-size:12px;border:1px solid var(--bd);border-radius:99px;padding:0 8px;margin-right:4px}
input,textarea,button{font:inherit;color:inherit;background:var(--card);border:1px solid var(--bd);border-radius:8px;padding:8px 10px;width:100%;margin-bottom:8px}
button{cursor:pointer;width:auto}button.pri{background:var(--acc);border-color:var(--acc);color:#fff}code{background:var(--card);border:1px solid var(--bd);border-radius:6px;padding:1px 6px}
</style><main>${body}</main>`;

const avatar = (u: User) => `<div class=av>${esc((u.name || u.sub)[0].toUpperCase())}</div>`;

export const pickerPage = (q: URLSearchParams, realm: Realm) => page('Sign in', `
<h1>Sign in as…</h1><p class=sub>Mock sign-in for <b>${esc(new URL(q.get('redirect_uri')!).host)}</b>. Pick a user.</p>
<div class=warn>Oidcognito: dev only. No passwords, no real identity.</div>
${readUsers(realm.slug).map((u: User) => {
  const p = new URLSearchParams(q); p.set('sub', u.sub);
  return `<a class=user href="${realm.base}/pick?${esc(p)}">${avatar(u)}<div class=grow><b>${esc(u.name)}</b><div class=mut>${esc(u.email || u.sub)}</div></div><div>${(u.roles || []).map((r: string) => `<span class=tag>${esc(r)}</span>`).join('')}</div></a>`;
}).join('') || '<p class=mut>No users yet. Add some at <a href="/?realm=${esc(realm.slug)}">the manager</a>.</p>'}`);

export const adminPage = () => page('Oidcognito', `
<h1>Oidcognito</h1><p class=sub>Mock OIDC provider. One realm per project, each with its own users.</p>
<div class=row><select id=realm style="margin:0"></select><button id=delrealm>Delete realm</button></div>
<div class=row><span class=mut>Issuer</span><code class=grow id=issuer></code></div>
<div class=mut style="margin-bottom:16px">Discovery: <a id=disc></a></div>
<h3>Users</h3><div id=list></div>
<h3>Add / update user</h3>
<input id=sub placeholder="sub (unique id, e.g. dave)"><input id=name placeholder="Name"><input id=email placeholder="Email">
<input id=roles placeholder="Roles, comma separated (e.g. admin,editor)">
<textarea id=claims rows=3 placeholder='Extra claims as JSON, optional (e.g. {"tenant":"acme"})'></textarea>
<button class=pri onclick=save()>Save user</button><span id=err class=mut></span>
<h3>New realm</h3>
<input id=slug placeholder="slug, e.g. shop-admin (lowercase letters, digits, hyphens)">
<button class=pri onclick=addRealm()>Create realm</button><span id=rerr class=mut></span>
<script>
const ISSUER=${JSON.stringify(ISSUER).replace(/</g, '\\u003c')};
const $=i=>document.getElementById(i);
let realm=new URLSearchParams(location.search).get('realm')||'default';
const usersUrl=()=>'/api/realms/'+encodeURIComponent(realm)+'/users';
async function loadRealms(){const rs=await (await fetch('/api/realms')).json();
if(!rs.includes(realm))realm='default';
$('realm').innerHTML=rs.map(r=>'<option>'+r+'</option>').join('');$('realm').value=realm;
const iss=realm==='default'?ISSUER:ISSUER+'/realms/'+realm;
$('issuer').textContent=iss;$('disc').textContent=iss+'/.well-known/openid-configuration';$('disc').href=$('disc').textContent;
$('delrealm').hidden=realm==='default';history.replaceState(null,'','/?realm='+realm);load()}
$('realm').onchange=()=>{realm=$('realm').value;loadRealms()};
$('delrealm').onclick=async()=>{if(confirm('Delete realm '+realm+' and all its users?')){await fetch('/api/realms/'+realm,{method:'DELETE'});realm='default';loadRealms()}};
async function addRealm(){const s=$('slug').value.trim();const r=await fetch('/api/realms/'+encodeURIComponent(s),{method:'PUT'});
$('rerr').textContent=r.ok?'':' '+(await r.json()).error;if(r.ok){realm=s;$('slug').value='';loadRealms()}}
async function load(){const us=await (await fetch(usersUrl())).json();
$('list').innerHTML=us.map(u=>'<div class=row><div class=av>'+u.name[0].toUpperCase()+'</div><div class=grow><b></b><div class=mut></div></div><button>Delete</button></div>').join('');
[...$('list').children].forEach((el,i)=>{const u=us[i];el.querySelector('b').textContent=u.name+' ('+u.sub+')';
el.querySelector('.mut').textContent=(u.email||'')+'  ['+(u.roles||[]).join(', ')+']';
el.querySelector('button').onclick=async()=>{await fetch(usersUrl()+'/'+encodeURIComponent(u.sub),{method:'DELETE'});load()}})}
async function save(){let claims={};try{claims=JSON.parse($('claims').value||'{}')}catch{return $('err').textContent=' claims is not valid JSON'}
const sub=$('sub').value.trim();const r=await fetch(usersUrl()+'/'+encodeURIComponent(sub),{method:'PUT',headers:{'content-type':'application/json'},
body:JSON.stringify({sub,name:$('name').value||sub,email:$('email').value,roles:$('roles').value.split(',').map(s=>s.trim()).filter(Boolean),claims})});
$('err').textContent=r.ok?'':' '+(await r.json()).error;if(r.ok)load()}
loadRealms()</script>`);
