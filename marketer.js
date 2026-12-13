const MC=window.VC_CONFIG||{};
const mdb=MC.supabaseUrl&&MC.supabaseAnonKey?window.supabase.createClient(MC.supabaseUrl,MC.supabaseAnonKey):null;
const byId=id=>document.getElementById(id);
const moneyRM=n=>'RM'+Number(n||0).toFixed(2);
function textNode(tag,value){const e=document.createElement(tag);e.textContent=String(value??'');return e;}
function marketerMessage(msg){byId('marketerMsg').textContent=msg;}
async function loadMarketerDashboard(){
 if(!mdb){marketerMessage('Sambungan Supabase belum tersedia.');return;}
 const {data:{user}}=await mdb.auth.getUser();
 if(!user){byId('marketerLogin').classList.remove('hidden');byId('marketerDash').classList.add('hidden');return;}
 marketerMessage('Memeriksa akaun marketer…');
 const profile=await mdb.from('marketer_users').select('marketer_id, marketers(id,code,display_name,email,active)').eq('user_id',user.id).maybeSingle();
 if(profile.error){marketerMessage('Tidak dapat membaca profil: '+profile.error.message);return;}
 const marketer=profile.data?.marketers;
 if(!profile.data||!marketer||!marketer.active){
  byId('marketerLogin').classList.remove('hidden');byId('marketerDash').classList.add('hidden');
  marketerMessage('Akaun ini belum dipautkan kepada profil marketer aktif. Hubungi Admin VC STUDIO KULIM.');
  return;
 }
 const result=await mdb.from('marketer_commissions').select('id,booking_ref,booking_date,slot_time,concept,commission_amount,status,earned_at,paid_at').eq('marketer_id',profile.data.marketer_id).order('earned_at',{ascending:false}).limit(500);
 if(result.error){marketerMessage('Gagal memuatkan komisen: '+result.error.message);return;}
 const rows=result.data||[],unpaid=rows.filter(x=>x.status==='unpaid'),paid=rows.filter(x=>x.status==='paid');
 byId('marketerName').textContent=marketer.display_name;
 byId('marketerCode').textContent=marketer.code;
 byId('marketerLink').value=window.location.origin+window.location.pathname.replace(/marketer\.html$/,'')+'?ref='+encodeURIComponent(marketer.code);
 byId('marketerTotalBookings').textContent=String(rows.length);
 byId('marketerUnpaid').textContent=moneyRM(unpaid.reduce((a,x)=>a+Number(x.commission_amount||0),0));
 byId('marketerPaid').textContent=moneyRM(paid.reduce((a,x)=>a+Number(x.commission_amount||0),0));
 byId('marketerLogin').classList.add('hidden');byId('marketerDash').classList.remove('hidden');
 const body=byId('commissionRows');body.replaceChildren();
 for(const row of rows){
  const tr=document.createElement('tr');
  for(const v of [row.booking_ref,row.booking_date,String(row.slot_time||'').slice(0,5),'Konsep '+row.concept,moneyRM(row.commission_amount),row.status==='paid'?'Telah dibayar':'Belum dibayar']){
   const td=document.createElement('td');td.textContent=v;tr.append(td);
  }
  body.append(tr);
 }
 if(!rows.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=6;td.textContent='Belum ada komisen. Komisen RM25 direkod selepas Admin mengesahkan deposit pelanggan.';tr.append(td);body.append(tr);}
 marketerMessage('Data dikemas kini. Komisen hanya direkod selepas deposit RM50 disahkan oleh Admin.');
}
byId('marketerSignIn').addEventListener('click',async()=>{
 if(!mdb){marketerMessage('Sambungan Supabase belum tersedia.');return;}
 byId('marketerSignIn').disabled=true;marketerMessage('Sedang log masuk…');
 const r=await mdb.auth.signInWithPassword({email:byId('marketerEmail').value.trim(),password:byId('marketerPassword').value});
 byId('marketerSignIn').disabled=false;
 if(r.error){marketerMessage('Log masuk gagal: '+r.error.message);return;}
 await loadMarketerDashboard();
});
byId('marketerSignOut').addEventListener('click',async()=>{if(mdb)await mdb.auth.signOut();byId('marketerLogin').classList.remove('hidden');byId('marketerDash').classList.add('hidden');marketerMessage('Anda telah log keluar.');});
byId('copyMarketerLink').addEventListener('click',async()=>{
 const field=byId('marketerLink');field.select();
 try{await navigator.clipboard.writeText(field.value);marketerMessage('Link marketer berjaya disalin.')}catch(e){marketerMessage('Link dipilih. Tekan Copy pada peranti anda.');}
});
byId('refreshMarketer').addEventListener('click',loadMarketerDashboard);
if(mdb){mdb.auth.getSession().then(()=>loadMarketerDashboard());mdb.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_IN'&&session)window.setTimeout(loadMarketerDashboard,0);});}
