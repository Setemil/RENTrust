// End-to-end check of every API feature: sign-up, checks, properties, moderation, marketplace,
// interests, notifications and admin. Run it with `npm run smoke` (see smoke.sh), which gives it
// a fresh throwaway database. When you add a feature, add its checks at the bottom.
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
// A fake Termii (smoke.sh points TERMII_BASE_URL here). It keeps every message it is asked to send;
// set termiiFails to make it refuse the next one the way Termii does.
const termii=[]; let termiiFails=false;
const fakeTermii=createServer((req,res)=>{let s='';req.on('data',d=>s+=d).on('end',()=>{const body=JSON.parse(s||'{}');termii.push({path:req.url,body});res.setHeader('content-type','application/json');if(termiiFails){termiiFails=false;res.statusCode=400;return res.end(JSON.stringify({message:'Insufficient balance'}));}res.end(JSON.stringify({code:'ok',message_id_str:'smoke-'+termii.length,balance:100}));});}).listen(5098);
// A fake Dojah (smoke.sh points DOJAH_BASE_URL here). NIN 70123456789 is Sam Smoke, born
// 1 May 1990; 70000000000 belongs to someone else's name; any other NIN has no record. A selfie
// whose base64 is "b3RoZXI=" ("other") doesn't match. RC 1261103 is Smoke Holdings Limited.
const dojah=[];
const NIN={'70123456789':{firstname:'SAM',surname:'SMOKE',birthdate:'01-05-1990'},'70000000000':{firstname:'SAMANTHA',surname:'OTHER',birthdate:'01-05-1990'}};
const fakeDojah=createServer((req,res)=>{let s='';req.on('data',d=>s+=d).on('end',()=>{const url=new URL(req.url,'http://x');const body=JSON.parse(s||'{}');dojah.push({path:url.pathname,query:Object.fromEntries(url.searchParams),body,headers:req.headers});res.setHeader('content-type','application/json');
  const send=(status,json)=>{res.statusCode=status;res.end(JSON.stringify(json));};
  if(url.pathname==='/api/v1/kyc/nin/verify'){const p=NIN[body.nin];if(!p)return send(404,{error:'NIN not found'});return send(200,{entity:{nin:'7*****',...p,selfie_verification:{match:body.selfie_image!=='b3RoZXI=',confidence_value:body.selfie_image==='b3RoZXI='?12.5:99.8}}});}
  if(url.pathname==='/api/v1/kyc/cac/basic'){if(url.searchParams.get('rc_number')!=='1261103')return send(404,{error:'Not found'});return send(200,{entity:{company_name:'SMOKE HOLDINGS LIMITED',status:'ACTIVE',rc_number:'1261103'}});}
  send(404,{error:'no route'});});}).listen(5099);
const SELFIE='data:image/jpeg;base64,c2VsZmll', OTHER_FACE='data:image/jpeg;base64,b3RoZXI=';
const termiiCode=()=>{const m=termii.at(-1)?.body;return m?.data?.otp??m?.sms?.match(/\d{6}/)?.[0];};
const B = process.env.SMOKE_URL ?? 'http://localhost:5097/api/v1';
let fails=0;
async function call(path,{method='GET',body,token}={},base=B){const r=await fetch(base+path,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body&&JSON.stringify(body)});return {status:r.status,data:await r.json().catch(()=>null)};}
function ok(name,cond,extra=''){ if(!cond) fails++; console.log((cond?'PASS ':'FAIL ')+name+(cond?'':' '+JSON.stringify(extra))); }
const login=async e=>(await call('/auth/login',{method:'POST',body:{email:e,password:'rentrust-test'}})).data.token;
const admin=await login('admin@rentrust.test'), landlord=await login('landlord@rentrust.test'), renter=await login('renter@rentrust.test');
ok('logins', admin&&landlord&&renter);
let r=await call('/health'); ok('health',r.status===200);
r=await call('/listings'); ok('marketplace needs auth',r.status===401&&r.data.error.code==='UNAUTHENTICATED',r);
r=await call('/admin/overview',{token:renter}); ok('admin forbidden to renter',r.status===403,r);
r=await call('/properties',{token:renter}); ok('properties forbidden to renter',r.status===403,r);
// sign-up journey
const email=`smoke${Date.now()}@example.test`;
r=await call('/auth/register',{method:'POST',body:{email,phone:'0809'+String(Date.now()).slice(-7),password:'password123',role:'SEEKER',profile:{firstName:'Sam',lastName:'Smoke',junk:'x'}}}); ok('register',r.status===201&&!('junk' in r.data.user.profile),r);
const nu=r.data.token; const nuPhone=r.data.user.phone;
ok('phone stored as +234',/^\+234809\d{7}$/.test(nuPhone),nuPhone);
r=await call('/auth/register',{method:'POST',body:{email:'other'+email,phone:'+234 '+nuPhone.slice(4,7)+' '+nuPhone.slice(7),password:'password123',role:'SEEKER',profile:{firstName:'Dup'}}}); ok('same number typed differently is a duplicate',r.status===409,r);
r=await call('/auth/register',{method:'POST',body:{email:'bad'+email,phone:'12345',password:'password123',role:'SEEKER',profile:{firstName:'Bad'}}}); ok('nonsense phone 400',r.status===400,r);
r=await call('/auth/register',{method:'POST',body:{email,phone:'08011111111',password:'password123'}}); ok('duplicate register 409',r.status===409,r);
r=await call('/auth/register',{method:'POST',body:{email:'a@b.co',phone:'08022222222',password:'short'}}); ok('short password 400',r.status===400,r);
r=await call('/auth/me',{token:nu}); ok('me',r.status===200&&r.data.user.roles[0]==='SEEKER'&&!r.data.user.passwordHash,r);
for(const channel of ['EMAIL','PHONE']){ r=await call('/account/otp/send',{method:'POST',token:nu,body:{channel}}); const code=channel==='PHONE'?termiiCode():r.data.testCode; let w=await call('/account/otp/verify',{method:'POST',token:nu,body:{channel,code:'000000'===code?'111111':'000000'}}); ok('wrong otp '+channel,w.status===400,w); r=await call('/account/otp/verify',{method:'POST',token:nu,body:{channel,code}}); ok('otp '+channel,r.status===200,r); }
const ID={nin:'70123456789',dateOfBirth:'1990-05-01',selfie:SELFIE};
r=await call('/account/verification',{method:'POST',token:nu,body:ID}); ok('verification before consents 400',r.status===400,r);
r=await call('/account/consents',{method:'POST',token:nu,body:{kinds:['TERMS_OF_SERVICE','PRIVACY_POLICY']}}); ok('consents',r.status===201,r);
r=await call('/account/status',{token:nu}); ok('terms accepted at version 2.1',r.data.termsAccepted&&r.data.consentVersion==='2.1'&&r.data.termsAcceptedVersion==='2.1',r.data);
ok('status: phone codes on, Dojah checks',r.data.phoneCodes==='on'&&r.data.identityChecks==='dojah',r.data);
r=await call('/admin/audit?entityType=User',{token:admin}); ok('accepting terms is audited',r.data.entries.some(e=>e.action==='user.consents_accepted'&&e.after?.docVersion==='2.1'),r.data.entries?.slice(0,3));
r=await call('/account/status',{token:renter}); ok('seeded accounts accepted the current version',r.data.termsAccepted===true,r.data);
r=await call('/account/verification',{method:'POST',token:nu,body:{...ID,dateOfBirth:'2015-05-01'}}); ok('under 18 rejected',r.status===400,r);
r=await call('/account/verification',{method:'POST',token:nu,body:{...ID,nin:'1234'}}); ok('NIN must be 11 digits',r.status===400,r);
r=await call('/account/verification',{method:'POST',token:nu,body:{...ID,selfie:undefined}}); ok('selfie required',r.status===400,r);
let dojahCalls=dojah.length;
r=await call('/account/verification',{method:'POST',token:nu,body:{...ID,nin:'71111111111'}}); ok('unknown NIN: no record',r.status===400&&r.data.error.code==='NO_RECORD',r);
ok('form errors never reach Dojah',dojah.length===dojahCalls+1,dojah.length-dojahCalls);
r=await call('/account/verification',{method:'POST',token:nu,body:{...ID,selfie:OTHER_FACE}}); ok('selfie mismatch: rejected at once',r.status===201&&r.data.status==='REJECTED',r);
r=await call('/account/status',{token:nu}); ok('rejected with a note to try again',r.data.kycStatus==='REJECTED'&&/selfie/.test(r.data.verification.reviewNote),r.data);
r=await call('/account/verification',{method:'POST',token:nu,body:ID}); ok('NIN + matching selfie: verified at once',r.status===201&&r.data.status==='APPROVED'&&r.data.toast?.kind==='success',r);
const dj=dojah.at(-1); ok('Dojah request: raw keys, NIN, selfie without data: prefix',dj.path==='/api/v1/kyc/nin/verify'&&dj.headers.appid==='smoke-app'&&dj.headers.authorization==='smoke-dojah'&&dj.body.nin==='70123456789'&&dj.body.selfie_image==='c2VsZmll',dj);
r=await call('/account/status',{token:nu}); ok('status verified + masked NIN + checks kept',r.data.kycStatus==='VERIFIED'&&r.data.verification.data.idNumber==='•••••••6789'&&r.data.verification.data.checks?.selfieMatch===true&&!JSON.stringify(r.data.verification).includes('70123456789'),r.data);
r=await call('/admin/verifications?subject=USER&status=APPROVED',{token:admin}); const v=r.data.verifications.find(x=>x.submittedBy.email===email); ok('admin sees the automatic pass',v?.provider==='Dojah',r);
r=await call('/auth/me',{token:nu}); ok('now verified',r.data.user.kycStatus==='VERIFIED',r);
// a name that doesn't match the NIN record goes to a person, and admins hear about it
const confirmAll=async(t)=>{let x=await call('/account/otp/send',{method:'POST',token:t,body:{channel:'EMAIL'}});await call('/account/otp/verify',{method:'POST',token:t,body:{channel:'EMAIL',code:x.data.testCode}});await call('/account/otp/send',{method:'POST',token:t,body:{channel:'PHONE'}});await call('/account/otp/verify',{method:'POST',token:t,body:{channel:'PHONE',code:termiiCode()}});await call('/account/consents',{method:'POST',token:t,body:{kinds:['TERMS_OF_SERVICE','PRIVACY_POLICY']}});};
const mm=(await call('/auth/register',{method:'POST',body:{email:'mismatch'+Date.now()+'@example.test',phone:'0806'+String(Date.now()).slice(-7),password:'password123',role:'SEEKER',profile:{firstName:'Sam',lastName:'Smoke'}}})).data.token;
await confirmAll(mm);
r=await call('/account/verification',{method:'POST',token:mm,body:{...ID,nin:'70000000000'}}); ok('name mismatch: sent for review',r.status===201&&r.data.status==='PENDING',r);
r=await call('/admin/verifications?subject=USER',{token:admin}); const mv=r.data.verifications.find(x=>x.data?.nameOnRecord==='SAMANTHA OTHER'); ok('reviewer sees the name on record',mv&&mv.data.checks.nameMatches===false&&mv.data.checks.selfieMatch===true,r.data.verifications?.at(-1));
r=await call('/notifications',{token:admin}); ok('admins told a check needs review',r.data.notifications.some(n=>n.event==='verification.needs_review'&&n.link==='http://localhost:5174/checks'),r.data.notifications?.slice(0,2));
r=await call('/admin/verifications/'+mv.id,{method:'PATCH',token:admin,body:{decision:'APPROVE'}}); ok('admin approves the reviewed check',r.status===200,r);
// organisations: CAC number checked against the register
const org=(await call('/auth/register',{method:'POST',body:{email:'org'+Date.now()+'@example.test',phone:'0805'+String(Date.now()).slice(-7),password:'password123',userType:'ORG',role:'LANDLORD',profile:{orgName:'Smoke Holdings'}}})).data.token;
await confirmAll(org);
const KYB={rcNumber:'RC 1261103',registeredName:'Smoke Holdings Ltd.',representativeName:'Ada Rep',representativeRole:'Director'};
r=await call('/account/verification',{method:'POST',token:org,body:{...KYB,rcNumber:'RC 999999'}}); ok('unknown CAC number: no record',r.status===400&&r.data.error.code==='NO_RECORD',r);
r=await call('/account/verification',{method:'POST',token:org,body:KYB}); ok('CAC name matches: verified at once',r.status===201&&r.data.status==='APPROVED',r);
ok('CAC lookup request',dojah.at(-1).path==='/api/v1/kyc/cac/basic'&&dojah.at(-1).query.rc_number==='1261103'&&dojah.at(-1).query.company_type==='COMPANY',dojah.at(-1));
// landlord property journey
const prop={property:{type:'RESIDENTIAL',title:'Smoke flat',state:'Lagos',lga:'Ikeja',area:'GRA',address:'1 Smoke St',bedrooms:2,maxOccupants:3,bathrooms:1,furnishing:'UNFURNISHED',amenities:['Water']},listing:{rentAmount:1500000,rentPeriod:'YEAR',otherCharges:[{label:'Legal',amount:1000}]},terms:{permittedUse:'Residential',pets:'ASK',smoking:'NOT_ALLOWED',paymentFrequency:'YEARLY',additional:['Be nice']}};
r=await call('/properties',{method:'POST',token:landlord,body:prop}); ok('create property',r.status===201&&r.data.property.listing.status==='DRAFT'&&r.data.property.listing.ref.startsWith('RT-'),r);
const pid=r.data.property.id, lid=r.data.property.listing.id;
r=await call('/properties/'+pid,{method:'PATCH',token:landlord,body:{...prop,property:{...prop.property,title:'Smoke flat 2'}}}); ok('update property',r.status===200&&r.data.property.title==='Smoke flat 2',r);
r=await call('/properties/'+pid+'/terms',{method:'PUT',token:landlord,body:{...prop.terms,pets:'ALLOWED'}}); ok('terms v2',r.status===200&&r.data.property.listing.terms[0].version===2,r);
r=await call('/properties/'+pid,{token:nu}); ok('property hidden from renter',r.status===403,r);
r=await call('/properties/'+pid+'/submit',{method:'POST',token:landlord,body:{}}); ok('submit needs a GPS pin',r.status===400&&r.data.error.code==='PIN_REQUIRED',r);
ok('new property has an RT-XXXX-XXXX code',/^RT-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/.test(r.data?.property?.code ?? (await call('/properties/'+pid,{token:landlord})).data.property.code));
r=await call('/properties/'+pid+'/location',{method:'PUT',token:landlord,body:{lat:51.5,lng:-0.12,accuracy:10}}); ok('pin outside Nigeria refused',r.status===400,r);
r=await call('/properties/'+pid+'/location',{method:'PUT',token:landlord,body:{lat:6.5786,lng:3.3519,accuracy:450}}); ok('inaccurate pin refused',r.status===400&&r.data.error.code==='PIN_INACCURATE',r);
r=await call('/properties/'+pid+'/location',{method:'PUT',token:landlord,body:{lat:6.5786,lng:3.3519,accuracy:14.6}}); ok('pin saved',r.status===200&&r.data.property.lat===6.5786&&r.data.property.pinAccuracyM===15,r);
r=await call('/properties/'+pid+'/qr',{token:landlord}); ok('no QR code before the listing is live',r.status===409,r);
r=await call('/properties/'+pid+'/submit',{method:'POST',token:landlord,body:{}}); ok('submit needs evidence',r.status===400,r);
r=await call('/properties/'+pid+'/submit',{method:'POST',token:landlord,body:{documentType:'CERTIFICATE_OF_OCCUPANCY',reference:'C of O 1'}}); ok('submit needs an uploaded document',r.status===400&&/Upload/.test(r.data.error.message),r);
const docSign=(publicId,version)=>createHash('sha1').update(`public_id=${publicId}&version=${version}smoke-secret`).digest('hex');
r=await call('/properties/'+pid+'/documents/upload',{method:'POST',token:landlord}); ok('private upload signature',r.status===200&&r.data.fields.type==='authenticated'&&r.data.fields.folder===`rentrust/private/properties/${pid}`&&r.data.fields.allowed_formats.includes('pdf'),r);
const docId=`rentrust/private/properties/${pid}/coo`;
r=await call('/properties/'+pid+'/documents',{method:'POST',token:landlord,body:{publicId:docId,version:1700000000,signature:'0'.repeat(40),format:'pdf'}}); ok('forged document refused',r.status===400,r);
r=await call('/properties/'+pid+'/documents',{method:'POST',token:landlord,body:{publicId:docId,version:1700000000,signature:docSign(docId,1700000000),format:'pdf',name:'C of O.pdf'}});
ok('document added with an expiring link',r.status===200&&r.data.property.documents.length===1&&/api\.cloudinary\.com\/v1_1\/smoke\/image\/download\?.*expires_at=/.test(r.data.property.documents[0].url)&&r.data.property.documents[0].url.includes('type=authenticated'),r.data.property?.documents);
r=await call('/properties/'+pid+'/submit',{method:'POST',token:landlord,body:{documentType:'CERTIFICATE_OF_OCCUPANCY',reference:'C of O 1'}}); ok('submit',r.status===200&&r.data.property.listing.status==='PENDING_REVIEW'&&r.data.property.verification.status==='PENDING',r);
r=await call('/admin/listings/'+lid,{method:'PATCH',token:admin,body:{action:'APPROVE'}}); ok('approve blocked until docs verified',r.status===409,r);
r=await call('/properties/'+pid+'/documents/upload',{method:'POST',token:landlord}); ok('documents locked while being checked',r.status===409,r);
r=await call('/admin/verifications?subject=PROPERTY',{token:admin}); const pv=r.data.verifications.find(x=>x.property?.id===pid);
ok('reviewer gets the document',pv?.documents.length===1&&pv.documents[0].name==='C of O.pdf'&&pv.documents[0].url.includes('expires_at='),pv);
r=await call('/admin/verifications/'+pv.id,{method:'PATCH',token:admin,body:{decision:'APPROVE'}}); ok('approve property docs',r.status===200,r);
r=await call('/admin/listings/'+lid,{method:'PATCH',token:admin,body:{action:'REJECT'}}); ok('reject needs note',r.status===400,r);
r=await call('/admin/listings/'+lid,{method:'PATCH',token:admin,body:{action:'APPROVE'}}); ok('approve listing',r.status===200,r);
r=await call('/properties/'+pid+'/location',{method:'PUT',token:landlord,body:{lat:6.5,lng:3.3,accuracy:10}}); ok('pin locked once live',r.status===409,r);
r=await call('/properties/'+pid+'/qr',{token:landlord}); const pcode=r.data?.code;
ok('QR code for a live listing',r.status===200&&r.data.url===`http://localhost:5173/p/${pcode}`&&r.data.svg.startsWith('<svg')&&r.data.png.startsWith('data:image/png;base64,'),r.data&&{...r.data,svg:r.data.svg?.slice(0,40),png:r.data.png?.slice(0,40)});
r=await call('/properties/'+pid+'/qr',{token:renter}); ok('QR code is the lister\'s',r.status===403,r);
r=await call('/listings/by-code/'+pcode,{token:renter}); ok('code opens the listing',r.status===200&&r.data.listingId===lid,r);
r=await call('/listings/by-code/'+pcode.toLowerCase().replace(/-/g,' '),{token:renter}); ok('code typed loosely still works',r.status===200&&r.data.listingId===lid,r);
r=await call('/listings/by-code/RT-0000-0000',{token:renter}); ok('unknown code 404',r.status===404,r);
r=await call('/listings/by-code/'+pcode); ok('code lookup needs sign-in',r.status===401,r);
r=await call('/listings/'+lid,{token:renter}); ok('listing shows code and pin',r.data.listing.property.code===pcode&&r.data.listing.property.location.pinned===true&&r.data.listing.property.location.confirmedAt===null,r.data.listing?.property);
r=await call('/properties/'+pid,{token:landlord}); ok('listing live + published',r.data.property.listing.status==='LIVE'&&r.data.property.listing.publishedAt&&r.data.property.listing.reviewNote===null,r);
r=await call('/properties/'+pid+'/availability',{method:'POST',token:landlord,body:{action:'RESUME'}}); ok('resume when live 409',r.status===409,r);
r=await call('/properties/'+pid+'/availability',{method:'POST',token:landlord,body:{action:'PAUSE'}}); ok('pause',r.data.property?.listing.status==='PAUSED',r);
r=await call('/listings/'+lid,{token:nu}); ok('paused hidden from renters',r.status===404,r);
r=await call('/properties/'+pid+'/availability',{method:'POST',token:landlord,body:{action:'RESUME'}}); ok('resume',r.data.property?.listing.status==='LIVE',r);
r=await call('/admin/listings/'+lid,{method:'PATCH',token:admin,body:{action:'SUSPEND',note:'checking'}}); ok('suspend',r.status===200,r);
r=await call('/admin/listings/'+lid,{method:'PATCH',token:admin,body:{action:'REINSTATE'}}); ok('reinstate',r.status===200,r);
// marketplace + interest with the new renter
r=await call('/listings?q=smoke&sort=rent_asc',{token:nu}); ok('search',r.status===200&&r.data.listings.length===1&&r.data.listings[0].property.address==='1 Smoke St',r);
r=await call('/listings/'+lid+'/save',{method:'POST',token:nu}); ok('save',r.data.saved===true,r);
r=await call('/listings?saved=1',{token:nu}); ok('saved filter',r.data.listings.length===1,r);
r=await call('/listings/'+lid+'/save',{method:'DELETE',token:nu}); ok('unsave',r.data.saved===false,r);
r=await call('/interests',{method:'POST',token:nu,body:{listingId:lid,consentCharacterReport:true}}); ok('interest needs terms',r.status===403,r);
r=await call('/listings/'+lid,{token:nu}); const tid=r.data.listing.terms.id;
r=await call('/listings/'+lid+'/terms/accept',{method:'POST',token:nu,body:{termsId:tid}}); ok('accept terms',r.status===200&&r.data.version===2,r);
r=await call('/interests',{method:'POST',token:landlord,body:{listingId:lid,consentCharacterReport:true}}); ok('landlord cannot show interest',r.status===403,r);
r=await call('/interests',{method:'POST',token:nu,body:{listingId:lid,consentCharacterReport:true}}); ok('interest needs work details',r.status===403&&r.data.error.code==='WORK_DETAILS_REQUIRED'&&/gender/.test(r.data.error.message),r);
const ME={firstName:'Sam',lastName:'Smoke',gender:'MALE',maritalStatus:'MARRIED',householdSize:2};
r=await call('/account/work',{method:'PUT',token:nu,body:{status:'EMPLOYED',branch:'Ikeja',...ME}}); ok('branch needs an employer',r.status===400,r);
r=await call('/account/work',{method:'PUT',token:nu,body:{status:'EMPLOYED',occupation:'accountant',employer:'Smoke Holdings',branch:'Ikeja',address:'5 Allen Ave, Ikeja',email:'sam@gmail.com',...ME,householdSize:undefined}}); ok('work needs the household size',r.status===400,r);
r=await call('/account/work',{method:'PUT',token:nu,body:{status:'EMPLOYED',occupation:'accountant',employer:'Smoke Holdings',branch:'Ikeja',address:'5 Allen Ave, Ikeja',email:'not-an-email',...ME}}); ok('work email must be an email',r.status===400,r);
r=await call('/account/work',{method:'PUT',token:nu,body:{status:'EMPLOYED',occupation:'accountant',employer:'Smoke Holdings',branch:'Ikeja',address:'5 Allen Ave, Ikeja',email:'Sam@Gmail.com',...ME}}); ok('save work details, free-provider email accepted with a flag',r.status===200&&r.data.work.employer==='Smoke Holdings'&&r.data.work.email==='sam@gmail.com'&&r.data.work.emailFree===true&&r.data.work.emailVerified===false,r);
r=await call('/interests',{method:'POST',token:nu,body:{listingId:lid,consentCharacterReport:true}}); ok('interest needs a confirmed work email',r.status===403&&/confirmed work email/.test(r.data.error.message),r);
r=await call('/account/work/email/verify',{method:'POST',token:nu,body:{code:'000000'}}); ok('work email code needed first',r.status===400,r);
r=await call('/account/work/email/send',{method:'POST',token:nu}); const wcode=r.data.testCode; ok('work email code sent',r.status===200&&r.data.sentTo==='sam@gmail.com'&&/^\d{6}$/.test(wcode),r);
r=await call('/account/work/email/verify',{method:'POST',token:nu,body:{code:wcode==='111111'?'222222':'111111'}}); ok('wrong work email code 400',r.status===400,r);
r=await call('/account/work/email/verify',{method:'POST',token:nu,body:{code:wcode}}); ok('work email confirmed',r.status===200&&r.data.emailVerified===true,r);
r=await call('/account/work',{token:nu}); ok('work view: complete',r.data.work.emailVerified===true&&r.data.missing.length===0,r);
r=await call('/admin/users?q='+encodeURIComponent(email),{token:admin}); ok('staff see the work email flag',r.data.users[0]?.work?.emailFree===true&&r.data.users[0].work.emailVerified===true,r.data.users?.[0]?.work);
r=await call('/account/work/documents/certificate/upload',{method:'POST',token:nu}); ok('business document signature goes to the renter folder',r.status===200&&r.data.fields.folder.startsWith('rentrust/private/work-certificates/'),r);
r=await call('/account/work/documents/passport',{method:'POST',token:nu,body:{}}); ok('unknown document kind 400',r.status===400,r);
r=await call('/listings/'+lid,{token:nu}); ok('listing shows the maximum number of people',r.data.listing.property.maxOccupants===3,r.data.listing?.property);
r=await call('/account/work',{method:'PUT',token:nu,body:{status:'EMPLOYED',occupation:'accountant',employer:'Smoke Holdings',branch:'Ikeja',address:'5 Allen Ave, Ikeja',email:'sam@gmail.com',...ME,householdSize:4}});
r=await call('/interests',{method:'POST',token:nu,body:{listingId:lid,consentCharacterReport:true}}); ok('household over the maximum is refused',r.status===403&&r.data.error.code==='TOO_MANY_OCCUPANTS',r);
r=await call('/account/work',{method:'PUT',token:nu,body:{status:'EMPLOYED',occupation:'accountant',employer:'Smoke Holdings',branch:'Ikeja',address:'5 Allen Ave, Ikeja',email:'sam@gmail.com',...ME}}); ok('same email keeps its confirmation',r.data.work.emailVerified===true,r);
r=await call('/interests',{method:'POST',token:nu,body:{listingId:lid,consentCharacterReport:true,message:'Hi'}}); ok('show interest: introduction sent at once',r.status===201&&r.data.interest.status==='REPORT_READY',r);
const iid=r.data.interest.id;
r=await call('/interests',{method:'POST',token:nu,body:{listingId:lid,consentCharacterReport:true}}); ok('duplicate interest 409',r.status===409,r);
r=await call('/interests/'+iid+'/decision',{method:'PATCH',token:landlord,body:{decision:'APPROVE'}}); ok('decide before report 409',r.status===409,r);
r=await call('/interests/'+iid+'/report',{token:renter}); ok('report hidden from other renter',r.status===403,r);
r=await call('/interests/'+iid+'/report',{token:nu}); ok('report hidden from the renter themself',r.status===403,r);
r=await call('/interests/'+iid,{token:renter}); ok('interest hidden from other renter',r.status===403,r);
r=await call('/interests/'+iid+'/report',{token:landlord}); ok('landlord opens report',r.status===200&&r.data.report.payload.name==='Sam Smoke'&&r.data.accessLog.length===1,r);
const intro=r.data.report?.payload.introduction??'';
ok('introduction names the renter, their details, work and the home',intro.startsWith('Sam Smoke (identity verified), a married man, who works as an accountant at the Ikeja branch of Smoke Holdings, has shown interest in your 2-bedroom home in GRA for a household of 2.')&&r.data.report.payload.householdSize===2&&r.data.report.payload.maritalStatus==='MARRIED'&&r.data.report.payload.workEmailConfirmed===false,intro);
r=await call('/interests/received',{token:landlord}); ok('received list',r.data.interests.some(x=>x.id===iid&&x.status==='AWAITING_DECISION'),r);
const [a,w]=await Promise.all([call('/interests/'+iid+'/decision',{method:'PATCH',token:landlord,body:{decision:'REJECT',reason:'internal reason'}}),call('/interests/'+iid+'/withdraw',{method:'POST',token:nu})]);
ok('race: exactly one wins',[a.status,w.status].sort().join()==='200,409',[a,w]);
r=await call('/interests/'+iid,{token:nu}); ok('renter view hides reason, has timeline',r.data.view==='seeker'&&!('decisionReason' in r.data.interest)&&r.data.interest.history.length===7&&r.data.interest.history[0].status==='INITIATED',r);
ok('renter sees their own introduction',r.data.interest.introduction===intro,r.data.interest);
r=await call('/interests/mine',{token:nu}); ok('my interests',r.data.interests.length===1,r);
// self-employed renter: business certificate and status report instead of a work email
r=await call('/auth/me',{token:nu}); const nuId=r.data.user.id;
r=await call('/account/work',{method:'PUT',token:nu,body:{status:'SELF_EMPLOYED',occupation:'tailor',employer:'Sam Stitches',address:'3 Market Rd, Yaba',...ME}}); ok('self-employed work saved without a work email',r.status===200&&r.data.work.email===undefined,r);
r=await call('/account/work',{method:'PUT',token:nu,body:{status:'RETIRED',occupation:'ignored',employer:'ignored',...ME}}); ok('retired needs no work details',r.status===200&&Object.keys(r.data.work).join()==='status',r);
r=await call('/account/work',{token:nu}); ok('retired is complete',r.data.missing.length===0,r.data);
r=await call('/account/work',{method:'PUT',token:nu,body:{status:'SELF_EMPLOYED',occupation:'tailor',employer:'Sam Stitches',address:'3 Market Rd, Yaba',...ME}});
r=await call('/account/work',{token:nu}); ok('self-employed needs both documents',r.data.missing.join()==='business certificate,status report',r.data);
const wdoc=(kind,name)=>{const id=`rentrust/private/${kind}/${nuId}/${name}`;return {publicId:id,version:1700000000,signature:docSign(id,1700000000),format:'pdf',name:name+'.pdf'};};
r=await call('/account/work/documents/certificate',{method:'POST',token:nu,body:{...wdoc('work-certificates','cert'),signature:'0'.repeat(40)}}); ok('forged business document refused',r.status===400,r);
r=await call('/account/work/documents/certificate',{method:'POST',token:nu,body:wdoc('work-certificates','cert')}); ok('business certificate added',r.status===200&&r.data.documents.length===1&&r.data.documents[0].url.includes('expires_at='),r);
r=await call('/account/work/documents/status-report',{method:'POST',token:nu,body:wdoc('work-certificates','wrongfolder')}); ok('document must be in its own folder',r.status===400,r);
r=await call('/account/work/documents/status-report',{method:'POST',token:nu,body:wdoc('work-status-reports','status')}); ok('status report added',r.status===200&&r.data.documents.length===1,r);
r=await call('/account/work',{token:nu}); ok('self-employed work complete',r.data.missing.length===0&&r.data.documents.certificate.length===1&&r.data.documents.statusReport.length===1,r.data);
r=await call('/admin/users?q='+encodeURIComponent(email),{token:admin}); ok('staff open the business documents',r.data.users[0]?.workDocuments?.certificate.length===1&&r.data.users[0].workDocuments.statusReport.length===1,r.data.users?.[0]?.workDocuments);
r=await call('/account/work/documents/certificate/'+(await call('/account/work',{token:nu})).data.documents.certificate[0].id,{method:'DELETE',token:nu}); ok('business document removed',r.status===200&&r.data.documents.length===0,r);
r=await call('/notifications',{token:landlord}); ok('landlord notifications',r.status===200&&r.data.unread>0&&r.data.notifications.some(n=>n.event==='interest.new'&&n.body.startsWith('Sam Smoke (identity verified)')&&n.alsoSent.length===1),r);
const nid=r.data.notifications[0].id;
r=await call('/notifications/'+nid+'/read',{method:'POST',token:landlord}); r=await call('/notifications/read-all',{method:'POST',token:landlord}); r=await call('/notifications/unread-count',{token:landlord}); ok('mark read',r.data.unread===0,r);
// inspection officers: a verified person applies, staff approve, and the OFFICER role follows
{
const halima=await login('newrenter@rentrust.test');
const areas=[{state:'Lagos',lga:'Ikeja'},{state:'Lagos',lga:'Yaba'}];
r=await call('/officers/applications',{method:'POST',token:halima,body:{areas,experience:'x',availability:'y'}}); ok('officer apply needs a verified identity',r.status===403&&r.data.error.code==='KYC_REQUIRED',r);
r=await call('/officers/applications',{method:'POST',token:nu,body:{areas:[],experience:'Surveyor',availability:'Weekdays'}}); ok('officer apply needs an area',r.status===400,r);
r=await call('/officers/applications',{method:'POST',token:nu,body:{areas,experience:'Five years as a building surveyor',availability:'Weekdays after 2pm'}}); ok('officer apply',r.status===201&&r.data.application.status==='PENDING',r);
const appId=r.data.application?.id;
r=await call('/officers/applications',{method:'POST',token:nu,body:{areas,experience:'again',availability:'again'}}); ok('officer apply twice 409',r.status===409,r);
r=await call('/officers/applications',{token:nu}); ok('officer queue is staff only',r.status===403,r);
r=await call('/officers/applications',{token:admin}); ok('staff see the application',r.data.applications.some(a=>a.id===appId&&a.applicant.identityVerified&&a.areas.length===2),r);
r=await call('/admin/overview',{token:admin}); ok('overview counts officer applications',r.data.officers>=1,r);
r=await call('/officers/applications/'+appId,{method:'PATCH',token:admin,body:{action:'REJECT'}}); ok('reject needs a note',r.status===400,r);
r=await call('/officers/applications/'+appId,{method:'PATCH',token:admin,body:{action:'APPROVE'}}); ok('approve officer',r.status===200&&r.data.application.status==='APPROVED',r);
r=await call('/auth/me',{token:nu}); ok('approved officer has the role',r.data.user.roles.includes('OFFICER'),r);
r=await call('/officers/applications/mine',{token:nu}); ok('applicant sees approval',r.data.application.status==='APPROVED',r);
r=await call('/admin/audit',{token:admin}); ok('officer approval audited',r.data.entries.some(e=>e.action==='officer.approved'&&e.entityId===appId),r.data.entries?.slice(0,3));
}
// inspections: the approved renter asks, staff assign, the officer visits with GPS and files a report
{
const day=864e5, slot=d=>new Date(Date.now()+d*day).toISOString();
const slots=[slot(2),slot(3),slot(4)];
r=await call('/listings/'+lid,{token:renter}); await call('/listings/'+lid+'/terms/accept',{method:'POST',token:renter,body:{termsId:r.data.listing.terms.id}});
r=await call('/interests',{method:'POST',token:renter,body:{listingId:lid,consentCharacterReport:true}}); const rid=r.data.interest?.id; ok('second renter shows interest',r.status===201,r);
r=await call('/inspections',{method:'POST',token:renter,body:{interestId:rid,slots}}); ok('inspection waits for approval',r.status===409,r);
await call('/interests/'+rid+'/report',{token:landlord});
r=await call('/interests/'+rid+'/decision',{method:'PATCH',token:landlord,body:{decision:'APPROVE'}}); ok('landlord approves',r.data.interest?.status==='APPROVED',r);
r=await call('/inspections',{method:'POST',token:nu,body:{interestId:rid,slots}}); ok('only the renter can request',r.status===403,r);
r=await call('/inspections',{method:'POST',token:renter,body:{interestId:rid,slots:[slot(2)]}}); ok('inspection needs two or three times',r.status===400,r);
r=await call('/inspections',{method:'POST',token:renter,body:{interestId:rid,slots:[slot(0.1),slot(2)]}}); ok('inspection times must be ahead',r.status===400,r);
r=await call('/inspections',{method:'POST',token:renter,body:{interestId:rid,slots}}); ok('request inspection',r.status===201&&r.data.inspection.status==='REQUESTED'&&r.data.inspection.viewer==='renter'&&!('lat' in r.data.inspection.property),r);
const sid=r.data.inspection?.id;
r=await call('/inspections',{method:'POST',token:renter,body:{interestId:rid,slots}}); ok('one open inspection per interest',r.status===409,r);
r=await call('/interests/'+rid,{token:renter}); ok('interest links its inspection',r.data.interest.inspection?.id===sid,r);
r=await call('/notifications',{token:landlord}); ok('landlord told of the request',r.data.notifications.some(n=>n.event==='inspection.requested'&&n.link==='/app/inspections/'+sid),r);
r=await call('/notifications',{token:admin}); ok('staff told of the request',r.data.notifications.some(n=>n.event==='inspection.requested'&&n.link==='http://localhost:5174/inspections'),r);
r=await call('/inspections/'+sid,{token:nu}); ok('officer cannot see it before assignment',r.status===403,r);
r=await call('/inspections/staff',{token:admin}); ok('staff inspection queue',r.data.inspections.some(i=>i.id===sid&&i.property.lat===6.5786),r);
r=await call('/admin/overview',{token:admin}); ok('overview counts inspection requests',r.data.inspections>=1,r);
r=await call('/inspections/'+sid+'/officers',{token:admin}); const me=r.data.officers?.find(o=>o.coversArea); ok('officers covering the LGA come first',r.status===200&&r.data.officers[0]?.coversArea===true,r);
const officerId=me?.id;
r=await call('/inspections/'+sid+'/assign',{method:'PATCH',token:admin,body:{officerId,scheduledFor:slot(10)}}); ok('assign needs one of the renter\'s times',r.status===400,r);
r=await call('/inspections/'+sid+'/assign',{method:'PATCH',token:admin,body:{officerId:(await call('/auth/me',{token:renter})).data.user.id,scheduledFor:slots[1]}}); ok('renter cannot inspect their own',r.status===400,r);
r=await call('/inspections/'+sid+'/assign',{method:'PATCH',token:admin,body:{officerId,scheduledFor:slots[1]}}); ok('assign officer',r.data.inspection?.status==='ASSIGNED'&&r.data.inspection.officer.name==='Sam Smoke',r);
r=await call('/officers/applications/'+(await call('/officers/applications?status=APPROVED',{token:admin})).data.applications[0].id,{method:'PATCH',token:admin,body:{action:'REVOKE',note:'test'}}); ok('cannot revoke an officer with open work',r.status===409,r);
r=await call('/inspections/'+sid+'/decline',{method:'POST',token:nu,body:{reason:'Away that week'}}); ok('officer declines: back to staff',r.status===200,r);
r=await call('/inspections/'+sid,{token:admin}); ok('declined inspection is unassigned',r.data.inspection.status==='REQUESTED'&&r.data.inspection.officer===null,r);
await call('/inspections/'+sid+'/assign',{method:'PATCH',token:admin,body:{officerId,scheduledFor:slots[0]}});
r=await call('/inspections/'+sid+'/confirm',{method:'POST',token:landlord}); ok('only officers confirm',r.status===403,r);
r=await call('/inspections/'+sid+'/check-in',{method:'POST',token:nu,body:{lat:6.579,lng:3.3519,accuracy:10}}); ok('check-in waits for confirmation',r.status===409,r);
r=await call('/inspections/'+sid+'/confirm',{method:'POST',token:nu}); ok('officer confirms',r.data.inspection?.status==='CONFIRMED'&&r.data.inspection.lister.phone&&r.data.inspection.property.lat===6.5786,r);
r=await call('/inspections/'+sid,{token:renter}); ok('renter sees no pin or landlord phone',!('lat' in r.data.inspection.property)&&!('phone' in r.data.inspection.lister),r);
r=await call('/inspections/'+sid+'/check-in',{method:'POST',token:nu,body:{lat:6.579,lng:3.3519,accuracy:300}}); ok('inaccurate check-in refused',r.status===400&&r.data.error.code==='PIN_INACCURATE',r);
r=await call('/inspections/'+sid+'/check-in',{method:'POST',token:nu,body:{lat:6.579,lng:3.3519,accuracy:12}}); ok('check-in near the pin confirms the location',r.data.inspection?.status==='IN_PROGRESS'&&r.data.inspection.checkIn.distanceM===44&&r.data.inspection.checkIn.matched===true,r);
r=await call('/listings/'+lid,{token:renter}); ok('listing shows location confirmed',Boolean(r.data.listing.property.location.confirmedAt),r.data.listing?.property?.location);
const good={matchesListing:'OK',matchesPhotos:'OK',water:'OK',power:'ISSUE',structure:'OK',access:'NA'};
r=await call('/inspections/'+sid+'/complete',{method:'POST',token:nu,body:{checklist:good,outcome:'MINOR_ISSUES',notes:'Two sockets loose'}}); ok('report needs a photo',r.status===400,r);
r=await call('/inspections/'+sid+'/photos/upload',{method:'POST',token:nu}); ok('inspection photo signature is private',r.data.fields?.type==='authenticated'&&r.data.fields.folder===`rentrust/private/inspections/${sid}`,r);
const photoId=`rentrust/private/inspections/${sid}/kitchen`;
r=await call('/inspections/'+sid+'/photos',{method:'POST',token:nu,body:{publicId:photoId,version:1700000001,signature:docSign(photoId,1700000001),format:'jpg',name:'Kitchen'}}); ok('inspection photo added',r.data.inspection?.photos.length===1,r);
r=await call('/inspections/'+sid+'/complete',{method:'POST',token:nu,body:{checklist:{...good,water:undefined},outcome:'MINOR_ISSUES',notes:'x'}}); ok('every checklist item is needed',r.status===400,r);
r=await call('/inspections/'+sid+'/complete',{method:'POST',token:nu,body:{checklist:good,outcome:'MINOR_ISSUES'}}); ok('issues need notes',r.status===400,r);
r=await call('/inspections/'+sid+'/complete',{method:'POST',token:nu,body:{checklist:good,outcome:'MINOR_ISSUES',notes:'Two sockets in the kitchen are loose.'}}); ok('report filed',r.data.inspection?.status==='COMPLETED',r);
r=await call('/inspections/'+sid,{token:renter}); const rep=r.data.inspection; ok('renter reads the report',rep.outcome==='MINOR_ISSUES'&&rep.checklist.find(c=>c.key==='power').result==='ISSUE'&&rep.photos.length===1&&rep.notes.includes('sockets')&&rep.history.map(h=>h.status).join()==='REQUESTED,ASSIGNED,REQUESTED,ASSIGNED,CONFIRMED,IN_PROGRESS,COMPLETED',rep);
r=await call('/inspections',{token:landlord}); ok('landlord lists it with the report',r.data.inspections.some(i=>i.id===sid&&i.viewer==='lister'&&i.photos.length===1),r);
r=await call('/notifications',{token:renter}); ok('renter told the report is in',r.data.notifications.some(n=>n.event==='inspection.completed'),r);
r=await call('/inspections',{method:'POST',token:renter,body:{interestId:rid,slots}}); const second=r.data.inspection?.id; ok('a second inspection after the first is done',r.status===201,r);
r=await call('/inspections/'+second+'/cancel',{method:'POST',token:landlord}); ok('landlord cannot cancel',r.status===403,r);
r=await call('/inspections/'+second+'/cancel',{method:'POST',token:renter}); ok('renter cancels',r.data.inspection?.status==='CANCELLED',r);
r=await call('/interests/'+rid+'/withdraw',{method:'POST',token:renter}); ok('renter withdraws after approval',r.data.interest?.status==='WITHDRAWN',r);
r=await call('/officers/applications/'+(await call('/officers/applications?status=APPROVED',{token:admin})).data.applications[0].id,{method:'PATCH',token:admin,body:{action:'REVOKE',note:'Test over'}}); ok('revoke officer',r.data.application?.status==='REVOKED',r);
r=await call('/auth/me',{token:nu}); ok('revoked officer loses the role',!r.data.user.roles.includes('OFFICER'),r);
r=await call('/inspections/'+sid+'/confirm',{method:'POST',token:nu}); ok('revoked officer locked out',r.status===403,r);
}
r=await call('/admin/overview',{token:admin}); ok('admin overview',r.status===200&&r.data.live>=1,r);
r=await call('/admin/interests',{token:admin}); ok('admin interests',r.data.interests.some(x=>x.id===iid),r);
r=await call('/admin/audit',{token:admin}); ok('admin audit with request ids',r.data.entries.length>10&&r.data.entries.every(e=>e.requestId&&typeof e.seq==='string'),r.data.entries?.[0]);
r=await call('/admin/users?q=smoke',{token:admin}); const u=r.data.users[0]; ok('admin user search',u?.email===email,r);
r=await call('/admin/users/'+u.id,{method:'PATCH',token:admin,body:{status:'SUSPENDED'}}); ok('suspend user',r.status===200,r);
r=await call('/auth/me',{token:nu}); ok('suspended token rejected',r.status===401&&r.data.error.code==='ACCOUNT_INACTIVE',r);
r=await call('/auth/login',{method:'POST',body:{email,password:'password123'}}); ok('suspended login 403',r.status===403&&r.data.error.code==='ACCOUNT_SUSPENDED',r);
r=await call('/auth/password',{method:'PATCH',token:renter,body:{currentPassword:'nope',newPassword:'whatever123'}}); ok('wrong current password',r.status===401,r);
r=await call('/listings/not-a-uuid',{token:renter}); ok('bad id 404',r.status===404,r);
// toasts: the server attaches one to successes it wants announced and to non-form errors
r=await call('/admin/users/'+u.id,{method:'PATCH',token:admin,body:{status:'ACTIVE'}}); ok('success carries a toast',r.data.toast?.kind==='success'&&r.data.toast.message==='Account reactivated',r);
r=await call('/admin/verifications/'+v.id,{method:'PATCH',token:admin,body:{decision:'APPROVE'}}); ok('conflict carries an error toast',r.status===409&&r.data.toast?.kind==='error'&&r.data.toast.message===r.data.error.message,r);
r=await call('/admin/users/'+u.id,{method:'PATCH',token:admin,body:{status:'NOPE'}}); ok('form errors carry no toast',r.status===400&&!r.data.toast,r);
// password reset: one-time link, same answer for unknown emails, signs out older tokens
r=await call('/auth/password/forgot',{method:'POST',body:{email:'nobody@example.test'}}); ok('forgot unknown email: same answer, no link',r.status===200&&!r.data.testLink&&r.data.message.startsWith('If an account'),r);
r=await call('/auth/password/forgot',{method:'POST',body:{email}}); const resetToken=new URL(r.data.testLink??'http://x/').searchParams.get('token'); ok('forgot sends a link',r.status===200&&!!resetToken,r);
r=await call('/auth/password/reset',{method:'POST',body:{token:'not-a-real-token',newPassword:'newpass1234'}}); ok('reset with a bad link 400',r.status===400&&r.data.error.code==='RESET_LINK_INVALID',r);
r=await call('/auth/password/reset',{method:'POST',body:{token:resetToken,newPassword:'short'}}); ok('reset needs a long password',r.status===400,r);
r=await call('/auth/me',{token:nu}); ok('old token works before reset',r.status===200,r);
r=await call('/auth/password/reset',{method:'POST',body:{token:resetToken,newPassword:'newpass1234'}}); ok('reset',r.status===200&&r.data.toast?.kind==='success',r);
r=await call('/auth/me',{token:nu}); ok('reset signs out older tokens',r.status===401&&r.data.error.code==='TOKEN_REVOKED',r);
r=await call('/auth/password/reset',{method:'POST',body:{token:resetToken,newPassword:'another1234'}}); ok('link works only once',r.status===400,r);
r=await call('/auth/login',{method:'POST',body:{email,password:'newpass1234'}}); ok('sign in with new password',r.status===200,r);
const before=r.data.token; await new Promise(x=>setTimeout(x,1100));
r=await call('/auth/password',{method:'PATCH',token:before,body:{currentPassword:'newpass1234',newPassword:'changed1234'}}); ok('change password returns a fresh token',r.status===200&&!!r.data.token,r);
const fresh=r.data.token;
r=await call('/auth/me',{token:fresh}); ok('fresh token works',r.status===200,r);
r=await call('/auth/me',{token:before}); ok('change password signs out older tokens',r.status===401&&r.data.error.code==='TOKEN_REVOKED',r);
r=await call('/admin/audit',{token:admin}); ok('password changes audited',['user.password_reset_requested','user.password_reset','user.password_changed'].every(a=>r.data.entries.some(e=>e.action===a)),r.data.entries?.slice(0,3));
// listing photos: signed direct upload to Cloudinary, checked before saving, drafts only
const cloudSign=(publicId,version)=>createHash('sha1').update(`public_id=${publicId}&version=${version}smoke-secret`).digest('hex');
r=await call('/properties',{method:'POST',token:landlord,body:{...prop,property:{...prop.property,title:'Photo flat',address:'2 Smoke St'}}}); const ppid=r.data.property.id, plid=r.data.property.listing.id; ok('draft for photos',r.status===201&&r.data.property.photosEnabled===true&&r.data.property.listing.photos.length===0,r);
r=await call('/properties/'+ppid+'/photos/upload',{method:'POST',token:landlord}); ok('upload signature',r.status===200&&r.data.uploadUrl.includes('/smoke/image/upload')&&r.data.fields.folder===`rentrust/listings/${plid}`&&!!r.data.fields.signature&&!('api_secret' in r.data.fields),r);
const pubA=`rentrust/listings/${plid}/a1`, pubB=`rentrust/listings/${plid}/b2`;
r=await call('/properties/'+ppid+'/photos',{method:'POST',token:landlord,body:{publicId:pubA,version:1700000000,signature:'0'.repeat(40)}}); ok('forged upload refused',r.status===400,r);
r=await call('/properties/'+ppid+'/photos',{method:'POST',token:landlord,body:{publicId:'rentrust/listings/other/x',version:1700000000,signature:cloudSign('rentrust/listings/other/x',1700000000)}}); ok('photo from another folder refused',r.status===400,r);
r=await call('/properties/'+ppid+'/photos',{method:'POST',token:landlord,body:{publicId:pubA,version:1700000000,signature:cloudSign(pubA,1700000000),width:1200,height:900}}); ok('photo added',r.status===200&&r.data.property.listing.photos.length===1&&r.data.property.listing.photos[0].thumb.includes('res.cloudinary.com/smoke'),r);
r=await call('/properties/'+ppid+'/photos',{method:'POST',token:landlord,body:{publicId:pubB,version:1700000001,signature:cloudSign(pubB,1700000001)}}); const photoB=r.data.property.listing.photos[1]?.id; ok('second photo',r.data.property.listing.photos.length===2,r);
r=await call('/properties/'+ppid+'/photos/'+photoB+'/cover',{method:'POST',token:landlord}); ok('make cover',r.status===200&&r.data.property.listing.photos[0].id===photoB,r);
r=await call('/properties/'+ppid+'/photos/'+photoB,{method:'DELETE',token:renter}); ok('renter cannot touch photos',r.status===403,r);
r=await call('/properties/'+ppid+'/photos/'+photoB,{method:'DELETE',token:landlord}); ok('remove photo',r.status===200&&r.data.property.listing.photos.length===1,r);
r=await call('/properties/'+pid+'/photos/upload',{method:'POST',token:landlord}); ok('live listing photos locked',r.status===409,r);
r=await call('/listings/'+lid,{token:renter}); ok('marketplace listing has photos list',Array.isArray(r.data.listing?.photos),r);
r=await call('/admin/audit',{token:admin}); ok('photo changes audited',['listing.photo_added','listing.photo_cover','listing.photo_removed'].every(a=>r.data.entries.some(e=>e.action===a)),r.data.entries?.slice(0,3));
// rate limits, body limit and security headers
for(let i=0;i<3;i++) await call('/auth/password/forgot',{method:'POST',body:{email:'limit@example.test'}});
r=await call('/auth/password/forgot',{method:'POST',body:{email:'limit@example.test'}}); ok('forgot is rate limited',r.status===429&&r.data.error.code==='RATE_LIMITED',r);
for(let i=0;i<10;i++) await call('/auth/login',{method:'POST',body:{email:'limit@example.test',password:'wrong-password'}});
r=await call('/auth/login',{method:'POST',body:{email:'limit@example.test',password:'wrong-password'}}); ok('login is rate limited per email',r.status===429,r);
r=await call('/auth/login',{method:'POST',body:{email:'admin@rentrust.test',password:'rentrust-test'}}); ok('other emails can still sign in',r.status===200,r);
r=await call('/auth/login',{method:'POST',body:{email:'x@example.test',password:'x'.repeat(200_000)}}); ok('oversized body 413',r.status===413&&r.data.error.code==='BODY_TOO_LARGE',r);
const h=await fetch(B+'/health'); ok('security headers',h.headers.get('x-content-type-options')==='nosniff'&&!h.headers.get('x-powered-by'),Object.fromEntries(h.headers));
// phone codes through Termii: WhatsApp by default, SMS on request, Termii's refusals shown
r=await call('/auth/register',{method:'POST',body:{email:'phone'+Date.now()+'@example.test',phone:'0803 123 4567',password:'password123',role:'SEEKER',profile:{firstName:'Pat',lastName:'Phone'}}}); const pu=r.data.token;
r=await call('/account/status',{token:pu}); ok('status says which phone routes work',r.data.phoneRoutes?.whatsapp===true&&r.data.phoneRoutes?.sms===true,r.data);
r=await call('/account/otp/send',{method:'POST',token:pu,body:{channel:'PHONE'}}); let sent=termii.at(-1);
ok('phone code goes by WhatsApp by default',r.status===200&&r.data.via==='WHATSAPP'&&!r.data.testCode&&sent.path==='/api/send/template',r.data);
ok('WhatsApp template request',sent.body.phone_number==='2348031234567'&&sent.body.device_id==='smoke-device'&&sent.body.template_id==='smoke-template'&&/^\d{6}$/.test(sent.body.data?.otp)&&sent.body.api_key==='smoke-termii',sent.body);
r=await call('/account/otp/send',{method:'POST',token:pu,body:{channel:'PHONE',via:'PIGEON'}}); ok('unknown phone route 400',r.status===400,r);
r=await call('/account/otp/send',{method:'POST',token:pu,body:{channel:'PHONE',via:'SMS'}}); sent=termii.at(-1);
ok('SMS on request, on the DND route',r.status===200&&r.data.via==='SMS'&&sent.path==='/api/sms/send'&&sent.body.channel==='dnd'&&sent.body.from==='RENTrust'&&sent.body.to==='2348031234567'&&/\d{6}/.test(sent.body.sms)&&!/'/.test(sent.body.sms),sent.body);
r=await call('/account/otp/verify',{method:'POST',token:pu,body:{channel:'PHONE',code:termiiCode()}}); ok('SMS code confirms the phone',r.status===200&&r.data.phoneVerified===true,r);
const pu2=(await call('/auth/register',{method:'POST',body:{email:'phone2'+Date.now()+'@example.test',phone:'+234 805 000 0001',password:'password123',role:'SEEKER',profile:{firstName:'Pat',lastName:'Two'}}})).data.token;
termiiFails=true; r=await call('/account/otp/send',{method:'POST',token:pu2,body:{channel:'PHONE'}});
ok('Termii refusal shows a retry message',r.status===502&&r.data.error.code==='PHONE_NOT_SENT'&&/SMS instead/.test(r.data.error.message),r);
r=await call('/account/otp/send',{method:'POST',token:pu2,body:{channel:'PHONE',via:'SMS'}}); ok('+234 numbers are accepted',r.status===200&&termii.at(-1).body.to==='2348050000001',termii.at(-1).body);
// granting admin from the command line
// Async on purpose: blocking here would let the server drop fetch's idle connection unnoticed.
const grant=a=>promisify(execFile)('npx',['tsx','scripts/grantAdmin.ts',a]).then(({stdout})=>({ok:true,out:stdout}),e=>({ok:false,out:e.stderr}));
const ge=`grant${Date.now()}@example.test`;
r=await call('/auth/register',{method:'POST',body:{email:ge,phone:'0807'+String(Date.now()).slice(-7),password:'password123',role:'SEEKER',profile:{firstName:'Gia',lastName:'Grant'}}}); const gu=r.data.token;
let g=await grant(ge); ok('admin grant needs a confirmed email',!g.ok&&/has not confirmed/.test(g.out),g);
r=await call('/account/otp/send',{method:'POST',token:gu,body:{channel:'EMAIL'}}); await call('/account/otp/verify',{method:'POST',token:gu,body:{channel:'EMAIL',code:r.data.testCode}});
g=await grant(ge); ok('admin grant',g.ok&&/is now an admin/.test(g.out),g);
r=await call('/admin/overview',{token:gu}); ok('granted account reaches admin',r.status===200,r);
g=await grant(ge); ok('admin grant twice is harmless',g.ok&&/already an admin/.test(g.out),g);
r=await call('/admin/audit?entityType=User',{token:admin}); ok('admin grant is audited',r.data.entries.some(e=>e.action==='user.admin_granted'),r.data.entries?.slice(0,3));
fakeTermii.close(); fakeDojah.close();
// A second server with no phone route and no Dojah, the way staging starts out: phone codes are
// "coming soon" and skipped, and (in test mode) identity checks go to admin review alone.
{
  const port=5096, B2=`http://localhost:${port}/api/v1`;
  const env={...process.env,PORT:String(port),TERMII_API_KEY:'',TERMII_SENDER_ID:'',TERMII_WHATSAPP_DEVICE_ID:'',DOJAH_APP_ID:'',DOJAH_SECRET_KEY:''};
  const second=spawn('npx',['tsx','index.ts'],{env,stdio:'ignore'});
  for(let i=0;i<60;i++){ if(await fetch(B2+'/health').then(x=>x.ok,()=>false)) break; await new Promise(x=>setTimeout(x,300)); }
  const call2=(path,o={})=>call(path,o,B2);
  const t=(await call2('/auth/register',{method:'POST',body:{email:'nophone'+Date.now()+'@example.test',phone:'0804'+String(Date.now()).slice(-7),password:'password123',role:'SEEKER',profile:{firstName:'Nia',lastName:'Nophone'}}})).data.token;
  r=await call2('/account/status',{token:t}); ok('no phone route: phone codes coming soon',r.data.phoneCodes==='coming_soon'&&r.data.identityChecks==='manual',r.data);
  r=await call2('/account/otp/send',{method:'POST',token:t,body:{channel:'PHONE'}}); ok('phone code refused as coming soon',r.status===409&&r.data.error.code==='PHONE_CODES_COMING_SOON',r);
  r=await call2('/account/otp/send',{method:'POST',token:t,body:{channel:'EMAIL'}}); await call2('/account/otp/verify',{method:'POST',token:t,body:{channel:'EMAIL',code:r.data.testCode}});
  await call2('/account/consents',{method:'POST',token:t,body:{kinds:['TERMS_OF_SERVICE','PRIVACY_POLICY']}});
  r=await call2('/account/verification',{method:'POST',token:t,body:{nin:'70123456789',dateOfBirth:'1990-05-01',selfie:SELFIE}}); ok('identity check without a confirmed phone, to admin review',r.status===201&&r.data.status==='PENDING',r);
  second.kill();
}
// A third server with identity checks paused (the default): no NIN is asked, and no gate waits on it.
{
  const port=5095, B3=`http://localhost:${port}/api/v1`;
  const env={...process.env,PORT:String(port),IDENTITY_CHECKS:''};
  const third=spawn('npx',['tsx','index.ts'],{env,stdio:'ignore'});
  for(let i=0;i<60;i++){ if(await fetch(B3+'/health').then(x=>x.ok,()=>false)) break; await new Promise(x=>setTimeout(x,300)); }
  const call3=(path,o={})=>call(path,o,B3);
  const t=(await call3('/auth/register',{method:'POST',body:{email:'paused'+Date.now()+'@example.test',phone:'0805'+String(Date.now()).slice(-7),password:'password123',role:'SEEKER',profile:{firstName:'Pat',lastName:'Paused'}}})).data.token;
  r=await call3('/account/status',{token:t}); ok('paused: identity checks coming soon',r.data.identityChecks==='coming_soon',r.data);
  r=await call3('/account/verification',{method:'POST',token:t,body:{nin:'70123456789',dateOfBirth:'1990-05-01',selfie:SELFIE}}); ok('paused: identity check refused as coming soon',r.status===409&&r.data.error.code==='IDENTITY_CHECKS_COMING_SOON',r);
  r=await call3('/auth/me',{token:t}); ok('paused: account clears the identity gate unverified',r.data.user.identityCleared===true&&r.data.user.kycStatus==='NOT_STARTED',r.data.user);
  r=await call3('/listings/'+lid,{token:t}); ok('paused: full address shown',r.data.listing?.property.address==='1 Smoke St',r.data.listing?.property);
  r=await call3('/interests',{method:'POST',token:t,body:{listingId:lid,consentCharacterReport:true}}); ok('paused: interest waits on work details, not identity',r.status===403&&r.data.error.code==='WORK_DETAILS_REQUIRED',r);
  third.kill();
}
// the seeded test stories (prisma/seedData.ts): each account is where docs/testing/seeded-accounts.md
// says, and the next step of each story works through the API. Its own server, so these calls
// don't count against the main server's rate limit.
{
  const port=5094, B4=`http://localhost:${port}/api/v1`;
  const fourth=spawn('npx',['tsx','index.ts'],{env:{...process.env,PORT:String(port)},stdio:'ignore'});
  for(let i=0;i<60;i++){ if(await fetch(B4+'/health').then(x=>x.ok,()=>false)) break; await new Promise(x=>setTimeout(x,300)); }
  const at=(path,o={})=>call(path,o,B4);
  const signIn=async e=>(await at('/auth/login',{method:'POST',body:{email:e,password:'rentrust-test'}})).data.token;
  const as=async e=>signIn(e+'@rentrust.test');
  const [kunle,grace,olumide,amaka,tunde,kemi]=await Promise.all(['kunle.landlord','grace.officer','officer','amaka.renter','tunde.renter','kemi.renter'].map(as));
  ok('seed: story accounts sign in',kunle&&grace&&olumide&&amaka&&tunde&&kemi);
  r=await at('/auth/login',{method:'POST',body:{email:'dayo.renter@rentrust.test',password:'rentrust-test'}}); ok('seed: suspended account is refused',r.status===403&&r.data.error.code==='ACCOUNT_SUSPENDED',r);
  r=await at('/auth/me',{token:kemi}); ok('seed: sent-back identity check',r.data.user.kycStatus==='REJECTED',r.data.user);
  r=await at('/interests/received',{token:kunle}); const fresh=r.data.interests?.find(i=>i.status==='REPORT_READY');
  ok('seed: landlord has an unopened introduction',fresh?.seeker.name==='Fatima Bello'&&r.data.interests.some(i=>i.status==='REJECTED'),r.data);
  r=await at('/interests/'+fresh?.id+'/report',{token:kunle}); ok('seed: the introduction reads like a real one',r.data.report?.payload.introduction.startsWith('Fatima Bello (identity verified), a married woman, who works as a teacher at Sunrise Test School (workplace email confirmed)'),r.data.report?.payload);
  r=await at('/interests/'+fresh?.id+'/decision',{method:'PATCH',token:kunle,body:{decision:'APPROVE'}}); ok('seed: landlord can decide on it',r.data.interest?.status==='APPROVED',r);
  r=await at('/inspections',{token:grace}); const gi=r.data.inspections??[];
  ok('seed: officer has visits at several stages',['ASSIGNED','CONFIRMED','NO_SHOW'].every(s=>gi.some(i=>i.status===s&&i.viewer==='officer')),gi.map(i=>i.status));
  r=await at('/inspections/'+gi.find(i=>i.status==='ASSIGNED')?.id+'/confirm',{method:'POST',token:grace}); ok('seed: officer confirms the assigned visit',r.data.inspection?.status==='CONFIRMED',r);
  const ikoyi=gi.find(i=>i.status==='CONFIRMED'&&i.property.title.includes('Ikoyi'));
  r=await at('/inspections/'+ikoyi?.id+'/check-in',{method:'POST',token:grace,body:{lat:6.4523,lng:3.4353,accuracy:10}}); ok('seed: officer checks in at the seeded pin',r.data.inspection?.checkIn.matched===true,r);
  r=await at('/inspections',{token:olumide}); ok('seed: mainland officer has a visit in progress and reports filed',r.data.inspections.some(i=>i.status==='IN_PROGRESS')&&r.data.inspections.filter(i=>i.status==='COMPLETED').length===2,r.data.inspections?.map(i=>i.status));
  r=await at('/inspections',{token:amaka}); const done=r.data.inspections?.[0];
  ok('seed: renter reads a finished report with its full history',done?.outcome==='MINOR_ISSUES'&&done.checklist.find(c=>c.key==='water').result==='ISSUE'&&done.history.map(h=>h.status).join()==='REQUESTED,ASSIGNED,CONFIRMED,IN_PROGRESS,COMPLETED',done);
  r=await at('/interests/mine',{token:tunde}); const ajah=r.data.interests?.find(i=>i.status==='APPROVED');
  const day=864e5, slot=d=>new Date(Date.now()+d*day).toISOString();
  r=await at('/inspections',{method:'POST',token:tunde,body:{interestId:ajah?.id,slots:[slot(2),slot(3)]}}); ok('seed: renter asks again after a no-show',r.status===201,r);
  r=await at('/admin/overview',{token:admin}); ok('seed: every staff queue has work',['peopleChecks','propertyChecks','listings','awaiting','officers','inspections'].every(k=>r.data[k]>=1)&&r.data.users>=28,r.data);
  r=await at('/admin/listings?status=SUSPENDED',{token:admin}); ok('seed: suspended listing keeps its note',r.data.listings.some(l=>l.property.title==='Room and parlour in Mushin'&&l.reviewNote),r.data);
  r=await at('/admin/listings',{token:admin}); const ready=r.data.listings.find(l=>l.property.title==='Self-contained studio near UNILAG');
  r=await at('/admin/listings/'+ready?.id,{method:'PATCH',token:admin,body:{action:'APPROVE'}}); ok('seed: a listing with checked documents can be approved',r.status===200,r);
  r=await at('/admin/audit?entityType=OfficerApplication',{token:admin}); ok('seed: seeded audit rows name the seed',r.data.entries.some(e=>e.action==='officer.revoked'&&e.requestId.startsWith('seed-')),r.data.entries?.slice(0,3));
  fourth.kill();
}
// the server log (smoke.sh saves it to SERVER_LOG)
if(process.env.SERVER_LOG){
  const logText=readFileSync(process.env.SERVER_LOG,'utf8');
  ok('log: startup says email is off and why',/WARN  Email is OFF: add RESEND_API_KEY and EMAIL_FROM.*missing=\["RESEND_API_KEY","EMAIL_FROM"\]/.test(logText),logText.slice(0,600));
  ok('log: each request with id, time and user',/INFO  GET \/api\/v1\/listings 200 \[[0-9a-f]{8}\] ms=\d+ userId=[0-9a-f-]{36}/.test(logText));
  ok('log: refused requests are warnings',/WARN  POST \/api\/v1\/auth\/login 401/.test(logText));
  ok('log: health checks are skipped',!logText.includes('/api/v1/health'));
  ok('log: introductions are traced',logText.includes('introduction sent'));
  ok('log: Termii sends and refusals are logged',/INFO  phone code sent.*via=WHATSAPP.*to=234803\*+67/.test(logText)&&/ERROR phone code not sent.*Insufficient balance/.test(logText));
  ok('log: no unexpected errors',!/ERROR (?!phone code not sent|POST \/api\/v1\/account\/otp\/send 502)/.test(logText),logText.split('\n').filter(l=>l.includes('ERROR')).slice(0,5));
}
console.log(fails?`\n${fails} FAILED`:'\nALL PASSED'); process.exit(fails?1:0);
