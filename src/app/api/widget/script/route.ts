import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { messagesOf } from '@/messages';
import { isForDevelopers } from '@/lib/developer';

export function GET() {
  if (!isForDevelopers()) return new Response(null, { status: 404 });
  const { webChat, message, send, chatError, staffReply, you, files, locked, attachment } =
    messagesOf.fa.crm;
  const labels = JSON.stringify({
    webChat,
    message,
    send,
    chatError,
    staffReply,
    you,
    files,
    locked,
    attachment,
  });
  const tokens = readFileSync(join(process.cwd(), 'src/styles/tokens.css'), 'utf8');
  const widget = readFileSync(join(process.cwd(), 'src/styles/widget.css'), 'utf8');
  const styles =
    ':host{' +
    tokens.slice(tokens.indexOf('{') + 1, tokens.indexOf('}')) +
    'color-scheme:light dark;}' +
    widget;
  const script = `(()=>{
 const script=document.currentScript, url=new URL('/api/widget/chat',script.src);
 const {businessId,id}=script.dataset, labels=${labels};
 const key='crm-chat:'+businessId+':'+id, bytes=crypto.getRandomValues(new Uint8Array(32));
 let token=btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').slice(0,43);
 try{token=localStorage.getItem(key)||token;localStorage.setItem(key,token)}catch{}
 const host=document.createElement('div');document.body.append(host);
 const root=host.attachShadow({mode:'open'});
 function el(tag,parent,text=''){const e=document.createElement(tag);e.textContent=text;parent.append(e);return e}
 el('style',root,${JSON.stringify(styles)});
 const box=el('section',root);box.hidden=true;box.lang='fa';box.setAttribute('aria-label',labels.webChat);
 const history=el('article',box);history.setAttribute('aria-live','polite');
 const error=el('div',box);error.setAttribute('role','status');
 const upload=el('input',box);upload.type='file';upload.accept='.jpg,.jpeg,.webp,.png,.pdf';upload.setAttribute('aria-label',labels.files);
 el('small',box,labels.locked+' · 512 KB');
 const form=el('form',box),field=el('input',form),submit=el('button',form,labels.send);
 field.required=false;field.maxLength=4096;field.placeholder=labels.message;field.setAttribute('aria-label',labels.message);
 const toggle=el('button',root,labels.webChat);toggle.type='button';toggle.setAttribute('aria-expanded','false');
 let pending=null,active=false,latest=0,seen=0;
 async function refresh(){
 if(active)return;active=true;
 const outgoing=pending;
 try{
 const response=await fetch(url,{method:'POST',credentials:'omit',headers:{'Content-Type':'text/plain'},body:JSON.stringify({id,businessId,token,send:outgoing||undefined})});
 if(!response.ok)throw Error();
 const rows=await response.json();error.textContent='';
 if(outgoing){pending=null;field.value='';upload.value='';submit.disabled=false;upload.disabled=false;field.disabled=false;field.focus()}
 for(const row of rows){if(row.position<=latest)continue;latest=row.position;
 el('p',history,(row.own?labels.you:labels.staffReply)+' — '+row.body);history.scrollTop=history.scrollHeight}
 if(!box.hidden)seen=latest;
 toggle.textContent=labels.webChat+(latest>seen?' ●':'');
 }catch{error.textContent=labels.chatError;if(outgoing){submit.disabled=false;upload.disabled=false;field.disabled=false}}
 finally{active=false;if(!outgoing&&pending)refresh()}
 }
 toggle.onclick=()=>{box.hidden=!box.hidden;toggle.setAttribute('aria-expanded',String(!box.hidden));if(!box.hidden){field.focus();refresh()}};
 upload.onchange=()=>{pending=null};
 form.onsubmit=async e=>{
 e.preventDefault();
 const file=upload.files[0], body=field.value.trim()||file?.name;
 if(!body)return;
 if(file&&file.size>524288){error.textContent=labels.attachment.invalid;return}
 upload.disabled=true;field.disabled=true;submit.disabled=true;
 try{
 if(pending?.body!==body){
 let data;
 if(file){
 const bytes=new Uint8Array(await file.arrayBuffer());let binary='';
 for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
 data={name:file.name,data:btoa(binary)};
 }
 pending={body,nonce:crypto.randomUUID(),upload:data};
 }
 refresh();
 }catch{error.textContent=labels.chatError;upload.disabled=false;field.disabled=false;submit.disabled=false}
 };
 const timer=setInterval(()=>{if(!host.isConnected)clearInterval(timer);else if(!document.hidden&&!pending)refresh()},3000);
 refresh();
})();`;
  return new Response(script, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  });
}
