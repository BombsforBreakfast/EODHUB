import test from 'node:test';
import assert from 'node:assert/strict';
import type Stripe from 'stripe';
import type {SupabaseClient} from '@supabase/supabase-js';
import {cancelReport,syncReportSubscription} from '../app/lib/server/jobReportBilling';
import {drainReportDeliveries,renderReportDelivery,type ReportDelivery} from '../app/lib/server/jobReportDelivery';
import {readReportToken,reportToken,reportTestAllowed,startReportCheckout,type ReportContext} from '../app/lib/server/jobReport';
import {issueReward,firstPaidPeriod} from '../app/lib/server/jobReportReferrals';
import {JOB_REPORT_PURPOSE} from '../app/lib/jobReport';

process.env.JOB_REPORT_MODE='test';process.env.JOB_REPORT_TOKEN_SECRET='local-fixture-secret-at-least-32-characters';
process.env.JOB_REPORT_TEST_EMAIL_ALLOWLIST='test@example.org';process.env.STRIPE_JOB_REPORT_PRICE_ID='price_report';
process.env.STRIPE_JOB_REPORT_PRODUCT_ID='prod_report';process.env.STRIPE_JOB_REPORT_WEBHOOK_SECRET='whsec_fixture';process.env.JOB_REPORT_ENABLED='true';
// Every provider operation is stubbed. These tests never charge, send, or access a live DB.
function harness(){
 const id='11111111-1111-4111-8111-111111111111';
 const subscriber={id,email:'test@example.org',livemode:false,stripe_customer_id:'cus_report',stripe_subscription_id:'sub_report',subscription_created:1,status:'active',paid_until:new Date(Date.now()+86400000).toISOString(),unsubscribed_at:null,suppressed_at:null,risk_hold:false,cancel_at_period_end:false,checkout_key:'fixed-key',checkout_started_at:new Date().toISOString(),checkout_session_id:null,initial_prepared:false};
 const delivery={id:'22222222-2222-4222-8222-222222222222',subscriber_id:id,kind:'initial',recipient:'test@example.org',payload:{date:'2026-11-11',jobs:[{id:'job',title:'EOD Technician',applyUrl:'https://example.org/apply'}]},livemode:false,attempts:0,first_attempt_at:null,expires_at:null,resend_message_id:null,status:'pending',next_attempt_at:new Date(0).toISOString(),claimed_until:null};
 const tables:Record<string,any[]>={job_report_subscribers:[subscriber],job_report_deliveries:[delivery]};
 const calls:Record<string,any[]>={sync:[],initial:[],cancel:[],checkout:[],manage:[]};
 const db={from(table:string){const filters:((r:any)=>boolean)[]=[];let update:object|undefined;const rows=()=>tables[table].filter(r=>filters.every(f=>f(r)));const run=()=>{const found=rows();if(update)found.forEach(r=>Object.assign(r,update));return{data:structuredClone(found),error:null};};const q={select(){return q;},eq(k:string,v:unknown){filters.push(r=>r[k]===v);return q;},lte(){return q;},order(){return q;},limit(){return q;},update(v:object){update=v;return q;},async maybeSingle(){return{data:run().data[0]??null,error:null};},then(resolve:any,reject:any){return Promise.resolve(run()).then(resolve,reject);}};return q;},async rpc(name:string,args:any){if(name==='job_report_sync'){calls.sync.push(args);return{data:subscriber,error:null};}if(name==='job_report_initial'){calls.initial.push(args);return{data:true,error:null};}if(name==='job_report_reserve')return{data:subscriber,error:null};if(name==='job_report_request_manage'){calls.manage.push(args);return{data:true,error:null};}if(name==='job_report_claim_one'){if(delivery.claimed_until||delivery.status!=='pending')return{data:false,error:null};delivery.claimed_until=new Date(Date.now()+300000).toISOString() as any;return{data:true,error:null};}throw Error('Unexpected RPC '+name);}};
 const metadata={purpose:JOB_REPORT_PURPOSE,job_report_subscriber_id:id};
 const price={id:'price_report',active:true,product:'prod_report',currency:'usd',unit_amount:199,recurring:{interval:'month',interval_count:1}};
 const subscription:any={id:'sub_report',metadata,customer:'cus_report',created:1,livemode:false,status:'active',cancel_at_period_end:false,items:{data:[{quantity:1,price,current_period_end:Math.floor(Date.now()/1000)+86400}]},latest_invoice:{status:'paid',amount_paid:199,currency:'usd'}};
 const stripe={prices:{async retrieve(){return price;}},customers:{async retrieve(){return{id:'cus_report',metadata,email:subscriber.email};}},subscriptions:{async retrieve(){return subscription;},list(){return(async function*(){})();},async update(id:string,args:unknown){calls.cancel.push({id,args});return subscription;}},checkout:{sessions:{async create(args:unknown,opts:unknown){calls.checkout.push({args,opts});return{id:'cs_fixture',url:'https://checkout.stripe.com/fixture',customer:'cus_report',livemode:false};}}}};
 return{ctx:{db:db as unknown as SupabaseClient,stripe:stripe as unknown as Stripe,live:false} as ReportContext,subscriber,delivery,subscription,calls,price};
}
test('paid validated subscription schedules initial report; unpaid and wrong-product payments do not',async()=>{
 const h=harness();await syncReportSubscription(h.ctx,'sub_report');assert.equal(h.calls.initial.length,1);assert.ok(h.calls.sync[0].p_paid_until);
 h.subscription.latest_invoice.status='open';await syncReportSubscription(h.ctx,'sub_report');assert.equal(h.calls.initial.length,1);assert.equal(h.calls.sync[1].p_paid_until,null);
 h.subscription.items.data[0].price.id='membership_price';await assert.rejects(()=>syncReportSubscription(h.ctx,'sub_report'));assert.equal(h.calls.sync.length,2);
});
test('cancellation persists email stop and changes only dedicated newsletter subscription',async()=>{
 const h=harness();await cancelReport(h.ctx,h.subscriber.id);assert.ok(h.subscriber.unsubscribed_at);assert.deepEqual(h.calls.cancel,[{id:'sub_report',args:{cancel_at_period_end:true}}]);
 const other=harness();other.subscription.customer='cus_membership';const result=await cancelReport(other.ctx,other.subscriber.id);assert.equal(result.pending,true);assert.ok(other.subscriber.unsubscribed_at);assert.equal(other.calls.cancel.length,0);
});
test('checkout fixes amount, ownership, recurrence and stable retry parameters',async()=>{
 const h=harness();await startReportCheckout(h.ctx,h.subscriber.email);const first=h.calls.checkout[0];assert.equal(first.args.mode,'subscription');assert.deepEqual(first.args.line_items,[{price:'price_report',quantity:1}]);assert.equal(first.args.subscription_data.metadata.purpose,JOB_REPORT_PURPOSE);assert.equal(first.args.subscription_data.trial_period_days,undefined);assert.deepEqual(first.args.payment_method_types,["card"]);
 h.subscriber.checkout_session_id=null;await startReportCheckout(h.ctx,h.subscriber.email);assert.deepEqual(h.calls.checkout[1],first);
 h.price.unit_amount=1990;await assert.rejects(()=>startReportCheckout(h.ctx,h.subscriber.email));assert.equal(h.calls.checkout.length,2);
});
test("trial cancellation stops emails before Stripe, cancels without a final invoice, and suppresses queued reports",async()=>{
 const h=harness();
 Object.assign(h.subscriber,{status:"trialing"});
 Object.assign(h.subscription,{status:"trialing",trial_end:Math.floor(Date.now()/1000)+1000});
 Object.assign(h.ctx.stripe.subscriptions,{async cancel(id:string,params:unknown){
   assert.ok(h.subscriber.unsubscribed_at);assert.equal(id,"sub_report");
   assert.deepEqual(params,{invoice_now:false,prorate:false});
   h.subscription.status="canceled";h.subscriber.status="canceled";return h.subscription;
 }});
 assert.equal((await cancelReport(h.ctx,h.subscriber.id)).pending,false);
 assert.equal(h.subscription.status,"canceled");
 const result=await drainReportDeliveries(h.ctx,{subscriberId:h.subscriber.id,send:async()=>{throw Error("unexpected delivery");}});
 assert.equal(result.sent,0);assert.equal(h.delivery.status,"suppressed");
});
test("portal cancellation and failed Stripe calls both stop queued reports",async()=>{
 for(const portal of [true,false]){
  const h=harness();Object.assign(h.subscriber,{status:"trialing",cancel_at_period_end:portal});
  if(!portal){
    Object.assign(h.subscription,{status:"trialing"});
    Object.assign(h.ctx.stripe.subscriptions,{cancel:async()=>{throw Error("outage");}});
    assert.equal((await cancelReport(h.ctx,h.subscriber.id)).pending,true);
  }
  await drainReportDeliveries(h.ctx,{subscriberId:h.subscriber.id,send:async()=>({id:"should-not-send"})});
  assert.equal(h.delivery.status,"suppressed");
 }
});
test("a new trial can share immediately even without jobs and the same code appears in the first report",async()=>{
 for(const kind of ["welcome","initial","report"]){
  const h=harness(),code="Z7Q6XP";
  Object.assign(h.subscriber,{status:"trialing",referral_code:code});
  h.delivery.kind=kind;
  const result=await drainReportDeliveries(h.ctx,{subscriberId:h.subscriber.id,send:async(_,mail)=>{
    if(kind==="welcome")assert.ok(mail.text.includes("unsubscribe?token="));assert.ok(mail.text.includes("?ref="+code));assert.ok(mail.html.includes(code));return {id:"sent"};
  }});
  assert.equal(result.sent,1);
 }
});
test("a trial subscriber can refer a new signup without a previous payment",async()=>{
 const h=harness();Object.assign(h.subscriber,{subscription_created:0,stripe_subscription_id:null,status:"pending"});
 const lookup=h.ctx.db.from.bind(h.ctx.db);
 const friend={id:"other",status:"trialing",subscribed_at:new Date().toISOString(),stripe_customer_id:"cus_other",risk_hold:false};
 const db={...h.ctx.db,from(table:string){
  const q=lookup(table);return new Proxy(q,{get(t,k){if(k==="select")return ()=>({eq(){return this;},maybeSingle:async()=>({data:friend,error:null})});return Reflect.get(t,k);}});
 }} as unknown as SupabaseClient;
 await startReportCheckout({...h.ctx,db},h.subscriber.email,"k7m-4 tx");
 const data=h.calls.checkout[0].args.subscription_data;
 assert.equal(data.trial_period_days,7);assert.equal(data.metadata.report_referral,"K7M4TX");
});
test("one settled first month earns one credit, including recovery after an interrupted write",async()=>{
 const due=Math.floor(Date.now()/1000)-5,trialEnd=due-30*86400;
 const row={referred:'friend',referrer:'ref',subscription:'sub_friend',invoice:'in_first',due_at:new Date(due*1000).toISOString(),state:'waiting' as const};
 const invoice={id:row.invoice,status:"paid",billing_reason:"subscription_cycle",currency:"usd",customer:"cus_friend",
  parent:{subscription_details:{subscription:row.subscription}},amount_paid:199,subtotal:199,amount_remaining:0,
  lines:{data:[{period:{start:trialEnd,end:due},amount:199,pricing:{type:"price_details",price_details:{price:"price_report"}}}]}} as unknown as Stripe.Invoice;
 assert.equal(firstPaidPeriod(invoice,trialEnd),row.due_at);
 assert.equal(firstPaidPeriod({...invoice,amount_paid:0},trialEnd),null);
 assert.equal(firstPaidPeriod(invoice,trialEnd-1),null);
 const sub={id:row.subscription,customer:"cus_friend",status:"active",livemode:false,trial_end:trialEnd,cancel_at_period_end:false,
   metadata:{job_report_subscriber_id:"friend",purpose:JOB_REPORT_PURPOSE,report_referral:"CODE"}};
 const people=[{id:"friend",stripe_customer_id:"cus_friend",stripe_subscription_id:row.subscription},{id:"ref",stripe_customer_id:"cus_ref",referral_code:"CODE",status:"canceled",paid_until:null,unsubscribed_at:"2026-10-01"}];
 let credits=0,refund=0;
 const states:string[]=[];
 const ctx={live:false,db:{from(){let id="";return{select(){return this;},eq(k:string,v:string){if(k==="id")id=v;return this;},
   maybeSingle:async()=>({data:people.find(p=>p.id===id)}),update(v:{state:string}){states.push(v.state);return this;},in:async()=>({})};}},
   stripe:{subscriptions:{retrieve:async()=>sub},invoices:{retrieve:async()=>invoice},
    invoicePayments:{async *list(){yield {amount_paid:199,payment:{payment_intent:"pi_friend"}};}},
    charges:{list:async()=>({data:[{customer:"cus_friend",paid:true,captured:true,amount_captured:199,currency:"usd",amount_refunded:refund}]})},
    customers:{retrieve:async()=>({livemode:false,metadata:{purpose:JOB_REPORT_PURPOSE,job_report_subscriber_id:"ref"}}),
      async *listBalanceTransactions(){yield {metadata:{report_reward:row.invoice},amount:-199,currency:"usd",id:"cb_1"};},
      createBalanceTransaction:async(id:string,args:{amount:number},opts:{idempotencyKey:string})=>{
        assert.equal(id,"cus_ref");assert.equal(args.amount,-199);assert.equal(opts.idempotencyKey,"report-reward:in_first");credits++;return {id:"cb_1"};
      }}}} as unknown as ReportContext;
 await issueReward(ctx,{...row,due_at:new Date(Date.now()+86400000).toISOString()});assert.equal(credits,0);
 sub.cancel_at_period_end=true;await issueReward(ctx,row);assert.equal(states.at(-1),"ineligible");
 sub.cancel_at_period_end=false;refund=199;await issueReward(ctx,row);assert.equal(states.at(-1),"ineligible");assert.equal(credits,0);
 refund=0;await issueReward(ctx,row);assert.equal(states.at(-1),"credited");
 await issueReward(ctx,{...row,state:"issuing"});assert.equal(credits,1);
});
test("first signup requires a card, seven free days and a recurring subscription",async()=>{
 const h=harness();Object.assign(h.subscriber,{subscription_created:0,stripe_subscription_id:null,status:"pending"});
 await startReportCheckout(h.ctx,h.subscriber.email);
 const {args}=h.calls.checkout[0];
 assert.equal(args.mode,"subscription");assert.equal(args.payment_method_collection,"always");
 assert.equal(args.subscription_data.trial_period_days,7);assert.deepEqual(args.payment_method_types,["card"]);
});
test("trial and fully credited months enable delivery, ordinary unpaid invoices cannot",async()=>{
 const h=harness();const end=Math.floor(Date.now()/1000)+7*86400;
 Object.assign(h.subscription,{status:"trialing",trial_end:end});
 Object.assign(h.subscription.latest_invoice,{amount_paid:0,subtotal:0});
 await syncReportSubscription(h.ctx,"sub_report");assert.equal(h.calls.sync[0].p_paid_until,new Date(end*1000).toISOString());
 Object.assign(h.subscription,{status:"active"});await syncReportSubscription(h.ctx,"sub_report");
 assert.equal(h.calls.sync[1].p_paid_until,null);
 Object.assign(h.subscription.latest_invoice,{subtotal:199,starting_balance:-199,amount_due:0});
 await syncReportSubscription(h.ctx,"sub_report");assert.ok(h.calls.sync[2].p_paid_until);
});
test("daily HTML and plain text expose only the share code in the public link",()=>{
 const h=harness(),code="K7M4TX";
 const mail=renderReportDelivery({...h.delivery,kind:"report"},code)!;
 for(const content of [mail.html,mail.text])assert.ok(content.includes("/promote/job-report?ref="+code));
 assert.ok(mail.html.indexOf(code)<mail.html.indexOf("EOD Technician"));
 assert.ok(mail.html.includes('href="mailto:?subject='));
 assert.ok(mail.html.includes('href="https://eod-hub.com/promote/job-report?ref='+code+'"'));
 assert.ok(mail.text.includes("Your code: K7M-4TX"));
 assert.ok(mail.text.indexOf(code)<mail.text.indexOf("EOD Technician"));
 const invite=decodeURIComponent(mail.html.match(/&amp;body=([^"]+)/)![1]);
 assert.ok(invite.includes("?ref="+code) && invite.includes("signup: K7M-4TX"));
 assert.doesNotMatch(invite,/unsubscribe|token=|manage\?/);
});
test("invalid referral input never starts checkout",async()=>{
 const h=harness();
 for(const value of ["K7M4TXX","not a code","---","I0LO12"]){
   assert.deepEqual(await startReportCheckout(h.ctx,h.subscriber.email,value),{invalidReferral:true});
 }
 assert.equal(h.calls.checkout.length,0);
});
test('delivery retries preserve row identity, avoid accepted duplicates, and suppress unpaid/blocked recipients',async()=>{
 const h=harness();let attempts=0;
 const send=async(row:ReportDelivery)=>{attempts++;assert.equal(row.id,h.delivery.id);return attempts===1?{error:'temporary timeout'}:{id:'email_fixture'};};
 await drainReportDeliveries(h.ctx,{subscriberId:h.subscriber.id,send});assert.equal(h.delivery.status,'pending');assert.ok(h.delivery.first_attempt_at);
 await drainReportDeliveries(h.ctx,{subscriberId:h.subscriber.id,send});assert.equal(h.delivery.status,'accepted');assert.equal(attempts,2);
 await drainReportDeliveries(h.ctx,{subscriberId:h.subscriber.id,send});assert.equal(attempts,2);
 const stopped=harness();stopped.subscriber.status='canceled';await drainReportDeliveries(stopped.ctx,{subscriberId:stopped.subscriber.id,send});assert.equal(stopped.delivery.status,'suppressed');assert.equal(attempts,2);
 const blocked=harness();blocked.delivery.recipient='someone@example.org';await drainReportDeliveries(blocked.ctx,{subscriberId:blocked.subscriber.id,send});assert.equal(attempts,2);
});
test('signed unsubscribe tokens reject modification; every email has the chosen contact',()=>{
 const h=harness();const token=reportToken(h.subscriber.id);assert.equal(readReportToken(token),h.subscriber.id);assert.equal(readReportToken(token+'x'),null);
 for(const kind of ['initial','welcome','manage']){const mail=renderReportDelivery({...h.delivery,kind,payload:{...h.delivery.payload,link:'https://example.org/manage'}} as ReportDelivery)!;assert.match(mail.text,/hello@eod-hub.com/);assert.match(mail.html,/hello@eod-hub.com/);}
});
test('checkout opens to everyone only when live public launch is explicitly enabled',()=>{
 delete process.env.JOB_REPORT_LIVE_TEST_ONLY;
 assert.equal(reportTestAllowed('someone@example.org',true),false);
 assert.equal(reportTestAllowed('TEST@example.org',true),true);
 process.env.JOB_REPORT_LIVE_TEST_ONLY='true';
 assert.equal(reportTestAllowed('someone@example.org',true),false);
 process.env.JOB_REPORT_LIVE_TEST_ONLY='false';
 assert.equal(reportTestAllowed('someone@example.org',true),true);
 assert.equal(reportTestAllowed('someone@example.org',false),false);
 process.env.JOB_REPORT_LIVE_TEST_ONLY='true';
});
