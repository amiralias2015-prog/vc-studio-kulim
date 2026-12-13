const C=window.VC_CONFIG||{}, $=id=>document.getElementById(id);
const ready=!!(C.supabaseUrl&&C.supabaseAnonKey), db=ready?window.supabase.createClient(C.supabaseUrl,C.supabaseAnonKey):null;
function getMarketerReferralCode(){
 const params=new URLSearchParams(window.location.search);
 const incoming=params.get('ref');
 if(incoming&&/^[A-Z0-9_-]{4,32}$/i.test(incoming)){
  try{localStorage.setItem('vc_studio_marketer_ref',JSON.stringify({code:incoming.toUpperCase(),expires:Date.now()+30*24*60*60*1000}))}catch(e){}
 }
 try{
  const saved=JSON.parse(localStorage.getItem('vc_studio_marketer_ref')||'null');
  if(saved&&saved.expires>Date.now()&&/^[A-Z0-9_-]{4,32}$/.test(saved.code))return saved.code;
  localStorage.removeItem('vc_studio_marketer_ref');
 }catch(e){}
 return '';
}
const marketerReferralCode=getMarketerReferralCode();

let concept='A',selectedTime='',settings=null,booked=[],busy=false,slotRenderVersion=0;
const pad=n=>String(n).padStart(2,'0'), displayTime=t=>{const[h,m]=t.split(':').map(Number);return (h%12||12)+':'+pad(m)+(h>=12?' PM':' AM')},times=Array.from({length:30},(_,i)=>pad(9+Math.floor(i/2))+':'+(i%2?'30':'00')).filter(t=>t>='09:00'&&t<='23:30');
const money=()=>{const n=Number($('people').value),d=$('date').value,base=settings&&(d===settings.raya_first||d===settings.raya_second)?200:150,extra=Math.max(0,n-6)*10;return{base,extra,total:base+extra}};
function chooseConcept(x){concept=x;selectedTime='';$('conceptA').setAttribute('aria-pressed',String(x==='A'));$('conceptB').setAttribute('aria-pressed',String(x==='B'));renderSlots()}window.chooseConcept=chooseConcept;
function renderSummary(){const p=money();$('sumConcept').textContent=concept;$('sumDate').textContent=$('date').value||'Belum pilih';$('sumTime').textContent=selectedTime?displayTime(selectedTime):'Belum pilih';$('sumPeople').textContent=$('people').value+' orang';$('sumBase').textContent='RM'+p.base;$('sumExtra').textContent='RM'+p.extra;$('total').textContent='RM'+p.total;$('balance').textContent='RM'+(p.total-50)}window.renderSummary=renderSummary;
async function renderSlots(){const renderVersion=++slotRenderVersion;selectedTime='';const d=$('date').value,chosenConcept=concept,box=$('slots');box.replaceChildren();if(!d){box.textContent='Pilih tarikh dahulu.';renderSummary();return}if(d<$('date').min||d>$('date').max){$('date').value='';box.textContent='Tarikh di luar tempoh booking studio.';renderSummary();return}
if(ready&&settings?.booking_open){const r=await db.rpc('slot_availability',{p_day:d,p_concept:chosenConcept});if(renderVersion!==slotRenderVersion)return;if(r.error){$('bookingStatus').textContent='Tidak dapat semak slot.';return}booked=r.data||[]}else booked=[];
const fragment=document.createDocumentFragment();for(const time of times){const b=document.createElement('button');b.type='button';b.className='slot';b.textContent=displayTime(time);const rest=time>='19:00'&&time<'20:30',unavailable=rest||booked.some(x=>x.slot_time===time&&x.unavailable);b.disabled=unavailable;b.title=rest?'Rehat malam':unavailable?'Slot penuh':'Slot kosong';if(unavailable)b.textContent+=rest?' · Tutup':' · Penuh';b.onclick=()=>{selectedTime=time;box.querySelectorAll('.slot').forEach(x=>x.setAttribute('aria-pressed','false'));b.setAttribute('aria-pressed','true');renderSummary()};fragment.append(b)}if(renderVersion!==slotRenderVersion)return;box.replaceChildren(fragment);renderSummary()}window.renderSlots=renderSlots;
async function submitBooking(e){e.preventDefault();if(busy)return;const d=$('date').value,name=$('custName').value.trim(),phone=$('phone').value.trim();
if(!ready||!settings?.booking_open||!C.bankName||!C.bankAccount){$('bookingStatus').textContent='Booking belum dibuka.';return}
if(!selectedTime||!name||!/^\+?[0-9][0-9 -]{7,17}$/.test(phone)||!$('agree').checked){$('bookingStatus').textContent='Lengkapkan maklumat, slot dan polisi.';return}
busy=true;$('submitBooking').disabled=true;$('bookingStatus').textContent='Menyimpan slot…';
try{const r=await db.rpc('create_studio_booking',{p_concept:concept,p_date:d,p_time:selectedTime,p_name:name,p_phone:phone,p_guests:Number($('people').value),p_payment:$('payment').value,p_marketer_code:marketerReferralCode||null});if(r.error)throw r.error;
const b=r.data[0];$('bookingStatus').textContent='Slot dipegang sementara 30 minit. Rujukan: '+b.booking_ref;$('bookingRef').textContent=b.booking_ref;$('bookingDetails').textContent=concept+' · '+d+' · '+displayTime(selectedTime)+' · RM'+b.total_amount+' · Deposit RM50';
const msg='Assalamualaikum VC STUDIO KULIM, booking '+b.booking_ref+'. Konsep '+concept+', '+d+', '+displayTime(selectedTime)+'. Saya ingin hantar bukti deposit RM50 ('+$('payment').value+').';
$('receiptWhatsapp').href='https://wa.me/'+(C.studioWhatsapp||'60162475836')+'?text='+encodeURIComponent(msg);$('bookingSuccess').classList.remove('hidden');$('bookingSuccess').scrollIntoView({behavior:'smooth'});await renderSlots()
}catch(e){$('bookingStatus').textContent=e.message||'Gagal booking. Sila cuba lagi.';await renderSlots()}finally{busy=false;$('submitBooking').disabled=!settings?.booking_open}}
function updatePaymentDisplay(){
const qr=$('payment').value==='QR',hasQr=!!C.duitNowQrImage;
$('qrPaymentPanel').style.display=qr?'block':'none';
$('bankPaymentPanel').style.display=qr?'none':'block';
$('qrImage').style.display=qr&&hasQr?'block':'none';
const desc=$('qrPaymentPanel').querySelector('.fine');
if(desc)desc.textContent=hasQr?'Imbas kod QR untuk membuat deposit RM50.':'Kod QR belum tersedia. Pilih Bank Transfer atau hubungi studio.';
$('bankPaymentInfo').textContent=C.bankName&&C.bankAccount?'Bank: '+C.bankName+' | No. Akaun: '+C.bankAccount+' | Penerima: '+(C.bankHolder||''):'Maklumat akaun bank belum tersedia.';
$('copyBankAccount').disabled=!C.bankAccount;
}
window.vcShowPaymentMethod=updatePaymentDisplay;
async function copyBankAccount(){
const number=C.bankAccount||'';
if(!number)return;
try{
if(navigator.clipboard&&window.isSecureContext)await navigator.clipboard.writeText(number);
else{const field=document.createElement('textarea');field.value=number;field.style.position='fixed';field.style.opacity='0';document.body.appendChild(field);field.select();const copied=document.execCommand('copy');field.remove();if(!copied)throw Error('Copy unsupported');}
$('copyBankStatus').textContent='Nombor akaun berjaya disalin. Sila semak nama penerima sebelum membuat bayaran.';
}catch(e){$('copyBankStatus').textContent='Tidak dapat salin automatik. Tekan lama nombor akaun untuk salin.';}
}
function setupBookingDates(){
 const field=$('date');
 const settingsStart=settings?.booking_start||'2027-02-08';
 const settingsEnd=settings?.booking_end||'2027-04-09';
 const todayParts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const tp=Object.fromEntries(todayParts.map(x=>[x.type,x.value]));
 const today=tp.year+'-'+tp.month+'-'+tp.day;
 const min=settingsStart>today?settingsStart:today,max=settingsEnd;
 field.min=min;field.max=max;field.value='';
 const months=[];
 if(min<=max){
  let current=min.slice(0,7);
  while(current<=max.slice(0,7)&&months.length<12){
   months.push(current);
   const d=new Date(current+'-01T00:00:00Z');
   d.setUTCMonth(d.getUTCMonth()+1);
   current=d.toISOString().slice(0,7);
  }
 }
 const labelFmt=new Intl.DateTimeFormat('ms-MY',{month:'long',year:'numeric',timeZone:'UTC'});
 const chosenFmt=new Intl.DateTimeFormat('ms-MY',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
 let monthIndex=0;
 const prev=$('calendarPrev'),next=$('calendarNext'),days=$('calendarDays');
 function draw(){
  days.replaceChildren();
  if(!months.length){$('calendarTitle').textContent='Tiada tarikh tersedia';prev.disabled=true;next.disabled=true;return;}
  const ym=months[monthIndex],first=new Date(ym+'-01T00:00:00Z');
  $('calendarTitle').textContent=labelFmt.format(first);
  prev.disabled=monthIndex===0;next.disabled=monthIndex===months.length-1;
  for(const name of ['Isn','Sel','Rab','Kha','Jum','Sab','Aha']){
   const cell=document.createElement('span');cell.className='vc-weekday';cell.textContent=name;days.append(cell);
  }
  const offset=(first.getUTCDay()+6)%7;
  for(let n=0;n<offset;n++){const blank=document.createElement('span');blank.setAttribute('aria-hidden','true');days.append(blank);}
  const count=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  for(let day=1;day<=count;day++){
   const value=ym+'-'+pad(day),button=document.createElement('button');
   button.type='button';button.className='vc-day';button.textContent=day;
   button.disabled=value<min||value>max;
   button.setAttribute('aria-label',chosenFmt.format(new Date(value+'T00:00:00Z')));
   button.setAttribute('aria-pressed',String(field.value===value));
   button.onclick=()=>{
    field.value=value;
    $('calendarChosen').textContent='Dipilih: '+chosenFmt.format(new Date(value+'T00:00:00Z'));
    draw();renderSlots();
   };
   days.append(button);
  }
 }
 prev.onclick=()=>{if(monthIndex>0){monthIndex--;draw()}};
 next.onclick=()=>{if(monthIndex<months.length-1){monthIndex++;draw()}};
 $('calendarChosen').textContent=months.length?'Sila pilih tarikh':'Tiada tarikh dalam tempoh booking';
 draw();
}
async function init(){for(let i=1;i<=15;i++){const o=document.createElement('option');o.value=i;o.textContent=i+' orang';o.selected=i===6;$('people').append(o)}
for(const [id,img] of [['conceptA',C.conceptAImage],['conceptB',C.conceptBImage]])if(img){const p=$(id).querySelector('.placeholder');p.style.background="center/cover url('"+encodeURI(img)+"')";p.textContent=''}
if(ready){const r=await db.rpc('public_studio_settings');if(!r.error&&r.data?.length)settings=r.data[0]}
settings=settings||{booking_start:C.bookingStart,booking_end:C.bookingEnd,ramadan_start:C.ramadanStart,ramadan_end:C.ramadanEnd,raya_first:C.rayaFirst,raya_second:C.rayaSecond,booking_open:false};
setupBookingDates();
if(marketerReferralCode&&$('marketerReferralNote'))$('marketerReferralNote').textContent='Pautan rujukan marketer telah direkodkan untuk tempahan ini.';
const enabled=!!(settings.booking_open&&ready&&C.bankName&&C.bankAccount);
if(enabled)$('launchNotice').classList.add('hidden');else $('launchNotice').textContent='TEMPAHAN BELUM DIBUKA — Paparan ujian sahaja. Jangan bayar deposit dahulu.';
$('submitBooking').disabled=!enabled;
if(C.duitNowQrImage)$('qrImage').src=C.duitNowQrImage;
$('payment').addEventListener('change',updatePaymentDisplay);$('copyBankAccount').addEventListener('click',copyBankAccount);updatePaymentDisplay();
$('bookingForm').addEventListener('submit',submitBooking);$('date').addEventListener('change',renderSlots);$('people').addEventListener('change',renderSummary);renderSlots()}init();