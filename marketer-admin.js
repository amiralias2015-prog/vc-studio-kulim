/* Admin-only marketer profile and commission management. */
const marketerAdminEl=id=>document.getElementById(id);
const marketerAdminSafe=value=>String(value??'');
async function refreshMarketerAdmin(){
 if(!db)return;
 const {data:{user}}=await db.auth.getUser();
 if(!user)return;
 const adminCheck=await db.rpc('is_studio_admin');
 if(adminCheck.error||!adminCheck.data)return;
 const status=marketerAdminEl('marketerAdminMsg');
 status.textContent='Memuatkan marketer dan komisen…';
 const [m,c]=await Promise.all([
  db.from('marketers').select('id,code,display_name,email,commission_amount,active,created_at').order('created_at',{ascending:false}),
  db.from('marketer_commissions').select('id,marketer_id,booking_ref,booking_date,slot_time,concept,commission_amount,status,earned_at,paid_at').order('earned_at',{ascending:false}).limit(500)
 ]);
 if(m.error||c.error){status.textContent='Jalankan marketer_tracking_commission.sql di Supabase dahulu. '+(m.error||c.error).message;return;}
 const marketers=m.data||[],commissions=c.data||[],byMarketer=new Map(marketers.map(x=>[x.id,x]));
 const list=marketerAdminEl('marketerAdminList');list.replaceChildren();
 if(!marketers.length)list.append(document.createTextNode('Belum ada marketer.'));
 for(const x of marketers){
  const box=document.createElement('div');box.style.cssText='padding:12px 0;border-bottom:1px solid #e5e5df';
  const line=document.createElement('p');line.textContent=x.display_name+' · '+x.code+' · '+x.email+' · RM25/booking · '+(x.active?'Aktif':'Tidak aktif');box.append(line);
  const toggle=document.createElement('button');toggle.type='button';toggle.className='inlineAction';toggle.textContent=x.active?'Nyahaktifkan':'Aktifkan';
  toggle.onclick=async()=>{if(!confirm((x.active?'Nyahaktifkan ':'Aktifkan semula ')+x.code+'?'))return;const r=await db.from('marketers').update({active:!x.active}).eq('id',x.id);if(r.error)alert(r.error.message);else refreshMarketerAdmin();};
  box.append(toggle);list.append(box);
 }
 const wrap=marketerAdminEl('marketerCommissionAdminList');wrap.replaceChildren();
 if(!commissions.length){wrap.textContent='Belum ada komisen. Komisen muncul selepas deposit booking melalui link marketer disahkan Admin.';}
 else{
  const table=document.createElement('table');table.style.cssText='width:100%;border-collapse:collapse;min-width:720px;font-size:13px';
  const head=document.createElement('thead'),hr=document.createElement('tr');
  for(const v of ['Marketer','Rujukan','Tarikh','Masa','Konsep','Komisen','Status','Tindakan']){const th=document.createElement('th');th.textContent=v;th.style.cssText='text-align:left;padding:8px;border-bottom:1px solid #ddd';hr.append(th);}head.append(hr);table.append(head);
  const body=document.createElement('tbody');
  for(const x of commissions){
   const m=byMarketer.get(x.marketer_id),tr=document.createElement('tr');
   for(const v of [m?m.display_name+' ('+m.code+')':'Marketer tidak diketahui',x.booking_ref,x.booking_date,String(x.slot_time||'').slice(0,5),'Konsep '+x.concept,'RM'+Number(x.commission_amount).toFixed(2),x.status==='paid'?'Telah dibayar':'Belum dibayar']){
    const td=document.createElement('td');td.textContent=marketerAdminSafe(v);td.style.cssText='padding:8px;border-bottom:1px solid #eee';tr.append(td);
   }
   const action=document.createElement('td');action.style.cssText='padding:8px;border-bottom:1px solid #eee';
   if(x.status==='unpaid'){const btn=document.createElement('button');btn.type='button';btn.className='inlineAction';btn.textContent='Tandakan Dibayar';btn.onclick=async()=>{if(!confirm('Sahkan komisen RM25 untuk '+x.booking_ref+' telah dibayar kepada marketer?'))return;const r=await db.rpc('admin_marketer_commission_paid',{p_id:x.id});if(r.error)alert(r.error.message);else refreshMarketerAdmin();};action.append(btn);}else action.textContent=x.paid_at?'Dibayar '+new Date(x.paid_at).toLocaleDateString('ms-MY'):'Selesai';
   tr.append(action);body.append(tr);
  }
  table.append(body);const scroll=document.createElement('div');scroll.style.overflow='auto';scroll.append(table);wrap.append(scroll);
 }
 const unpaid=commissions.filter(x=>x.status==='unpaid').reduce((n,x)=>n+Number(x.commission_amount||0),0);
 status.textContent='Marketer: '+marketers.length+' · Komisen belum dibayar: RM'+unpaid.toFixed(2)+' · '+commissions.length+' rekod komisen dipaparkan.';
}
marketerAdminEl('marketerCreateForm').addEventListener('submit',async event=>{
 event.preventDefault();
 const code=marketerAdminEl('newMarketerCode').value.trim().toUpperCase();
 const name=marketerAdminEl('newMarketerName').value.trim();
 const email=marketerAdminEl('newMarketerEmail').value.trim();
 if(!/^[A-Z0-9_-]{4,32}$/.test(code)){marketerAdminEl('marketerAdminMsg').textContent='Kod perlu 4–32 aksara: huruf, nombor, _ atau -.';return;}
 const r=await db.from('marketers').insert({code,display_name:name,email,commission_amount:25,active:true});
 if(r.error){marketerAdminEl('marketerAdminMsg').textContent='Gagal cipta marketer: '+r.error.message;return;}
 marketerAdminEl('marketerCreateForm').reset();
 marketerAdminEl('marketerAdminMsg').textContent='Profil marketer berjaya dicipta. Cipta akaun Auth untuk e-mel ini, kemudian pautkan menggunakan kod.';
 await refreshMarketerAdmin();
});
marketerAdminEl('marketerLinkUserForm').addEventListener('submit',async event=>{
 event.preventDefault();
 const email=marketerAdminEl('linkMarketerEmail').value.trim(),code=marketerAdminEl('linkMarketerCode').value.trim().toUpperCase();
 const r=await db.rpc('admin_link_marketer_user',{p_email:email,p_code:code});
 marketerAdminEl('marketerAdminMsg').textContent=r.error?'Gagal paut akaun: '+r.error.message:'Akaun marketer berjaya dipautkan. Marketer boleh log masuk di marketer.html.';
 if(!r.error){marketerAdminEl('marketerLinkUserForm').reset();await refreshMarketerAdmin();}
});
marketerAdminEl('refreshMarketerAdmin').addEventListener('click',refreshMarketerAdmin);
window.vcLoadMarketerAdmin=refreshMarketerAdmin;
if(db){db.auth.getSession().then(()=>refreshMarketerAdmin());db.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_IN'&&session)window.setTimeout(refreshMarketerAdmin,0);});}
