import {rankTasks,focusBoard,PROGRESS} from './focus.mjs';
import {createWorkspace} from './workspace.mjs';
import {renderReports} from './reports.mjs';
import {openImport} from './importer.mjs';
import {startReminders} from './reminders.mjs';
import {teamAccessPanel} from './team.mjs';
import {GST_RATES,STATES,gstBreakdown,rupeesInWords,validGstin,stateCode} from './gst.mjs';
const $ = id => document.getElementById(id);
const node = (tag,text,cls) => {
  const el=document.createElement(tag);
  if(text!==undefined) el.textContent=text;
  if(cls) el.className=cls;
  return el;
};
const funnels={
  'food-beverage':'Food & Beverage','beauty-personal-care':'Beauty & Personal Care',
  'fashion-retail':'Fashion & Retail','publishing-education':'Publishing & Education',
  'pet-care-lifestyle':'Pet Care & Lifestyle',triage:'Intake Review',
};
const stages=['New','Contacted','Replied','Meeting Booked','Qualified','Quote Sent','Negotiation','Won','Lost','On Hold'];
const quickNavigation={home:'Home',focus:'Focus',day:'Today',tasks:'Tasks & Follow-ups',calendar:'Calendar',ws:'Pages'};
const navigation={
  Workspace:{overview:'Overview',hub:'Business Hub',reports:'Reports',library:'Library'},
  Sales:{leads:'Leads',opportunities:'Opportunities',companies:'Accounts',contacts:'Contacts'},
  Communications:{emails:'Mail',meetings:'Meetings',calls:'Calls',notes:'Notes'},
  Delivery:{projects:'Projects',designs:'Design Studio',jobs:'Production',books:'Publishing'},
  Finance:{bills:'Bills & quotes',payments:'Payments',costs:'Expenses'},
  Administration:{rules:'Automations',team:'Team',settings:'Company settings'},
  Support:{cases:'Cases',articles:'Knowledge Base'},
};
const titles=Object.assign({},quickNavigation,...Object.values(navigation),{pages:'Pages',sheets:'Databases',db_rows:'Database rows',ws:'Pages'});
const label={leads:'Lead',companies:'Account',contacts:'Contact',tasks:'Task',notes:'Note',
  opportunities:'Opportunity',emails:'Email',meetings:'Meeting',calls:'Call',cases:'Case',articles:'Article'};
const choices={
  dealStage:['Qualified','Proposal','Negotiation','Won','Lost'],
  activityStatus:['Scheduled','Completed','Cancelled'],
  direction:['Outbound','Inbound'],
  folder:['Inbox','Drafts','Sent','Archive','Trash'],
  caseStatus:['Open','In progress','Resolved'],
  priority:['Low','Normal','High','Urgent'],
  articleStatus:['Draft','Published'],
};
const leadField=['lead_id','Related lead','leads'];
const activityFields=[
  ['title','Subject','text',true],leadField,['starts_at','Date and time (IST)','datetime-local',true],
  ['status','Status','activityStatus',true],['details','Details','textarea'],
];
const fields={
 leads:[['title','Enquiry','text',true],['company_id','Company','companies'],['contact_id','Point of contact','contacts'],['funnel','Industry funnel','funnels',true],['stage','Stage','stages',true],['owner','Handler'],['amount','Deal value','number'],['currency','Currency'],['source','Source'],['requirement','Requirement','textarea']],
 companies:[['name','Company name','text',true],['industry','Industry'],['city','City'],['country','Country'],['size','Company size'],['revenue','Annual revenue'],['funding','Latest funding'],['website','Website','url']],
 contacts:[['name','Contact name','text',true],['company_id','Company','companies'],['designation','Designation'],['email','Email','email'],['phone','Phone / WhatsApp','tel']],
 tasks:[['title','Follow-up','text',true],['lead_id','Lead','leads'],['due_on','Due date','date'],['done','Completed','checkbox']],
 opportunities:[['title','Opportunity','text',true],leadField,['stage','Stage','dealStage',true],
   ['amount','Deal value','number'],['currency','Currency'],['close_on','Expected close','date'],['details','Details','textarea']],
 emails:[['title','Subject','text',true],leadField,['sender','From','email'],['recipient','To','email'],
   ['folder','Folder','folder',true],['body','Message','textarea',true]],
 meetings:[...activityFields,['location','Location or link']],
 calls:[...activityFields,['direction','Direction','direction',true]],
 cases:[['title','Subject','text',true],leadField,['status','Status','caseStatus',true],
   ['priority','Priority','priority',true],['details','Details','textarea']],
 articles:[['title','Title','text',true],['category','Category'],['status','Status','articleStatus',true],
   ['body','Article','textarea',true]],
 notes:[['lead_id','Lead','leads',true],['body','Note','textarea',true]],
};
const isDemo=false;
const business={
  projects:['Project','Client|company_id|companies','Owner|owner','Deadline|due_on|date','Status|status|workStatus','Milestones and dependencies|body|textarea'],
  designs:['Design','Client|company_id|companies','Project|project_id|projects','Designer|owner','Approval|status|approval','Revision|revision','Artwork URL|asset|url','Brief and feedback|body|textarea'],
  jobs:['Production job','Client|company_id|companies','Project|project_id|projects','Vendor|vendor','Quantity|quantity|number','Delivery|due_on|date','Status|status|jobStatus','Tracking number|tracking','Print specifications|body|textarea'],
  books:['Book','Client|company_id|companies','Author|author','ISBN|isbn','Stage|status|bookStatus','Manuscript URL|asset|url','Royalty terms|body|textarea'],
  pages:['Page','Parent page|parent_id|pages','Client|company_id|companies','Page content|body|textarea','Reference URL|asset|url'],
  team:['Team member','Role|role','Industry|funnel|funnels','Work email|email|email','Attendance and review notes|body|textarea'],
  bills:['Document','Type|kind|billTypes|required','Client|company_id|companies|required','Issue date|issued|date|required','Due date|due_on|date','Description|body|textarea|required','Quantity|quantity|number|required','Unit rate (INR)|rate|number|required','Adjustments or terms|terms|textarea'],
  payments:['Receipt','Invoice|bill_id|bills|required','Received on|issued|date|required','Amount (INR)|amount|number|required','Method|method','Reference|reference'],
  costs:['Expense','Client|company_id|companies','Vendor|vendor','Date|issued|date|required','Amount (INR)|amount|number|required','Details|body|textarea'],
  rules:['Automation','Trigger|event|events|required','Task to create|action|text|required','Days after event|delay_days|number|required','Enabled|enabled|checkbox'],
};
Object.assign(choices,{
  workStatus:['Planned','In progress','Waiting for approval','Delivered'],
  approval:['Brief received','In design','Client review','Changes requested','Approved'],
  jobStatus:['Queued','Printing','Quality check','Dispatched','Delivered'],
  bookStatus:['Manuscript','Editing','Layout','Proof','Published'],
  billTypes:['Quotation','Invoice','Pro forma','Vendor bill'],
  events:['Lead won','Opportunity won','Project created','Design approved','Job dispatched','Project delivered'],
});
for(const [key,[name,...spec]] of Object.entries(business)){
  label[key]=name;
  fields[key]=[['title',key==='bills'?'Document number':name,'text',true],...spec.map(entry=>{
    const [caption,property,type='text',required]=entry.split('|');
    return [property,caption,type,Boolean(required)];
  })];
}
fields.designs.push(['approved_by','Client approver'],['artwork_sha256','Artwork SHA-256']);
fields.jobs.push(['proof_id','Approved artwork revision','approvedProofs']);
Object.assign(choices,{gstRates:GST_RATES,states:STATES.map(([,name])=>name),memberRoles:['owner','admin','member']});
// Company details used on invoices and quotes. Lives in crm_settings (one row), added by migration 001.
label.settings='Company details';
const settingsFields=[['legal_name','Legal name','text',true],['trade_name','Trade name'],['address','Registered address','textarea'],
  ['state','State','states',true],['gstin','GSTIN'],['pan','PAN'],['email','Billing email','email'],['phone','Phone','tel'],
  ['bank_name','Bank name'],['account_name','Account holder name'],['account_number','Account number'],['ifsc','IFSC'],['upi_id','UPI ID'],
  ['invoice_prefix','Invoice number prefix'],['quote_prefix','Quotation number prefix'],['default_gst_rate','Default GST %','gstRates'],
  ['default_sac','Default SAC code'],['invoice_terms','Default terms on invoices','textarea']];
// Fields that need migration 001. They are only shown once the database has them, so this screen works before and after it.
const schemaV2Fields={
  companies:[['gstin','GSTIN'],['state','State','states'],['billing_address','Billing address','textarea']],
  bills:[['gst_rate','GST %','gstRates'],['sac','SAC / HSN code'],['place_of_supply','Place of supply (if not the client\'s state)','states']],
  payments:[['tds','TDS deducted (INR)','number']],
};
let schemaV2=false;
const companySettings=()=>data.settings?.[0]||{};
const money=paise=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(paise/100);
const cents=value=>Math.round(Number(value)*100);
const taxable=bill=>Math.round(cents(bill.quantity)*cents(bill.rate)/100);
const total=bill=>{const value=taxable(bill);return value+Math.round(value*Number(bill.gst_rate||0)/100);};
const received=id=>data.payments.filter(item=>item.bill_id===id).reduce((sum,item)=>sum+cents(item.amount)+cents(item.tds||0),0);
const balance=bill=>total(bill)-received(bill.id);
function businessColumns(key){
  const columns=fields[key].filter(([,caption,type])=>!['textarea','url'].includes(type)).map(([property,caption,type])=>
    [caption,fields[type]?row=>lookup(type,row[property])?.name||lookup(type,row[property])?.title:property]);
  if(key==='jobs') columns.push(['Artwork revision',row=>lookup('designs',row.proof_id)?.revision]);
  if(key==='rules') columns.push(['Tasks created',row=>String(data.tasks.filter(task=>String(task.source_id||'').startsWith('rule:'+row.id+':')).length)]);
  if(key==='bills') columns.push(['Estimated cost',r=>r.line_items?money(r.line_items.reduce((sum,x)=>sum+Math.round(x.qty*cents(x.cost)),0)):'—']);
  if(key==='bills') columns.splice(3,0,['Total',row=>money(total(row))],['Due',row=>row.kind==='Invoice'?money(balance(row)):'—']);
  return columns;
}
function businessHome(container){
  const invoices=data.bills.filter(bill=>bill.kind==='Invoice');
  const billed=invoices.reduce((sum,bill)=>sum+total(bill),0);
  const paid=invoices.reduce((sum,bill)=>sum+received(bill.id),0);
  const costs=data.costs.reduce((sum,item)=>sum+cents(item.amount),0);
  const finance=node('section',undefined,'home-panel');
  finance.append(node('h2','Billing overview'));
  for(const [caption,value,key] of [['Invoiced',billed,'bills'],['Received',paid,'payments'],['Outstanding',billed-paid,'bills'],['Recorded expenses',costs,'costs'],['Receipts less expenses',paid-costs,'costs']]){
    const button=node('button',caption);
    button.append(node('span',money(value)));
    button.onclick=()=>setScreen(key);
    finance.append(button);
  }
  const queue=node('section',undefined,'home-panel');
  queue.append(node('h2','Delivery and approvals'));
  for(const key of ['projects','designs','jobs','books']){
    const pending=data[key].filter(row=>!['Approved','Published','Delivered'].includes(row.status));
    const button=node('button',titles[key]);
    button.append(node('span',pending.length+' open'));
    button.onclick=()=>setScreen(key);
    queue.append(button);
  }
  container.prepend(finance,queue);
}
function documentView(key,row){
  const bill=key==='payments'?lookup('bills',row.bill_id):row;
  if(!bill) return;
  const seller=companySettings();
  const client=lookup('companies',bill.company_id);
  const gst=gstBreakdown({gst_rate:bill.gst_rate,quantity:bill.quantity,rate:bill.rate,place_of_supply:bill.place_of_supply},seller.state||seller.gstin,client?.state||client?.gstin);
  const paper=node('article',undefined,'paper invoice');
  const head=node('header',undefined,'invoice-head');
  const from=node('div');
  from.append(node('h2',seller.legal_name||'Meridian Gray.'));
  if(seller.trade_name&&seller.trade_name!==seller.legal_name) from.append(node('p',seller.trade_name));
  for(const line of [seller.address,[seller.state,seller.gstin&&'GSTIN '+seller.gstin].filter(Boolean).join(' · '),seller.pan&&'PAN '+seller.pan,[seller.email,seller.phone].filter(Boolean).join(' · ')]) if(line) from.append(node('p',line,'small'));
  const docName=key==='payments'?'Payment receipt':bill.kind==='Invoice'?(seller.gstin&&Number(bill.gst_rate)>0?'Tax invoice':'Invoice'):bill.kind==='Pro forma'?'Pro forma invoice':bill.kind;
  const meta=node('div',undefined,'invoice-meta');
  meta.append(node('h3',docName),node('p',(key==='payments'?'Receipt ':'No. ')+row.title));
  meta.append(node('p','Date '+row.issued));
  if(key!=='payments'&&bill.due_on) meta.append(node('p',(bill.kind==='Quotation'?'Valid until ':'Due ')+bill.due_on));
  if(key!=='payments'&&gst.placeOfSupply) meta.append(node('p','Place of supply '+(STATES.find(([c])=>c===gst.placeOfSupply)?.[1]||'')+' ('+gst.placeOfSupply+')'));
  head.append(from,meta);
  paper.append(head);
  const to=node('section',undefined,'invoice-to');
  to.append(node('strong',key==='payments'?'Received from':'Bill to'),node('p',client?.name||'—'));
  for(const line of [client?.billing_address,[client?.city,client?.state,client?.country].filter(Boolean).join(', '),client?.gstin&&'GSTIN '+client.gstin]) if(line) to.append(node('p',line,'small'));
  paper.append(to);
  if(key==='payments'){
    const tds=cents(row.tds||0);
    paper.append(node('p','Against '+bill.kind.toLowerCase()+' '+bill.title+' dated '+bill.issued));
    paper.append(node('p',[row.method,row.reference].filter(Boolean).join(' · ')));
    paper.append(node('h2','Received '+money(cents(row.amount))));
    if(tds) paper.append(node('p','TDS deducted '+money(tds)+' · settled '+money(cents(row.amount)+tds)));
    paper.append(node('p',rupeesInWords(cents(row.amount)),'small'));
  }else{
    const table=node('table',undefined,'invoice-lines');
    const headRow=table.createTHead().insertRow();
    for(const name of ['#','Description','SAC/HSN','Qty','Rate','Amount']) headRow.append(node('th',name));
    const body=table.createTBody();
    const lines=bill.line_items?.length?bill.line_items:[{description:bill.body,qty:bill.quantity,rate:bill.rate}];
    lines.forEach((item,index)=>{
      const tr=body.insertRow();
      for(const value of [index+1,item.description,item.hsn||bill.sac||'',item.qty,money(cents(item.rate)),money(Math.round(Number(item.qty)*cents(item.rate)))]) tr.append(node('td',String(value??'')));
    });
    paper.append(table);
    if(bill.line_items?.length&&bill.body) paper.append(node('p',bill.body,'small'));
    const sums=node('dl',undefined,'invoice-totals');
    const add=(caption,value,cls)=>{const dt=node('dt',caption),dd=node('dd',money(value));if(cls){dt.className=cls;dd.className=cls;}sums.append(dt,dd);};
    add('Taxable value',gst.taxable);
    if(gst.rate>0){
      if(gst.inter) add('IGST @ '+gst.rate+'%',gst.igst);
      else{add('CGST @ '+gst.rate/2+'%',gst.cgst);add('SGST @ '+gst.rate/2+'%',gst.sgst);}
    }
    add('Total',total(bill),'grand');
    if(bill.kind==='Invoice'){add('Received',received(bill.id));add('Balance due',balance(bill),'grand');}
    paper.append(sums,node('p',rupeesInWords(total(bill)),'small'));
    if(gst.rate>0&&!gst.stateKnown) paper.append(node('p','Add your state in Company settings and the client\'s state or GSTIN so CGST/SGST or IGST is shown correctly.','warning'));
    if(bill.kind!=='Vendor bill'&&(seller.account_number||seller.upi_id)){
      const bank=node('section',undefined,'invoice-bank');
      bank.append(node('strong','Payment details'));
      for(const line of [seller.account_name&&'Account name '+seller.account_name,seller.bank_name&&'Bank '+seller.bank_name,seller.account_number&&'Account no. '+seller.account_number,seller.ifsc&&'IFSC '+seller.ifsc,seller.upi_id&&'UPI '+seller.upi_id]) if(line) bank.append(node('p',line,'small'));
      paper.append(bank);
    }
    if(bill.terms) paper.append(node('p',bill.terms,'small'));
  }
  const sign=node('p','For '+(seller.legal_name||'Meridian Gray')+'\n\n\nAuthorised signatory','signature');
  paper.append(sign);
  paper.append(node('small',isDemo?'Illustrative sample · Fictional transactions':'Computer generated document'));
  const print=node('button','Print saved copy');
  print.onclick=()=>window.print();
  $('related').hidden=false;
  $('related').append(paper,print);
  if(key==='bills'&&bill.source_quote_id){
    const quote=lookup('bills',bill.source_quote_id);
    if(quote) $('related').append(recordButton('bills',quote,'Source quote · '+quote.title));
  }
  if(key==='bills'&&bill.kind==='Quotation'){
    for(const invoice of data.bills.filter(item=>item.source_quote_id===bill.id)){
      $('related').append(recordButton('bills',invoice,'Linked invoice · '+invoice.title));
    }
    $('related').append(action('Open or create production job',async()=>{
      try{
        let job=data.jobs.find(x=>x.quote_id===bill.id);
        if(!job&&isDemo){
          const project={id:crypto.randomUUID(),quote_id:bill.id,company_id:bill.company_id,title:bill.title,status:'Planned'};
          data.projects.unshift(project);
          job={...project,id:crypto.randomUUID(),project_id:project.id,status:'Queued'};
          data.jobs.unshift(job);
        }else if(!job){
          const id=await supa('/rest/v1/rpc/crm_start_job',{method:'POST',body:{p_quote:bill.id}});
          await refresh();job=lookup('jobs',id);
        }
        $('record-dialog').close();edit('jobs',job);
      }catch(e){$('form-message').textContent=e.message;}
    }),action('Create invoice from quote',()=>{const {id,...copy}=bill;$('record-dialog').close();edit('bills',{...copy,source_quote_id:id,title:nextDocumentNumber('Invoice'),kind:'Invoice',issued:today(),due_on:null});}));
  }
  if(key==='bills'&&bill.kind==='Invoice'&&balance(bill)>0){
    const pay=node('button','Record payment');
    pay.onclick=()=>{$('record-dialog').close();edit('payments',{bill_id:bill.id,amount:balance(bill)/100});};
    $('related').append(pay);
  }
}
function nextDocumentNumber(kind){
  const settings=companySettings();
  const prefix={Invoice:settings.invoice_prefix||'MG-INV-',Quotation:settings.quote_prefix||'MG-Q-','Pro forma':'MG-PI-'}[kind];
  if(!prefix) return '';
  let highest=0;
  for(const bill of data.bills||[]){
    if(!String(bill.title||'').startsWith(prefix)) continue;
    const number=Number(String(bill.title).slice(prefix.length).replace(/\D.*$/,''));
    if(Number.isSafeInteger(number)&&number>highest) highest=number;
  }
  return prefix+String(highest+1).padStart(3,'0');
}
function validateBusiness(key,row,values){
  for(const name of ['gstin','pan','ifsc']) if(typeof values[name]==='string') values[name]=values[name].toUpperCase().replace(/\s+/g,'');
  if((key==='companies'||key==='settings')&&values.gstin){
    if(!validGstin(values.gstin)) throw Error('That GSTIN does not look right. Check the 15 characters.');
    const fromGstin=STATES.find(([code])=>code===values.gstin.slice(0,2))?.[1];
    if(!values.state) values.state=fromGstin;
    else if(fromGstin&&stateCode(values.state)!==values.gstin.slice(0,2)) throw Error('The GSTIN belongs to '+fromGstin+', not '+values.state+'.');
  }
  if(key==='settings'&&values.pan&&!/^[A-Z]{5}\d{4}[A-Z]$/.test(values.pan)) throw Error('PAN should look like ABCDE1234F.');
  if(key==='settings'&&values.ifsc&&!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(values.ifsc)) throw Error('IFSC should look like HDFC0001234.');
  if(key==='payments'&&values.tds!=null&&values.tds!==''&&!(Number(values.tds)>=0)) throw Error('TDS must be zero or more.');
  if(key==='bills'){
    if(!Number.isSafeInteger(total(values))||total(values)<=0) throw Error('Enter a positive document total.');
    if(data.bills.some(item=>item.title===values.title&&item.id!==row.id)) throw Error('Document number already exists.');
    if(received(row.id)&&(values.kind!=='Invoice'||values.company_id!==row.company_id||total(values)<received(row.id))) throw Error('Check the payments linked to this invoice.');
  }
  if(key==='payments'){
    const bill=lookup('bills',values.bill_id);
    const available=balance(bill)+(row.bill_id===bill.id?cents(row.amount):0);
    const available2=available+(row.bill_id===bill.id?cents(row.tds||0):0);
    if(bill.kind!=='Invoice'||cents(values.amount)<=0||cents(values.amount)+cents(values.tds||0)>available2) throw Error('Enter a positive amount within the outstanding balance.');
  }
  if(key==='pages'){
    let id=values.parent_id;
    const seen=new Set([row.id]);
    while(id){
      if(seen.has(id)) throw Error('Choose a parent outside this page tree.');
      seen.add(id);
      id=lookup('pages',id)?.parent_id;
    }
  }
}

let configuration,session;
const ws=createWorkspace({
  get isDemo(){return isDemo;},
  supa:(path,options)=>supa(path,options),
  getData:()=>data,
  lookup:(table,id)=>lookup(table,id),
  openRecord:(key,row)=>edit(key,row),
  today:()=>today(),
  message:text=>message(text),
  host:()=>$('records'),
  showWorkspace:()=>{stageFilter='';screen='ws';activeFilter='';$('search').value='';message();render();},
  owners:()=>[...new Set([...(data.team||[]).map(m=>m.title),...(data.tasks||[]).map(t=>t.owner),...(data.leads||[]).map(l=>l.owner)].filter(Boolean).map(o=>o.trim()))].sort(),
  crmSearch:q=>{
    const out=[];
    for(const [key,records] of Object.entries(data)){
      if(['updates','api_events','pages','db_rows','sheets','settings'].includes(key)||!Array.isArray(records)) continue;
      for(const row of records){
        const text=row.name||row.title||String(row.body||'').slice(0,80);
        if(!text||!Object.values(row).some(v=>String(v??'').toLowerCase().includes(q))) continue;
        out.push({label:text,kind:titles[key]||key,go:()=>edit(key,row)});
        if(out.length>=20) return out;
      }
    }
    return out;
  },
});
const livePages=()=>(data.pages||[]).filter(p=>!p.deleted_at);
let boardView=false;
let screen='home',activeFilter='',mailFolder='Inbox',calendarMode=(globalThis.innerWidth||1200)<760?'Day':'5 days',data={};
const message=(text='')=>$('message').textContent=text;
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'}).format(new Date());

const dateFor=day=>new Date(day+'T12:00:00Z');
function shiftDay(day,amount) {
  const date=dateFor(day);
  date.setUTCDate(date.getUTCDate()+amount);
  return date.toISOString().slice(0,10);
}
let calendarDay=today();
label.sheets='Database';
fields.sheets=[['title','Database name','text',true],['page_id','Linked page','pages']];
fields.pages.push(['journal_day','Daily note date','date']);
choices.taskPriority=['High','Medium','Low'];
choices.progress=[...PROGRESS];
choices.workStatus.push('Needs review');
fields.tasks.push(['priority','Priority','taskPriority',true],['progress','Open status','progress',true],
  ['owner','Owner'],['project_id','Project','projects'],['task_type','Task type'],
  ['source_id','Source ID'],['source_url','Source URL','url'],['notes','Notes','textarea'],
  ['pinned','Pin to Focus','checkbox'],['snoozed_until','Snooze until','date'],['estimate_minutes','Estimate (minutes)','number']);
fields.projects.push(['next_action','Next action']);
fields.pages.push(['meeting_id','Meeting','meetings']);
let taskTab='All tasks',libraryTab='Recent',meetingTab='Upcoming';
const taskStatus=row=>row.done?'Completed':row.progress||'To do';
const rankTask=row=>choices.taskPriority.indexOf(row.priority||'Medium');
const byDue=(a,b)=>(a.due_on||'9999').localeCompare(b.due_on||'9999');
function workQueue(items){
  return items.filter(row=>!row.done).sort((a,b)=>rankTask(a)-rankTask(b)||byDue(a,b));
}
function tabs(names,current,choose){
  for(const name of names){
    const button=action(name,()=>{choose(name);render();});
    button.setAttribute('aria-pressed',String(current===name));
    $('quick').append(button);
  }
}
function hubTable(key,items,columns){
  const wrap=node('div',undefined,'table-wrap queue-table'),table=node('table');
  const head=table.createTHead().insertRow();
  head.append(node('th','Name'));
  for(const [title] of columns) head.append(node('th',title));
  const body=table.createTBody();
  for(const row of items){
    const tr=body.insertRow();
    const kind=key||row.kindKey;
    tr.insertCell().append(recordButton(kind,row,row.title));
    for(const [title,field] of columns){
      const value=typeof field==='function'?field(row):row[field];
      const cell=tr.insertCell();
      if(['Priority','Status'].includes(title)){
        const chip=node('span',value||'—','chip');
        chip.dataset.value=value;cell.append(chip);
      }else cell.textContent=value||'—';
    }
  }
  wrap.append(table);
  if(!items.length) wrap.append(node('p','No matching records.','empty'));
  return wrap;
}
function renderHub(){
  const host=$('records');host.replaceChildren();
  function section(key,items,columns){
    const header=node('div',undefined,'queue-heading');
    header.append(node('h2',titles[key]+' · '+items.length),action('View all',()=>setScreen(key)),action('+ New',()=>edit(key)));
    host.append(header,hubTable(key,items,columns));
  }
  section('tasks',workQueue(data.tasks),[['Priority',r=>r.priority||'Medium'],['Status',taskStatus],['Owner','owner'],['Due','due_on']]);
  const next=new Map();
  for(const task of data.tasks.filter(t=>t.lead_id&&!t.done&&t.due_on).sort(byDue)){
    if(!next.has(task.lead_id)) next.set(task.lead_id,task.due_on);
  }
  section('leads',data.leads.filter(l=>!['Won','Lost'].includes(l.stage)),[['Requirement','requirement'],['Owner','owner'],['Next follow-up',r=>next.get(r.id)]]);
  section('projects',data.projects.filter(p=>p.status!=='Delivered'),[['Status','status'],['Next action','next_action'],['Owner','owner'],['Due','due_on']]);
}
function libraryRows(){
  const q=$('search').value.trim().toLowerCase();
  const latest=new Map();
  for(const entry of data.updates){
    const key=entry.entity+'-'+entry.record_id;
    if(!latest.has(key)||latest.get(key)<entry.created_at) latest.set(key,entry.created_at);
  }
  return ['pages','articles','rules'].flatMap(kindKey=>(kindKey==='pages'?livePages():data[kindKey]).map(row=>({
    ...row,kindKey,edited:latest.get(kindKey+'-'+row.id)||row.created_at||'',
    source:lookup('meetings',row.meeting_id)?.title||lookup('pages',row.parent_id||row.page_id)?.title||titles[kindKey]
  }))).filter(row=>{
    if(libraryTab==='Meeting notes'&&!row.meeting_id) return false;
    if(libraryTab==='Documents & SOPs'&&row.kindKey!=='articles') return false;
    if(libraryTab==='Databases'&&row.kindKey!=='sheets') return false;
    if(libraryTab==='Automations'&&row.kindKey!=='rules') return false;
    return [row.title,row.source,row.body].some(value=>String(value||'').toLowerCase().includes(q));
  }).sort((a,b)=>b.edited.localeCompare(a.edited));
}
function meetingNote(meeting){
  edit('pages',{meeting_id:meeting?.id,title:meeting?'Notes · '+meeting.title:'Meeting notes',
    journal_day:meeting?.starts_at.slice(0,10)||today(),body:'Attendees\n\nDecisions\n\nActions, owners and deadlines\n'});
}
function meetingList(){
  const host=$('records');
  if(meetingTab==='Meeting notes'){
    const q=$('search').value.toLowerCase();
    const notes=livePages().filter(page=>page.meeting_id&&[page.title,page.body,lookup('meetings',page.meeting_id)?.title].some(v=>v?.toLowerCase().includes(q)));
    host.replaceChildren(hubTable('pages',notes,[['Meeting',r=>lookup('meetings',r.meeting_id)?.title],['Date','journal_day']]));
    return;
  }
  const meetings=rows().sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
  const list=node('div',undefined,'meeting-list');
  for(const item of meetings){
    const line=node('div',undefined,'meeting-row');
    line.append(node('strong',item.starts_at.replace('T',' ').slice(0,16)+' IST'),recordButton('meetings',item,item.title),
      node('span',item.location||item.status),action('+ Meeting note',()=>meetingNote(item)));
    list.append(line);
  }
  if(!meetings.length) list.append(node('p','No matching meetings.','empty'));
  host.replaceChildren(list);
}

let selectedDay=today();
const indiaDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'});
const indiaTime=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'});
function action(caption,handler){
  const button=node('button',caption);
  button.type='button';
  button.onclick=handler;
  return button;
}
function logLocalUpdate(key,row,verb){
  data.updates.unshift({entity:key,record_id:row.id,title:row.name||row.title||label[key],verb,created_at:new Date().toISOString()});
}
async function toggleTask(task,box){
  box.disabled=true;
  try{
    if(isDemo){
      task.done=box.checked;
      logLocalUpdate('tasks',task,task.done?'Completed':'Reopened');
    }else{
      const changed=await supa('/rest/v1/crm_tasks?id=eq.'+encodeURIComponent(task.id),{method:'PATCH',body:{done:box.checked}});
      if(!changed?.length) throw Error('Task unavailable. Refresh the workspace.');
      Object.assign(task,changed[0]);
      logLocalUpdate('tasks',task,task.done?'Completed':'Reopened');
    }
    render();
  }catch(error){box.checked=task.done;message(error.message);}
  finally{box.disabled=false;}
}
function renderDay(){
  const controls=node('div',undefined,'calendar-controls');
  const date=node('input');
  date.type='date';date.value=selectedDay;date.setAttribute('aria-label','Select date');
  function go(day){if(day){selectedDay=day;renderDay();}}
  date.onchange=()=>go(date.value);
  controls.append(action('‹',()=>go(shiftDay(selectedDay,-1))),date,action('›',()=>go(shiftDay(selectedDay,1))),
    action('Today',()=>go(today())),node('h2',dateLabel(selectedDay,{weekday:'long',day:'numeric',month:'long'})),
    action('Day calendar',()=>{calendarDay=selectedDay;calendarMode='Day';setScreen('calendar');}));
  const grid=node('div',undefined,'home-grid daily');
  function panel(title){
    const item=node('section',undefined,'home-panel');
    item.append(node('h2',title));grid.append(item);return item;
  }
  const tasks=data.tasks.filter(task=>task.due_on===selectedDay);
  const todo=panel('To-do list · '+tasks.filter(task=>task.done).length+' of '+tasks.length+' done');
  function showTask(task){
    const line=node('div',undefined,'todo-line');
    const box=node('input');box.type='checkbox';box.checked=task.done;
    box.setAttribute('aria-label','Complete '+task.title);
    box.onchange=()=>toggleTask(task,box);
    line.append(box,recordButton('tasks',task,task.title));todo.append(line);
  }
  tasks.forEach(showTask);
  if(!tasks.length) todo.append(node('p','No tasks scheduled.','subtle'));
  if(selectedDay===today()){
    const missed=data.tasks.filter(task=>!task.done&&task.due_on&&task.due_on<selectedDay);
    if(missed.length) todo.append(node('h3','Overdue'));
    missed.forEach(showTask);
  }
  const agenda=panel('Schedule · IST');
  const events=scheduledItems().filter(item=>item.key!=='tasks'&&item.day===selectedDay).sort((a,b)=>a.time.localeCompare(b.time));
  for(const item of events) agenda.append(recordButton(item.key,item.row,item.time+' · '+item.row.title));
  if(!events.length) agenda.append(node('p','No calls or meetings scheduled.','subtle'));
  for(const key of ['meetings','calls']) agenda.append(action('+ '+label[key],()=>edit(key,{starts_at:selectedDay+'T10:00'})));
  const feed=panel('Workspace updates');
  const updates=data.updates.filter(item=>indiaDate.format(new Date(item.created_at))===selectedDay);
  for(const item of updates){
    const record=lookup(item.entity,item.record_id);
    const caption=indiaTime.format(new Date(item.created_at))+' · '+item.verb+' · '+(titles[item.entity]||item.entity)+' · '+item.title;
    feed.append(record?recordButton(item.entity,record,caption):node('p',caption));
  }
  if(!updates.length) feed.append(node('p','No recorded changes on this day.','subtle'));
  const journal=panel('Daily notes');
  for(const page of livePages().filter(row=>row.journal_day===selectedDay)) journal.append(recordButton('pages',page,page.title));
  journal.append(action('+ Daily update',()=>edit('pages',{journal_day:selectedDay,title:'Daily update · '+selectedDay,body:'Progress\n\nBlockers\n\nNext steps\n'})));
  if(!isDemo) controls.append(action('Refresh',async()=>{try{await refresh();render();}catch(e){message(e.message);}}));
  $('records').replaceChildren(controls,grid);
}

// ── Focus: Notion-Home style "what to do next" ─────────────────────────────
let focusOwner=(()=>{try{return localStorage.getItem('mg-focus-owner')||'';}catch{return '';}})();
async function patchTask(task,changes){
  if(isDemo){Object.assign(task,changes);logLocalUpdate('tasks',task,'Edited');render();return;}
  try{
    const changed=await supa('/rest/v1/crm_tasks?id=eq.'+encodeURIComponent(task.id),{method:'PATCH',body:changes});
    if(!changed?.length) throw Error('Task unavailable. Refresh the workspace.');
    Object.assign(task,changed[0]);logLocalUpdate('tasks',task,'Edited');render();
  }catch(error){message(error.message);}
}
async function quickTask(title){
  const row={title:title.slice(0,200),due_on:today(),priority:'Medium',progress:'To do',owner:focusOwner&&focusOwner!=='__unassigned'?focusOwner:null};
  if(isDemo){data.tasks.unshift({...row,id:crypto.randomUUID(),done:false,created_at:new Date().toISOString()});render();return;}
  try{const [saved]=await supa('/rest/v1/crm_tasks',{method:'POST',body:row});data.tasks.unshift(saved);logLocalUpdate('tasks',saved,'Created');render();message('Added to today.');}
  catch(error){message(error.message);}
}
function renderFocus(){
  const day=today();
  const ranked=rankTasks(data.tasks,day,{leads:data.leads,owner:focusOwner});
  const board=focusBoard(ranked);
  const hour=Number(new Intl.DateTimeFormat('en-GB',{hour:'numeric',hourCycle:'h23',timeZone:'Asia/Kolkata'}).format(new Date()));
  const owners=[...new Set([...data.team.map(m=>m.title),...data.tasks.map(t=>t.owner),...data.leads.map(l=>l.owner)].filter(Boolean).map(o=>o.trim()))].sort();

  const head=node('div',undefined,'focus-head');
  const greet=node('div');
  greet.append(node('h2',(hour<12?'Good morning':hour<17?'Good afternoon':'Good evening')+(focusOwner&&focusOwner!=='__unassigned'?', '+focusOwner:'')),
    node('p',dateLabel(day,{weekday:'long',day:'numeric',month:'long'})+' · '+board.focus.length+' to focus on','subtle'));
  const pick=node('select');pick.setAttribute('aria-label','Whose work');
  selectOptions(pick,[['','Everyone'],...owners.map(o=>[o,o]),['__unassigned','Unassigned']]);
  pick.value=focusOwner;
  pick.onchange=()=>{focusOwner=pick.value;try{localStorage.setItem('mg-focus-owner',focusOwner);}catch{}renderFocus();};
  const ownerLabel=node('label','Assigned to');
  ownerLabel.append(pick);head.append(greet,ownerLabel);

  const add=node('form',undefined,'focus-add');
  const input=node('input');input.placeholder='Add a task for today, press Enter';input.setAttribute('aria-label','Quick add task');input.maxLength=200;
  const taskLabel=node('label','Quick task');
  input.placeholder='Task name';
  taskLabel.append(input);
  const submit=node('button','Add task','primary');
  submit.type='submit';
  add.append(taskLabel,submit);
  add.onsubmit=async event=>{
    event.preventDefault();
    const title=input.value.trim();
    if(!title){input.focus();return;}
    submit.disabled=true;
    try{await quickTask(title);}finally{submit.disabled=false;}
  };

  const meetings=scheduledItems().filter(item=>item.key!=='tasks'&&item.day===day&&item.row.status==='Scheduled').sort((a,b)=>a.time.localeCompare(b.time));
  const quotes=data.leads.filter(l=>['Quote Sent','Negotiation'].includes(l.stage)&&(!focusOwner||focusOwner==='__unassigned'||(l.owner||'').trim().toLowerCase()===focusOwner.toLowerCase()));
  const unassigned=data.leads.filter(l=>!l.owner&&!['Won','Lost','On Hold'].includes(l.stage));
  const stats=node('div',undefined,'focus-stats');
  for(const [caption,count,tone] of [['Overdue',board.overdue.length,'alert'],['Today',board.today.length],['Waiting',board.waiting.length],
    ['Meetings',meetings.length],['Quotes out',quotes.length],['Unassigned leads',unassigned.length,unassigned.length?'alert':'']]){
    const item=node('article',undefined,tone&&count?'alert':'');item.append(node('strong',String(count)),node('span',caption));stats.append(item);
  }

  function taskLine(entry,{actions=true}={}){
    const {task,reasons}=entry;
    const line=node('div',undefined,'focus-line');
    const box=node('input');box.type='checkbox';box.checked=task.done;box.setAttribute('aria-label','Complete '+task.title);
    box.onchange=()=>toggleTask(task,box);
    const main=node('div',undefined,'focus-main');
    main.append(recordButton('tasks',task,task.title));
    const meta=node('div',undefined,'focus-meta');
    for(const r of reasons) meta.append(node('span',r,'chip'));
    const lead=lookup('leads',task.lead_id);
    if(lead) meta.append(node('span',lead.title,'subtle'));
    if(task.owner&&!focusOwner) meta.append(node('span',task.owner,'subtle'));
    main.append(meta);line.append(box,main);
    if(actions){
      const tools=node('div',undefined,'focus-tools');
      tools.append(action(task.pinned?'Unpin':'Pin',()=>patchTask(task,{pinned:!task.pinned})));
      if(task.due_on!==day) tools.append(action('Do today',()=>patchTask(task,{due_on:day,snoozed_until:null})));
      tools.append(action('Tomorrow',()=>patchTask(task,{snoozed_until:shiftDay(day,1),due_on:task.due_on&&task.due_on<shiftDay(day,1)?shiftDay(day,1):task.due_on,pinned:false})));
      line.append(tools);
    }
    return line;
  }
  const grid=node('div',undefined,'focus-grid');
  function panel(title,items,draw,empty,cls=''){
    const box=node('section',undefined,'home-panel '+cls);
    box.append(node('h2',title+(items.length?' · '+items.length:'')));
    items.forEach(item=>box.append(draw(item)));
    if(!items.length) box.append(node('p',empty,'subtle'));
    grid.append(box);return box;
  }
  panel('Focus now',board.focus,taskLine,'Nothing urgent. Pull something from Up next.','focus-now');
  panel('Overdue',board.overdue,e=>taskLine(e),'Nothing overdue.');
  panel('Schedule today · IST',meetings,item=>recordButton(item.key,item.row,item.time+' · '+item.row.title),'No calls or meetings today.');
  panel('Up next this week',board.week,e=>taskLine(e),'Nothing else due this week.');
  panel('Waiting / blocked',board.waiting,e=>taskLine(e,{actions:false}),'Nothing waiting on others.');
  panel('Quotes awaiting reply',quotes,l=>recordButton('leads',l,l.title+' · '+l.stage),'No open quotes.');
  panel('Unassigned leads',unassigned,lead=>{
    const line=node('div',undefined,'focus-line');
    line.append(recordButton('leads',lead,lead.title+' · '+(funnels[lead.funnel]||lead.funnel)));
    if(focusOwner&&focusOwner!=='__unassigned') line.append(action('Take it',async()=>{
      if(isDemo){lead.owner=focusOwner;logLocalUpdate('leads',lead,'Edited');render();return;}
      try{await supa('/rest/v1/crm_leads?id=eq.'+encodeURIComponent(lead.id),{method:'PATCH',body:{owner:focusOwner}});await refresh();render();}catch(e){message(e.message);}
    }));
    return line;
  },'Every open lead has an owner.');
  panel('Later and undated',board.later.slice(0,10),e=>taskLine(e),'No backlog.');
  if(board.snoozed.length) panel('Snoozed',board.snoozed,e=>taskLine(e,{actions:false}),'');
  const inbox=data.api_events||[];
  panel('From automations',inbox,ev=>node('p',indiaTime.format(new Date(ev.received_at))+' · '+ev.source+' · '+ev.type,'subtle'),'No automation events yet. Connect Activepieces to /api/events.');
  $('records').replaceChildren(head,add,stats,grid);
}
function sheetEditor(row){
  const area=node('div',undefined,'full sheet');
  const sheet=structuredClone(row.content||{columns:['Item','Owner','Status'],rows:[['','','']]});
  const wrap=node('div',undefined,'table-wrap');
  function draw(){
    const table=node('table');
    const head=table.createTHead().insertRow();
    function cell(line,values,index,caption){
      const input=node('input');
      input.value=values[index];
      input.setAttribute('aria-label',caption);
      input.oninput=()=>{values[index]=input.value;};
      line.insertCell().append(input);
    }
    sheet.columns.forEach((name,index)=>cell(head,sheet.columns,index,'Column '+(index+1)));
    const body=table.createTBody();
    sheet.rows.forEach((values,i)=>{
      const line=body.insertRow();
      values.forEach((value,j)=>cell(line,values,j,'Row '+(i+1)+' · '+sheet.columns[j]));
      line.insertCell().append(action('Remove row',()=>{sheet.rows.splice(i,1);draw();}));
    });
    wrap.replaceChildren(table);
  }
  draw();
  area.append(wrap,action('+ Row',()=>{sheet.rows.push(sheet.columns.map(()=>''));draw();}),
    action('+ Column',()=>{sheet.columns.push('Field '+(sheet.columns.length+1));sheet.rows.forEach(row=>row.push(''));draw();}));
  $('fields').append(area);
  return sheet;
}
function pagesView(){
  const grid=node('div',undefined,'home-grid');
  const tree=node('section',undefined,'home-panel');
  tree.append(node('h2','Pages and subpages'));
  const seen=new Set();
  function show(page,depth){
    if(seen.has(page.id)) return;
    seen.add(page.id);
    const line=node('div',undefined,'todo-line');
    line.style.paddingLeft=Math.min(depth,6)*14+'px';
    line.append(recordButton('pages',page,page.title),action('+ Subpage',()=>edit('pages',{parent_id:page.id})));
    tree.append(line);
    for(const child of data.pages.filter(item=>item.parent_id===page.id)) show(child,depth+1);
  }
  const pages=rows();
  for(const page of pages.filter(item=>!pages.some(parent=>parent.id===item.parent_id))) show(page,0);
  for(const page of pages) show(page,0);
  const tools=node('section',undefined,'home-panel');
  tools.append(node('h2','Start from a template'));
  for(const [title,body] of Object.entries({'Meeting notes':'Attendees\n\nDecisions\n\nOwners and deadlines','Creative brief':'Objective\n\nDeliverables\n\nSpecifications\n\nApproval','Daily update':'Progress\n\nBlockers\n\nNext steps'})){
    tools.append(action(title,()=>edit('pages',{title,body,journal_day:title==='Daily update'?selectedDay:null})));
  }
  tools.append(action('+ Database',()=>edit('sheets')));
  for(const sheet of data.sheets) tools.append(recordButton('sheets',sheet,sheet.title));
  grid.append(tree,tools);$('records').replaceChildren(grid);
}

const dateLabel=(day,options)=>new Intl.DateTimeFormat('en-IN',{...options,timeZone:'UTC'}).format(dateFor(day));

function scheduledItems() {
  return ['meetings','calls','tasks'].flatMap(key=>(data[key]??[])
    .filter(row=>row.status!=='Cancelled'&&(key!=='tasks'||row.due_on))
    .map(row=>({key,row,day:row.due_on??row.starts_at.slice(0,10),time:row.starts_at?.slice(11,16)??''})));
}
function recordButton(key,row,text) {
  if(key==='pages'||key==='db_rows'){
    const button=node('button',text);
    button.onclick=()=>key==='pages'?ws.openPage(row.id):ws.openRow(row);
    return button;
  }
  const button=node('button',text);
  button.onclick=()=>edit(key,row);
  return button;
}
// Notion Calendar-style CRM calendar: mini month, calendar toggles, time grid, now line, upcoming panel.
const CALS={meetings:{name:'Meetings',bar:'#224bd1',bg:'#edf2fc',ink:'#193ba7',minutes:60},calls:{name:'Calls',bar:'#1f8a5b',bg:'#e3f5ee',ink:'#166348',minutes:30},
  tasks:{name:'Tasks & follow-ups',bar:'#b7791f',bg:'#fff2d2',ink:'#805400'},db_rows:{name:'Page databases',bar:'#52617a',bg:'#eef1f6',ink:'#3a4a66'}};
let calHidden=new Set((()=>{try{return JSON.parse(localStorage.getItem('mg-cal-hidden')||'[]');}catch{return [];}})());
let calMini=null,calTimer=null,calScrolled=false;
const HOUR=48;
const minutesOf=stamp=>{const [h,m]=String(stamp).slice(11,16).split(':').map(Number);return (h||0)*60+(m||0);};
const hhmm=mins=>String(Math.floor(mins/60)).padStart(2,'0')+':'+String(mins%60).padStart(2,'0');
const clock=mins=>{const h=Math.floor(mins/60)%24,m=mins%60;return (h%12||12)+(m?':'+String(m).padStart(2,'0'):'')+(h<12?' AM':' PM');};
function calendarDays(){
  const count=calendarMode==='Week'?7:calendarMode==='5 days'?5:1;
  const monday=shiftDay(calendarDay,-((dateFor(calendarDay).getUTCDay()+6)%7));
  const first=count===1?calendarDay:monday;
  return Array.from({length:count},(_,i)=>shiftDay(first,i));
}
function allDayItems(day){
  const out=[];
  if(!calHidden.has('tasks')) for(const t of data.tasks||[]) if(!t.done&&t.due_on===day) out.push({key:'tasks',row:t,title:t.title});
  if(!calHidden.has('db_rows')) for(const p of (data.pages||[]).filter(p=>p.kind==='database'&&!p.deleted_at)){
    const prop=(p.db?.props||[]).find(x=>x.type==='date'); if(!prop) continue;
    for(const r of (data.db_rows||[]).filter(r=>r.db_id===p.id&&!r.deleted_at&&String(r.props?.[prop.id]||'').slice(0,10)===day)) out.push({key:'db_rows',row:r,title:r.title||'Untitled'});
  }
  return out;
}
function timedItems(day){
  const out=[];
  for(const key of ['meetings','calls']){
    if(calHidden.has(key)) continue;
    for(const row of data[key]||[]) if(row.status!=='Cancelled'&&String(row.starts_at).slice(0,10)===day){
      const s=minutesOf(row.starts_at);out.push({key,row,start:s,end:Math.min(24*60,s+CALS[key].minutes)});
    }
  }
  out.sort((a,b)=>a.start-b.start||b.end-a.end);
  // lanes for overlaps
  let cluster=[],clusterEnd=-1;
  const close=()=>{const lanes=Math.max(...cluster.map(e=>e.lane+1));cluster.forEach(e=>e.lanes=lanes);cluster=[];};
  for(const e of out){
    if(e.start>=clusterEnd&&cluster.length) close();
    const used=new Set(cluster.filter(c=>c.end>e.start).map(c=>c.lane));
    let lane=0;while(used.has(lane)) lane++;
    e.lane=lane;cluster.push(e);clusterEnd=Math.max(clusterEnd,e.end);
  }
  if(cluster.length) close();
  return out;
}
async function moveEvent(key,row,starts){
  if(row.starts_at===starts) return;
  if(isDemo){row.starts_at=starts;logLocalUpdate(key,row,'Edited');renderCalendar();return;}
  try{
    const changed=await supa('/rest/v1/crm_'+key+'?id=eq.'+encodeURIComponent(row.id),{method:'PATCH',body:{starts_at:starts}});
    if(!changed?.length) throw Error('That event is no longer available.');
    await refresh();renderCalendar();
  }catch(e){message(e.message);}
}
function renderCalendar() {
  clearInterval(calTimer);
  const days=calendarDays(),now=today();
  const nowMins=(()=>{const [h,m]=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Kolkata'}).format(new Date()).split(':').map(Number);return h*60+m;})();
  const root=node('div',undefined,'ncal');
  // ── left: mini month + calendars
  const left=node('aside',undefined,'ncal-left');
  calMini=calMini||calendarDay.slice(0,7);
  const [my,mm]=calMini.split('-').map(Number);
  const miniHead=node('div',undefined,'ncal-mini-h');
  miniHead.append(node('b',new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(my,mm-1,15)))),
    action('‹',()=>{calMini=new Date(Date.UTC(my,mm-2,1)).toISOString().slice(0,7);renderCalendar();}),action('›',()=>{calMini=new Date(Date.UTC(my,mm,1)).toISOString().slice(0,7);renderCalendar();}));
  miniHead.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-label',i?'Next month':'Previous month'));
  const mini=node('div',undefined,'ncal-mini');
  for(const d of ['Mo','Tu','We','Th','Fr','Sa','Su']) mini.append(node('span',d,'dow'));
  const firstDay=new Date(Date.UTC(my,mm-1,1)),lead=(firstDay.getUTCDay()+6)%7;
  for(let i=0;i<42;i++){
    const d=new Date(Date.UTC(my,mm-1,1-lead+i)).toISOString().slice(0,10);
    const b=action(String(Number(d.slice(8))),()=>{calendarDay=d;calMini=d.slice(0,7);renderCalendar();});
    b.className=[d.slice(0,7)!==calMini?'out':'',days.includes(d)?'inrange':'',d===now?'today':'',d===calendarDay?'sel':''].join(' ');
    b.setAttribute('aria-label',dateLabel(d,{weekday:'long',day:'numeric',month:'long'}));
    if(allDayItems(d).length||timedItems(d).length) b.classList.add('has');
    mini.append(b);
  }
  const cals=node('div',undefined,'ncal-cals');
  cals.append(node('h3','Business Hub'));
  for(const [key,c] of Object.entries(CALS)){
    const lab=node('label',undefined,'ncal-cal');
    const box=node('input');box.type='checkbox';box.checked=!calHidden.has(key);box.style.setProperty('--c',c.bar);
    box.onchange=()=>{box.checked?calHidden.delete(key):calHidden.add(key);try{localStorage.setItem('mg-cal-hidden',JSON.stringify([...calHidden]));}catch{}renderCalendar();};
    lab.append(box,node('span',c.name));cals.append(lab);
  }
  left.append(miniHead,mini,cals);
  // ── centre
  const centre=node('section',undefined,'ncal-main');
  const head=node('div',undefined,'ncal-head');
  const monthName=new Intl.DateTimeFormat('en-IN',{month:'long',timeZone:'UTC'}).format(dateFor(days[0]));
  const lastMonth=new Intl.DateTimeFormat('en-IN',{month:'long',timeZone:'UTC'}).format(dateFor(days.at(-1)));
  const h1=node('h2',monthName===lastMonth?monthName:monthName+' – '+lastMonth);
  h1.append(node('small',' '+days[0].slice(0,4)));
  const range=node('select');range.setAttribute('aria-label','Days shown');
  selectOptions(range,[['Day','Day'],['5 days','5 days'],['Week','Week']]);range.value=calendarMode;
  range.onchange=()=>{calendarMode=range.value;renderCalendar();};
  const step=calendarMode==='Week'?7:calendarMode==='5 days'?7:1;
  const prev=action('‹',()=>{calendarDay=shiftDay(calendarDay,-step);calMini=calendarDay.slice(0,7);renderCalendar();});prev.setAttribute('aria-label','Previous');
  const next=action('›',()=>{calendarDay=shiftDay(calendarDay,step);calMini=calendarDay.slice(0,7);renderCalendar();});next.setAttribute('aria-label','Next');
  head.append(h1,node('span',undefined,'grow'),range,action('Today',()=>{calendarDay=now;calMini=now.slice(0,7);renderCalendar();}),prev,next);
  const cols=`56px repeat(${days.length},minmax(${days.length>1?110:200}px,1fr))`;
  const dayRow=node('div',undefined,'ncal-days');dayRow.style.gridTemplateColumns=cols;
  dayRow.append(node('span','IST','tz'));
  for(const d of days){
    const cell=node('div',undefined,'ncal-dh'+(d===now?' today':''));
    cell.append(node('span',dateLabel(d,{weekday:'short',timeZone:'UTC'})),node('b',String(Number(d.slice(8)))));
    dayRow.append(cell);
  }
  const allRow=node('div',undefined,'ncal-all');allRow.style.gridTemplateColumns=cols;
  allRow.append(node('span','All-day','tz'));
  for(const d of days){
    const cell=node('div',undefined,'ncal-allcell');
    for(const it of allDayItems(d)){
      const c=CALS[it.key],b=recordButton(it.key,it.row,it.title);
      b.className='ncal-chip'+(it.key==='tasks'&&d<now?' late':'');b.style.cssText=`--bg:${c.bg};--ink:${c.ink};--bar:${c.bar}`;
      cell.append(b);
    }
    allRow.append(cell);
  }
  const scroller=node('div',undefined,'ncal-scroll');
  const grid=node('div',undefined,'ncal-grid');grid.style.gridTemplateColumns=cols;grid.style.height=24*HOUR+'px';
  const gutter=node('div',undefined,'ncal-gutter');
  const showNow=calendarDays().includes(today());
  for(let hr=1;hr<24;hr++){if(showNow&&Math.abs(hr*60-nowMins)<22) continue;const t=node('span',clock(hr*60));t.style.top=hr*HOUR+'px';gutter.append(t);}
  grid.append(gutter);
  for(const d of days){
    const col=node('div',undefined,'ncal-col'+(d===now?' today':''));col.dataset.day=d;
    col.addEventListener('click',e=>{
      if(e.target!==col) return;
      const mins=Math.max(0,Math.min(23*60+30,Math.floor((e.offsetY/HOUR)*2)*30));
      edit('meetings',{starts_at:d+'T'+hhmm(mins)});
    });
    col.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('text/x-cal')){e.preventDefault();}});
    col.addEventListener('drop',e=>{
      const raw=e.dataTransfer.getData('text/x-cal');if(!raw) return;e.preventDefault();
      const {key,id,grab}=JSON.parse(raw);const row=lookup(key,id);if(!row) return;
      const y=e.clientY-col.getBoundingClientRect().top-grab;
      const mins=Math.max(0,Math.min(23*60+45,Math.round((y/HOUR)*4)*15));
      moveEvent(key,row,d+'T'+hhmm(mins));
    });
    for(const ev of timedItems(d)){
      const c=CALS[ev.key];
      const b=recordButton(ev.key,ev.row,'');
      b.className='ncal-ev'+(ev.end-ev.start<=30?' short':'')+(ev.row.status==='Completed'?' done':'');
      b.style.cssText=`top:${ev.start/60*HOUR+1}px;height:${Math.max(20,(ev.end-ev.start)/60*HOUR-2)}px;left:calc(${ev.lane/ev.lanes*100}% + 2px);width:calc(${100/ev.lanes}% - 4px);--bg:${c.bg};--ink:${c.ink};--bar:${c.bar}`;
      b.append(node('b',ev.row.title),node('span',clock(ev.start)+(ev.end-ev.start>30?' – '+clock(ev.end):'')));
      b.draggable=true;
      b.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/x-cal',JSON.stringify({key:ev.key,id:ev.row.id,grab:e.clientY-b.getBoundingClientRect().top}));});
      col.append(b);
    }
    if(d===now){const line=node('div',undefined,'ncal-now');line.style.top=nowMins/60*HOUR+'px';col.append(line);}
    grid.append(col);
  }
  if(days.includes(now)){const t=node('span',clock(nowMins),'ncal-nowlabel');t.style.top=nowMins/60*HOUR+'px';gutter.append(t);}
  scroller.append(grid);
  centre.append(head,node('div',undefined,'ncal-sticky'),scroller);
  centre.querySelector('.ncal-sticky').append(dayRow,allRow);
  // ── right: upcoming + shortcuts
  const right=node('aside',undefined,'ncal-right');
  const upcoming=['meetings','calls'].flatMap(key=>(data[key]||[]).filter(r=>r.status==='Scheduled'&&(String(r.starts_at).slice(0,10)>now||(String(r.starts_at).slice(0,10)===now&&minutesOf(r.starts_at)>=nowMins))).map(row=>({key,row})))
    .sort((a,b)=>String(a.row.starts_at).localeCompare(String(b.row.starts_at))).slice(0,6);
  right.append(node('h3',upcoming.length?'Upcoming':'No upcoming meetings'));
  for(const {key,row} of upcoming){
    const b=recordButton(key,row,'');b.className='ncal-up';b.style.setProperty('--bar',CALS[key].bar);
    const d=String(row.starts_at).slice(0,10);
    b.append(node('b',row.title),node('span',(d===now?'Today':dateLabel(d,{weekday:'short',day:'numeric',month:'short'}))+' · '+clock(minutesOf(row.starts_at))+(row.location?' · '+row.location:'')));
    right.append(b);
  }
  right.append(action('+ New meeting',()=>edit('meetings',{starts_at:calendarDay+'T10:00'})));
  const keys=node('div',undefined,'ncal-keys');
  keys.append(node('h3','Useful shortcuts'));
  for(const [k,v] of [['Search','Ctrl K'],['Go to today','T'],['Previous / next','← →'],['Day view','D'],['5 days','F'],['Week','W']]){const r=node('div');r.append(node('span',k),node('kbd',v));keys.append(r);}
  right.append(keys);
  root.append(left,centre,right);
  $('records').replaceChildren(root);
  scroller.scrollTop=Math.max(0,(days.includes(now)&&nowMins>=7*60&&nowMins<=21*60?nowMins/60-1.5:7.5)*HOUR);
  calTimer=setInterval(()=>{if(screen==='calendar'&&!document.querySelector('dialog[open]')) renderCalendar();else clearInterval(calTimer);},60000);
}
document.addEventListener('keydown',e=>{
  if(screen!=='calendar'||e.metaKey||e.ctrlKey||e.altKey||e.target.closest?.('input,select,textarea,[contenteditable],dialog')) return;
  const k=e.key.toLowerCase();
  const step=calendarMode==='Day'?1:7;
  if(k==='t'){calendarDay=today();calMini=null;renderCalendar();}
  else if(k==='arrowleft'){calendarDay=shiftDay(calendarDay,-step);calMini=calendarDay.slice(0,7);renderCalendar();}
  else if(k==='arrowright'){calendarDay=shiftDay(calendarDay,step);calMini=calendarDay.slice(0,7);renderCalendar();}
  else if(k==='d'){calendarMode='Day';renderCalendar();}
  else if(k==='f'){calendarMode='5 days';renderCalendar();}
  else if(k==='w'){calendarMode='Week';renderCalendar();}
  else return;
  e.preventDefault();
});
function renderSettings(){
  const host=$('records');host.replaceChildren();
  if(!schemaV2){
    host.append(node('p','Company details, GST invoices and TDS need the database update in migrations/001_gst_team_automations.sql. Once it is applied, this screen fills in.','empty'));
    return;
  }
  const s=companySettings();
  const card=node('section',undefined,'home-panel settings-card');
  card.append(node('h2',s.legal_name||'Add your company details'));
  const rows=[['Trade name',s.trade_name],['Address',s.address],['State',s.state],['GSTIN',s.gstin],['PAN',s.pan],['Billing email',s.email],['Phone',s.phone],
    ['Bank',[s.bank_name,s.account_name].filter(Boolean).join(' · ')],['Account',s.account_number?'•••• '+String(s.account_number).slice(-4):''],['IFSC',s.ifsc],['UPI',s.upi_id],
    ['Invoice prefix',s.invoice_prefix],['Quotation prefix',s.quote_prefix],['Default GST',s.default_gst_rate!=null&&s.default_gst_rate!==''?s.default_gst_rate+'%':''],['Default SAC',s.default_sac]];
  const list=node('dl',undefined,'settings-list');
  for(const [caption,value] of rows){list.append(node('dt',caption),node('dd',value||'—'));}
  card.append(list);
  const missing=[!s.legal_name&&'legal name',!s.state&&'state',!s.gstin&&'GSTIN',!s.account_number&&!s.upi_id&&'bank or UPI details'].filter(Boolean);
  if(missing.length) card.append(node('p','Invoices still need: '+missing.join(', ')+'.','subtle'));
  host.append(card);
}
function renderOverview() {
  const overview=node('div',undefined,'home-grid');
  const pipeline=node('section',undefined,'home-panel');
  pipeline.append(node('h2','Industry pipelines'));
  for(const [key,title] of Object.entries(funnels)) {
    const count=data.leads.filter(lead=>lead.funnel===key).length;
    const button=node('button',title);
    button.append(node('span',String(count)));
    button.onclick=()=>openFunnel(key);
    pipeline.append(button);
  }
  const schedule=node('section',undefined,'home-panel');
  schedule.append(node('h2','Upcoming activity'));
  const events=scheduledItems().filter(item=>item.day>=today()&&!item.row.done&&item.row.status!=='Completed')
    .sort((a,b)=>(a.day+a.time).localeCompare(b.day+b.time)).slice(0,6);
  for(const {key,row,day} of events) {
    const button=recordButton(key,row,row.title);
    button.append(node('span',dateLabel(day,{day:'numeric',month:'short'})));
    schedule.append(button);
  }
  if(!events.length) schedule.append(node('p','No upcoming activity.','empty'));
  const work=node('section',undefined,'home-panel');
  work.append(node('h2','Open work'));
  for(const [key,records] of [
    ['opportunities',data.opportunities.filter(item=>!['Won','Lost'].includes(item.stage))],
    ['cases',data.cases.filter(item=>item.status!=='Resolved')],
    ['tasks',data.tasks.filter(item=>!item.done)],
  ]) {
    const button=node('button',titles[key]);
    button.append(node('span',String(records.length)));
    button.onclick=()=>setScreen(key);
    work.append(button);
  }
  const activity=node('section',undefined,'home-panel');
  activity.append(node('h2','Recent leads'));
  for(const lead of data.leads.slice(0,4)) {
    const button=recordButton('leads',lead,lookup('companies',lead.company_id)?.name||lead.title);
    button.append(node('span',lead.stage));
    activity.append(button);
  }
  if(!data.leads.length) activity.append(node('p','No leads yet.','empty'));
  overview.append(pipeline,schedule,work,activity);
  businessHome(overview);
  $('records').replaceChildren(overview);
}

const setupSteps=[
  {id:'start',title:'Choose how to start',description:'Decide whether to bring your existing records over or start with a clean pipeline.',
    instructions:['Moving from another CRM? Export a small CSV sample of companies, contacts, or deals first.','Starting fresh? Open Accounts and add the first company you want to track.'],
    link:'Open Accounts',screen:'companies'},
  {id:'data',title:'Prepare your CRM data',description:'Review what belongs in Accounts, Contacts, Leads, and Opportunities.',
    instructions:['Group contact and company information by account. Review duplicate names, incomplete emails, and missing owners.','The current prospect CSV importer runs from the deployment package. A sample can be validated before importing.'],
    link:'Open Leads',screen:'leads'},
  {id:'mail',title:'Review mailbox setup',description:'Choose the business mailbox you want to use for client conversations.',
    instructions:['Use the Mail screen to log an email or save a draft against a lead.','Titan sync uses the deployment script and requires configuration. Gmail connection is a planned integration.'],
    link:'Open Mail',screen:'emails'},
  {id:'pipeline',title:'Review your sales pipeline',description:'Check the industry funnels and decide who owns the next action.',
    instructions:['Open Leads and use the Industry and Stage filters to review the available views.','Assign an owner and create a dated follow-up on an active lead.'],
    link:'Review Leads',screen:'leads'},
  {id:'followup',title:'Plan your first follow-up',description:'Give one customer conversation a clear next step and due date.',
    instructions:['Open Tasks and add a follow-up linked to the lead.','Use Focus to review due, overdue, and upcoming work.'],
    link:'Open Tasks',screen:'tasks'},
  {id:'delivery',title:'Review the quote-to-job handoff',description:'See where quotes, production jobs, and proof approvals fit.',
    instructions:['Open a saved quotation to review its line items and the linked production action.','Review the artwork and client approval requirements before a job moves into printing.'],
    link:'Open Bills & quotes',screen:'bills'},
];
let selectedSetupStep;
const setupProgressByAccount=new Map();
function setupProgress(){
  const account=isDemo?'preview':configuration.url+':'+session.user.id;
  const key='mg-setup-v1:'+account;
  if(!setupProgressByAccount.has(key)){
    let saved;
    try{saved=JSON.parse(localStorage.getItem(key)||'null');}catch{}
    setupProgressByAccount.set(key,{
      completed:new Set(Array.isArray(saved?.completed)?saved.completed:[]),
      route:['import','fresh'].includes(saved?.route)?saved.route:null,
    });
  }
  return {key,state:setupProgressByAccount.get(key)};
}
function saveSetupProgress(key,state){
  try{
    localStorage.setItem(key,JSON.stringify({completed:[...state.completed],route:state.route}));
  }catch{}
}
function renderHome(){
  const {key,state:setup}=setupProgress();
  const {completed}=setup;
  const count=setupSteps.filter(step=>completed.has(step.id)).length;
  const current=setupSteps.find(step=>step.id===selectedSetupStep)
    ||setupSteps.find(step=>!completed.has(step.id))||setupSteps.at(-1);
  const home=node('div',undefined,'setup-home');
  const guide=node('section',undefined,'setup-guide');
  const header=node('header',undefined,'setup-header');
  header.append(node('h2','Set up your workspace'),node('p','Work through the checklist at your own pace.','subtle'));
  const state=node('div',undefined,'setup-progress');
  const progress=node('progress');progress.max=setupSteps.length;progress.value=count;
  progress.setAttribute('aria-label','Workspace setup progress');
  const progressLabel=node('span',count+' of '+setupSteps.length+' complete');
  progressLabel.setAttribute('role','status');
  state.append(progress,progressLabel);
  header.append(state);
  const list=node('ol',undefined,'setup-steps');
  for(const [index,step] of setupSteps.entries()){
    const item=node('li'),button=action(undefined,()=>{
      selectedSetupStep=step.id;
      renderHome();
      document.getElementById('setup-detail-title')?.focus();
    });
    if(step===current) button.setAttribute('aria-current','step');
    const marker=node('span',completed.has(step.id)?'✓':String(index+1),'setup-marker');
    marker.setAttribute('aria-hidden','true');
    if(completed.has(step.id)) marker.classList.add('is-complete');
    const name=node('span',undefined,'setup-step-name');
    name.append(node('strong',step.title),node('small',step.description));
    button.append(marker,name);
    if(completed.has(step.id)) button.append(node('span','Complete','setup-complete-label'));
    item.append(button);list.append(item);
  }
  guide.append(header,list);
  const details=node('aside',undefined,'setup-details');
  details.setAttribute('aria-labelledby','setup-detail-title');
  const title=node('h2',current.title);title.id='setup-detail-title';title.tabIndex=-1;
  details.append(node('p','Workspace guide','subtle'),title);
  const instructions=node('ul');
  let guidance=current.instructions;
  if(current.id==='start'){
    const options=node('div',undefined,'setup-options');
    options.setAttribute('role','group');
    options.setAttribute('aria-label','How to start');
    for(const [route,caption] of [['import','Import existing records'],['fresh','Start fresh']]){
      const choose=action(caption,()=>{
        setup.route=route;saveSetupProgress(key,setup);
        renderHome();document.getElementById('setup-detail-title')?.focus();
      });
      choose.setAttribute('aria-pressed',String(setup.route===route));
      options.append(choose);
    }
    details.append(options);
    if(setup.route==='import') guidance=['Export a small CSV sample from your current CRM. Review the next checklist step before importing.'];
    if(setup.route==='fresh') guidance=['Add one company in Accounts, then add a contact and a lead for the next conversation.'];
  }
  for(const instruction of guidance) instructions.append(node('li',instruction));
  details.append(instructions);
  const controls=node('div',undefined,'setup-actions');
  const open=action(current.link,()=>setScreen(current.screen));
  open.className='primary';
  const toggle=action(completed.has(current.id)?'Mark incomplete':'Mark complete',()=>{
    if(completed.has(current.id)){
      completed.delete(current.id);
      selectedSetupStep=current.id;
    }else{
      completed.add(current.id);
      selectedSetupStep=undefined;
    }
    saveSetupProgress(key,setup);
    renderHome();
    document.getElementById('setup-detail-title')?.focus();
  });
  controls.append(open,toggle);
  details.append(controls);
  const footer=node('nav',undefined,'setup-footer');
  footer.setAttribute('aria-label','Workspace shortcuts');
  footer.append(action('Open Focus',()=>setScreen('focus')),action('Open Pages',()=>setScreen('ws')),action('View workspace overview',()=>setScreen('overview')));
  home.append(guide,details,footer);
  $('records').replaceChildren(home);
}

let refreshing=null;
async function renewSession(){
  // Supabase access tokens last about an hour. Swap the refresh token for a new pair
  // instead of throwing the person back to the sign-in screen mid-task.
  if(!session?.refresh_token) return false;
  refreshing??=(async()=>{
    try{
      const res=await fetch(configuration.url.replace(/\/$/,'')+'/auth/v1/token?grant_type=refresh_token',{method:'POST',
        headers:{apikey:configuration.key,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:session.refresh_token}),cache:'no-store'});
      if(!res.ok) return false;
      const next=await res.json();
      if(!next?.access_token) return false;
      session=next;sessionStorage.setItem('mg-session',JSON.stringify(session));
      return true;
    }catch{return false;}
    finally{setTimeout(()=>{refreshing=null;},0);}
  })();
  return refreshing;
}
async function supa(path,{method='GET',body,token=session?.access_token,range}={},retried=false) {
  if(token&&token===session?.access_token&&session.expires_at&&session.expires_at*1000-Date.now()<60000&&!path.startsWith('/auth')){
    if(await renewSession()) token=session.access_token;
  }
  const headers={apikey:configuration.key,'Content-Type':'application/json'};
  if(token) headers.Authorization='Bearer '+token;
  if(method==='POST'||method==='PATCH') headers.Prefer='return=representation';
  if(range) headers.Range=range;
  const res=await fetch(configuration.url.replace(/\/$/,'')+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
  const result=await res.json().catch(()=>null);
  if(!res.ok) {
    if(res.status===401 && token && !retried && !path.startsWith('/auth') && await renewSession()) return supa(path,{method,body,token:session.access_token,range},true);
    if(res.status===401 && token) showLogin('Your session expired. Sign in again.');
    throw new Error(path.startsWith('/auth')?'Sign-in failed. Check your email and password.':res.status===403?'Your account does not have access.':'Could not complete the database request.');
  }
  return result;
}
function showLogin(text='') {
  session=undefined;
  screen='home';selectedSetupStep=undefined;
  data={};
  sessionStorage.removeItem('mg-session');
  $('workspace').hidden=true;
  $('records').replaceChildren();
  $('related').replaceChildren();
  $('fields').replaceChildren();
  $('account').textContent='';
  if($('record-dialog').open) $('record-dialog').close();
  $('login').hidden=false;
  $('login-message').textContent=text;
}
async function enter() {
  const membership=await supa('/rest/v1/crm_members?select=user_id&limit=1');
  if(!membership.length) {showLogin('This account is outside the Meridian Gray workspace.');return;}
  await refresh();
  sessionStorage.setItem('mg-session',JSON.stringify(session));
  $('account').textContent=session.user.email;
  $('sign-in').reset();
  $('login').hidden=true;
  $('workspace').hidden=false;
  render();
  reminders??=startReminders({$,node,getData:()=>data,today:()=>today(),onOpen:item=>{
    if(item.key==='tasks'){taskTab='Due today and overdue';setScreen('tasks');}
    else edit(item.key,item.row);
  }});
}
let reminders;
async function refresh() {
  const entries=await Promise.all([...Object.keys(fields).filter(key=>key!=="settings"),"updates"].map(async key=>{
    const records=[];
    while(true) {
      const segment=await supa('/rest/v1/crm_'+key+'?select=*&order=created_at.desc,id.asc&offset='+records.length+'&limit=200');
      records.push(...segment);
      if(segment.length<200) return [key,records];
    }
  }));
  data=Object.fromEntries(entries);
  const rows=[];
  while(true){
    const segment=await supa('/rest/v1/crm_db_rows?select=*&order=position.asc,id.asc&offset='+rows.length+'&limit=500').catch(()=>[]);
    rows.push(...segment);
    if(segment.length<500) break;
  }
  data.db_rows=rows;
  data.api_events=await supa('/rest/v1/crm_api_events?select=source,type,event_id,received_at&order=received_at.desc&limit=12').catch(()=>[]);
  const settings=await supa('/rest/v1/crm_settings?select=*&limit=1').catch(()=>null);
  data.settings=settings||[];
  if(settings&&!schemaV2){
    schemaV2=true;
    fields.settings=settingsFields;
    for(const [key,extra] of Object.entries(schemaV2Fields)){
      const known=new Set(fields[key].map(([name])=>name));
      fields[key].push(...extra.filter(([name])=>!known.has(name)));
    }
  }
  data.members=schemaV2?await supa('/rest/v1/crm_members?select=user_id,email,role,invited_at,created_at').catch(()=>[]):[];
}
function selectOptions(element,items,empty) {
  element.replaceChildren();
  if(empty!==undefined) {const option=node('option',empty);option.value='';element.append(option);}
  for(const [value,name] of items) {const option=node('option',name);option.value=value;element.append(option);}
}
function lookup(table,id) {return id==null?undefined:data[table]?.find(row=>row.id===id);}
function rows() {
  const q=$('search').value.trim().toLowerCase();
  let records=data[screen]??[];
  if(screen==='tasks'){
    if(taskTab==='Action queue') records=workQueue(records);
    if(taskTab==='Due today and overdue') records=workQueue(records).filter(row=>row.due_on&&row.due_on<=today()).sort(byDue);
    if(taskTab==='Schedule') records=records.filter(row=>row.due_on&&!row.done).sort(byDue);
  }
  if(screen==='meetings'&&meetingTab==='Upcoming') records=records.filter(item=>item.status==='Scheduled'&&item.starts_at.slice(0,10)>=today());
  return records.filter(row=>{
    if(screen==='leads' && activeFilter && row.funnel!==activeFilter) return false;
    if(screen==='emails'&&mailFolder&&row.folder!==mailFolder) return false;
    if(stageFilter&&['leads','opportunities'].includes(screen)&&row.stage!==stageFilter) return false;
    if(!q) return true;
    const related=[lookup('projects',row.project_id)?.title,lookup('companies',row.company_id)?.name,lookup('contacts',row.contact_id)?.name,lookup('leads',row.lead_id)?.title,funnels[row.funnel]];
    return [...Object.values(row),...related].some(value=>String(value??'').toLowerCase().includes(q));
  });
}
function setScreen(key) {
  if(key==='ws') return ws.openHome();
  if(key!==screen) activeOpportunity=null;
  stageFilter='';screen=key;activeFilter='';$('search').value='';message();render();
}
const sectionByScreen=new Map();
const navButtons=new Map();
let pageDirectory,industryNavigation;
const quickLabels={tasks:'Tasks'};
const addNavLink=(parent,key,title)=>{
  const button=action(title,()=>setScreen(key));
  button.className='nav-link';
  button.dataset.screen=key;
  navButtons.set(key,button);
  parent.append(button);
};
const quickNav=node('div',undefined,'navigation-quick');
for(const [key,title] of Object.entries(quickNavigation)) addNavLink(quickNav,key,quickLabels[key]||title);
$('navigation').append(quickNav);
for(const [group,links] of Object.entries(navigation)){
  const section=node('details',undefined,'navigation-group');
  const items=node('div',undefined,'navigation-items');
  section.append(node('summary',group),items);
  $('navigation').append(section);
  for(const [key,title] of Object.entries(links)){
    addNavLink(items,key,title);
    sectionByScreen.set(key,section);
  }
  if(group==='Workspace'){
    const directory=node('details',undefined,'sidebar-pages nav-subgroup');
    const tree=node('div',undefined,'ws-tree');
    pageDirectory=directory;
    directory.append(node('summary','Page tree'),tree);items.append(directory);ws.mountTree(tree);
    sectionByScreen.set('ws',section);
  }
  if(group==='Sales'){
    const industries=node('details',undefined,'nav-subgroup');
    industryNavigation=node('div',undefined,'navigation-items');
    industries.append(node('summary','Industry pipelines'),industryNavigation);items.append(industries);
  }
}
let lastNavScreen;
function updateNavigation(){
  const activeSection=sectionByScreen.get(screen);
  if(screen!==lastNavScreen){
    if(activeSection) activeSection.open=true;
    if(screen==='ws') pageDirectory.open=true;
  }
  lastNavScreen=screen;
  for(const section of new Set(sectionByScreen.values())) section.classList.toggle('contains-current',section===activeSection);
  for(const [key,btn] of navButtons){
    if(key===screen&&!(key==='leads'&&activeFilter)) btn.setAttribute('aria-current','page');
    else btn.removeAttribute('aria-current');
  }
}
function openFunnel(key) {
  stageFilter='';screen='leads';activeFilter=key;$('search').value='';message();render();
}
for(const [key,title] of Object.entries(funnels)) {
  const button=node('button',title);
  button.className='nav-link';
  button.dataset.funnel=key;
  button.onclick=()=>openFunnel(key);
  industryNavigation.append(button);
}
$('view').onclick=()=>{
  boardView=!boardView;
  render();
};
let activeOpportunity=null;
function editButton(row,text) {
  if(screen==='opportunities') return action(text,()=>{
    activeOpportunity=row.id;
    renderRows();
    document.querySelector('.opportunity-inspector h2')?.focus();
  });
  return recordButton(screen,row,text);
}
function opportunityInspector(deal,task){
  const lead=lookup('leads',deal.lead_id);
  const company=lookup('companies',lead?.company_id);
  const pane=node('aside',undefined,'opportunity-inspector');
  pane.setAttribute('aria-label','Opportunity details');
  const heading=node('header',undefined,'inspector-heading');
  const title=node('h2',deal.title);title.tabIndex=-1;
  const close=action('×',()=>{
    activeOpportunity=null;renderRows();
    document.querySelector('.table-wrap .opportunity-open')?.focus();
  });
  close.setAttribute('aria-label','Close opportunity details');
  heading.append(title,close);pane.append(heading);
  if(company) pane.append(node('p',company.name,'subtle'));
  const summary=node('dl',undefined,'inspector-summary');
  const details=[['Stage',deal.stage],['Value',deal.amount==null?null:[deal.currency,deal.amount].filter(Boolean).join(' ')],
    ['Owner',lead?.owner],['Follow-up',task?.due_on],['Next action',task?.title]];
  for(const [key,value] of details){
    const item=node('div');item.append(node('dt',key),node('dd',value||'—'));summary.append(item);
  }
  const controls=node('div',undefined,'inspector-actions');
  controls.append(action('Edit opportunity',()=>edit('opportunities',deal)));
  if(lead) controls.append(action('Open lead',()=>edit('leads',lead)));
  pane.append(summary,controls);
  const titleActivity=node('h3','Activity');
  const list=node('ul',undefined,'inspector-activity');
  const sources=[['emails','Email'],['meetings','Meeting'],['calls','Call'],['notes','Note']];
  const activity=sources.flatMap(([key,label])=>(data[key]??[])
    .filter(item=>lead&&item.lead_id===lead.id)
    .map(item=>({key,label,item,date:item.starts_at||item.created_at||''})))
    .sort((a,b)=>b.date.localeCompare(a.date));
  for(const {key,label,item,date} of activity){
    const entry=node('li');
    entry.append(recordButton(key,item,item.title||item.body),node('small',[label,date.slice(0,10)].filter(Boolean).join(' · ')));
    list.append(entry);
  }
  pane.append(titleActivity,activity.length?list:node('p','No activity linked to this opportunity yet.','subtle'));
  return pane;
}
const sidebar=document.querySelector('.sidebar');
$('menu').onclick=()=>{
  const expanded=sidebar.classList.toggle('expanded');
  $('menu').setAttribute('aria-expanded',String(expanded));
};
function showMatches(query,onlyDue=false) {
  const hits=$('hits');
  hits.replaceChildren();
  hits.hidden=!query&&!onlyDue;
  if(hits.hidden) return;
  for(const [key,records] of Object.entries(data)) {
    if(['updates','api_events','pages','db_rows','sheets','settings'].includes(key)||!Array.isArray(records)) continue;
    for(const row of records) {
      const matches=onlyDue
        ? key==='tasks'&&!row.done&&row.due_on&&row.due_on<=today()
        : Object.values(row).some(value=>String(value??'').toLowerCase().includes(query));
      if(!matches) continue;
      const result=recordButton(key,row,row.name||row.title||String(row.body||'Untitled').slice(0,80));
      result.prepend(node('small',titles[key]));
      result.addEventListener('click',()=>{hits.hidden=true;$('global').value='';});
      hits.append(result);
      if(hits.childElementCount===30) return;
    }
  }
  if(!onlyDue) for(const item of ws.searchItems(query).slice(0,10)){
    const result=recordButton(item.key,item.row,item.label);
    result.prepend(node('small',titles[item.key]));
    result.addEventListener('click',()=>{hits.hidden=true;$('global').value='';});
    hits.prepend(result);
  }
  if(!hits.childElementCount) hits.append(node('p',onlyDue?'No outstanding tasks due.':'No matching records.','empty'));
}
$('global').oninput=event=>showMatches(event.target.value.trim().toLowerCase());
$('due').onclick=()=>showMatches('',true);
document.addEventListener('click',event=>{
  if(!event.target.closest('.topline')) $('hits').hidden=true;
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape') $('hits').hidden=true;
});
let visibleColumns=[];
let stageFilter='';
function render() {
  sidebar.classList.remove('expanded');
  $('menu').setAttribute('aria-expanded','false');
  $('hits').hidden=true;
  $('global').value='';
  $('quick').replaceChildren();
  if(screen==='emails') {
    for(const folder of ['',...choices.folder]) {
      const count=data.emails.filter(row=>!folder||row.folder===folder).length;
      const button=node('button',(folder||'All mail')+'  '+count);
      button.setAttribute('aria-pressed',String(folder===mailFolder));
      button.onclick=()=>{mailFolder=folder;render();};
      $('quick').append(button);
    }
  }
  $('stage-label').hidden=!['leads','opportunities'].includes(screen);
  if(screen==='leads'||screen==='opportunities') {
    const select=$('stage');
    select.setAttribute('aria-label','Filter by stage');
    const options=screen==='leads'?stages:choices.dealStage;
    selectOptions(select,options.map(stage=>[stage,stage]),'All stages');
    select.value=stageFilter;
    select.onchange=()=>{stageFilter=select.value;renderRows();};

  }
  $('title').textContent=screen==='leads'&&activeFilter?funnels[activeFilter]:titles[screen];
  document.querySelector('.content > .heading').hidden=screen==='ws'||screen==='calendar';
  document.querySelector('.content').classList.toggle('is-ws',screen==='ws');
  ws.refreshPeople();
  if(screen==='tasks') tabs(['All tasks','Action queue','Due today and overdue','Schedule'],taskTab,value=>taskTab=value);
  if(screen==='library') tabs(['Recent','Meeting notes','Documents & SOPs','Databases','Automations'],libraryTab,value=>libraryTab=value);
  if(screen==='meetings') tabs(['Upcoming','All meetings','Meeting notes'],meetingTab,value=>meetingTab=value);
  $('export').hidden=screen==='library'||(screen==='meetings'&&meetingTab==='Meeting notes');
  const special=screen==='ws'||screen==='focus'||screen==='hub'||screen==='day'||screen==='home'||screen==='overview'||screen==='calendar'||screen==='settings'||screen==='reports';
  $('toolbar').hidden=special;
  $('metrics').hidden=screen!=='leads'&&screen!=='overview';
  $('export').hidden=$('export').hidden||screen==='settings';
  const createKey=screen==='ws'?'pages':screen==='focus'||screen==='hub'?'tasks':screen==='library'?'pages':screen==='day'?'tasks':screen==='home'||screen==='overview'||screen==='reports'||screen==='settings'?'leads':screen==='calendar'?'meetings':screen;
  $('create').hidden=screen==='home'||screen==='reports';
  $('create').textContent=screen==='emails'?'Compose draft':'New '+label[createKey].toLowerCase();
  $('create').onclick=()=>edit(createKey,screen==='day'?{due_on:selectedDay}:{});
  if(screen==='settings'){
    $('create').hidden=!schemaV2;
    $('create').textContent='Edit company details';
    $('create').onclick=()=>edit('settings',companySettings());
  }
  if(screen==='meetings'&&meetingTab==='Meeting notes'){
    $('create').textContent='New meeting note';
    $('create').onclick=()=>meetingNote();
  }
  $('import').hidden=!['leads','contacts','companies'].includes(screen);
  $('import').onclick=()=>openImport(screen,{$,node,data,funnels,stages,supa:(path,options)=>supa(path,options),refresh:()=>refresh(),render:()=>render(),message:text=>message(text)});
  $('mail-folders').hidden=true;
  $('mail-help').hidden=screen!=='emails';
  $('folder').value=mailFolder;
  updateNavigation();
  for(const button of industryNavigation.children) {
    const selected=screen==='leads'&&button.dataset.funnel===activeFilter;
    if(selected) button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  }
  $('view').hidden=screen!=='leads';
  $('view').textContent=boardView?'Table view':'Board view';
  $('filter-label').hidden=screen!=='leads';
  selectOptions($('filter'),Object.entries(funnels),'All industries');
  $('filter').value=activeFilter;
  const scoped=data.leads.filter(row=>!activeFilter||row.funnel===activeFilter);
  const scopedIds=new Set(scoped.map(row=>row.id));
  const stats=activeFilter?[
    ['Open leads',scoped.filter(row=>!['Won','Lost'].includes(row.stage)).length],
    ['Due follow-ups',data.tasks.filter(row=>scopedIds.has(row.lead_id)&&!row.done&&row.due_on&&row.due_on<=today()).length],
    ['Won',scoped.filter(row=>row.stage==='Won').length],
  ]:[
    ['Open leads',(data.leads??[]).filter(l=>!['Won','Lost'].includes(l.stage)).length],
    ['Due follow-ups',(data.tasks??[]).filter(t=>!t.done&&t.due_on&&t.due_on<=today()).length],
    ['Intake review',(data.leads??[]).filter(l=>l.funnel==='triage'&&!['Won','Lost'].includes(l.stage)).length],
  ];
  $('metrics').replaceChildren(...stats.map(([title,count])=>{
    const item=node('article');item.append(node('strong',count),node('span',title));return item;
  }));
  renderRows();
  reminders?.tick();
}
let leadPage=0;
function renderRows() {
  if(screen==='ws') return ws.renderCurrent($('records'));
  if(screen==='focus') return renderFocus();
  if(screen==='hub') return renderHub();
  if(screen==='meetings') return meetingList();
  if(screen==='library'){
    $('records').replaceChildren(hubTable(null,libraryRows(),[['Source','source'],['Last edited',row=>row.edited?indiaDate.format(new Date(row.edited))+' · '+indiaTime.format(new Date(row.edited)):null]]));
    return;
  }
  if(screen==='tasks'&&taskTab==='Schedule'){
    const host=$('records');host.replaceChildren();
    const groups=new Map();
    for(const task of rows()){
      if(!groups.has(task.due_on)) groups.set(task.due_on,[]);
      groups.get(task.due_on).push(task);
    }
    for(const [date,items] of groups) host.append(node('h2',dateLabel(date,{weekday:'long',day:'numeric',month:'long',year:'numeric'}),'queue-heading'),hubTable('tasks',items,[['Priority','priority'],['Owner','owner'],['Status',taskStatus]]));
    if(!groups.size) host.append(node('p','No scheduled tasks.','empty'));
    return;
  }
  if(screen==='day') return renderDay();
  if(screen==='pages') return pagesView();
  if(screen==='home') return renderHome();
  if(screen==='overview') return renderOverview();
  if(screen==='calendar') return renderCalendar();
  if(screen==='settings') return renderSettings();
  if(screen==='reports') return renderReports($('records'),{data,node,money,total,balance,today,stages,funnels,lookup,action,Node,open:(key,row)=>edit(key,row)});
  const matches=rows();
  leadPage=Math.min(leadPage,Math.max(0,Math.ceil(matches.length/50)-1));
  const current=screen==='leads'?matches.slice(leadPage*50,leadPage*50+50):matches;
  function pager(){
    const bar=node('div',undefined,'page-controls');
    const previous=action('Previous',()=>{leadPage--;renderRows();}),next=action('Next',()=>{leadPage++;renderRows();});
    previous.disabled=leadPage===0;next.disabled=(leadPage+1)*50>=matches.length;
    bar.append(previous,node('span',matches.length?String(leadPage*50+1)+'–'+Math.min(matches.length,(leadPage+1)*50)+' of '+matches.length:'0 leads'),next);
    return bar;
  }
  if(screen==='leads'&&boardView) {
    const board=node('div',undefined,'board');
    for(const stage of stages) {
      const matches=current.filter(l=>l.stage===stage);
      const lane=node('section',undefined,'lane');
      const title=node('h2',stage);title.append(node('b',matches.length));lane.append(title);
      for(const lead of matches) {
        const card=editButton(lead,lead.title);card.className='card';
        card.append(node('span',funnels[lead.funnel]??lead.funnel),
          node('span',[lookup('contacts',lead.contact_id)?.name,lead.owner].filter(Boolean).join(' · ')||'Unassigned'));
        lane.append(card);
      }
      board.append(lane);
    }
    $('records').replaceChildren(pager(),board);
    return;
  }
  const company=(row,field)=>lookup('companies',row.company_id)?.[field];
  const nextFollowUps=new Map();
  for(const task of data.tasks??[]) {
    if(task.done||!task.due_on) continue;
    const previous=nextFollowUps.get(task.lead_id);
    if(!previous||task.due_on<previous.due_on) nextFollowUps.set(task.lead_id,task);
  }
  const columns=business[screen]?businessColumns(screen):{
    sheets:[['Database','title'],['Page',r=>lookup('pages',r.page_id)?.title],['Rows',r=>r.content.rows.length],['Columns',r=>r.content.columns.join(' · ')]],
    leads:[['Company',r=>company(r,'name')??r.title],['Point of contact',r=>lookup('contacts',r.contact_id)?.name],
      ['Industry',r=>company(r,'industry')||funnels[r.funnel]],['Stage','stage'],['Owner','owner'],['Email',r=>lookup('contacts',r.contact_id)?.email],['Phone',r=>lookup('contacts',r.contact_id)?.phone],['Source','source'],['Deal value',r=>r.amount==null?null:[r.currency,r.amount].join(' ')],
      ['Next action',r=>nextFollowUps.get(r.id)?.title],['Follow-up date',r=>nextFollowUps.get(r.id)?.due_on],
      ['Enquiry / service','title'],['Brief','requirement'],['City',r=>company(r,'city')],['Country',r=>company(r,'country')],
      ['Company size',r=>company(r,'size')],['Revenue',r=>company(r,'revenue')],['Funding',r=>company(r,'funding')]],
    opportunities:[['Opportunity','title'],['Account',r=>lookup('companies',lookup('leads',r.lead_id)?.company_id)?.name],['Stage','stage'],
      ['Next action',r=>nextFollowUps.get(r.lead_id)?.title],['Due',r=>nextFollowUps.get(r.lead_id)?.due_on],
      ['Lead',r=>lookup('leads',r.lead_id)?.title],['Value',r=>r.amount==null?null:[r.currency,r.amount].filter(Boolean).join(' ')],['Expected close','close_on']],
    emails:[['Subject','title'],['From','sender'],['To','recipient'],['Folder','folder'],['Lead',r=>lookup('leads',r.lead_id)?.title]],
    meetings:[['Meeting','title'],['When (IST)',r=>r.starts_at.replace('T',' ').slice(0,16)],['Location','location'],['Status','status'],['Lead',r=>lookup('leads',r.lead_id)?.title]],
    calls:[['Call','title'],['When (IST)',r=>r.starts_at.replace('T',' ').slice(0,16)],['Direction','direction'],['Status','status'],['Lead',r=>lookup('leads',r.lead_id)?.title]],
    cases:[['Case','title'],['Status','status'],['Priority','priority'],['Lead',r=>lookup('leads',r.lead_id)?.title]],
    articles:[['Article','title'],['Category','category'],['Status','status']],
    companies:[['Company','name'],['Industry','industry'],['City','city'],['Country','country'],['Size','size']],
    contacts:[['Contact','name'],['Company',r=>lookup('companies',r.company_id)?.name],['Designation','designation'],['Email','email']],
    tasks:[['Name','title'],['Priority','priority'],['Status',taskStatus],['Owner','owner'],['Due','due_on'],['Lead',r=>lookup('leads',r.lead_id)?.title],['Notes','notes'],['Project',r=>lookup('projects',r.project_id)?.title],['Source ID','source_id'],['Source URL','source_url'],['Task type','task_type']],
    notes:[['Notes','body'],['Lead',r=>lookup('leads',r.lead_id)?.title],['Created',r=>r.created_at?.slice(0,10)]],
  }[screen];
  visibleColumns=columns;
  const wrap=node('div',undefined,'table-wrap'),table=node('table');
  const head=table.createTHead().insertRow();
  for(const [name] of columns) head.append(node('th',name));
  const body=table.createTBody();
  for(const record of current) {
    const tr=body.insertRow();
    columns.forEach(([,key],index)=>{
      const value=typeof key==='function'?key(record):record[key];
      const td=tr.insertCell();
      if(!index){
        const button=editButton(record,String(value??'Open').slice(0,140));
        if(screen==='opportunities'){
          button.classList.add('opportunity-open');
          button.setAttribute('aria-expanded',String(activeOpportunity===record.id));
          if(activeOpportunity===record.id) tr.className='selected-record';
        }
        td.append(button);
      }else if(['stage','status','priority','folder'].includes(key)) {
        const chip=node('span',value,'chip');
        chip.dataset.value=value;
        td.append(chip);
      } else td.textContent=value??'—';
    });
  }
  wrap.append(table);
  if(!current.length) wrap.append(node('p','No matching records.','empty'));
  const opportunity=screen==='opportunities'?current.find(record=>record.id===activeOpportunity):null;
  if(opportunity){
    const split=node('div',undefined,'opportunity-split');
    split.append(wrap,opportunityInspector(opportunity,nextFollowUps.get(opportunity.lead_id)));
    $('records').replaceChildren(split);
  }else $('records').replaceChildren(...(screen==='leads'?[pager(),wrap]:[wrap]));
  if(screen==='team') $('records').prepend(teamAccessPanel({node,data,session,onChanged:async()=>{await refresh();render();}}));
}
function edit(key,row={}) {
  if(key==='pages'){
    if(row.id) return ws.openPage(row.id);
    const {id,...fields}=row;
    return ws.createPage(fields,{parent:fields.parent_id||null,open:true});
  }
  if(key==='db_rows') return ws.openRow(row);
  const defaults={
    issued:today(),quantity:1,enabled:true,delay_days:1,
    funnel:activeFilter||'triage',stage:key==='opportunities'?'Qualified':'New',currency:'INR',due_on:today(),
    folder:'Drafts',starts_at:today()+'T09:00',direction:'Outbound',priority:key==='tasks'?'Medium':'Normal',
    status:{cases:'Open',articles:'Draft',meetings:'Scheduled',calls:'Scheduled'}[key],
    gst_rate:key==='bills'?String(companySettings().default_gst_rate??'18'):undefined,
    sac:key==='bills'?companySettings().default_sac||undefined:undefined,
    terms:key==='bills'?companySettings().invoice_terms||undefined:undefined,
    title:key==='bills'&&!row.id?nextDocumentNumber(row.kind||'Quotation'):undefined,
    default_gst_rate:key==='settings'?'18':undefined,
  };
  $('save').disabled=false;
  $('save').textContent=key==='emails'?'Save email record':'Save record';
  $('dialog-title').textContent=(row.id?'Edit ':'New ')+label[key].toLowerCase();
  $('form-message').textContent='';
  $('fields').replaceChildren();
  $('related').replaceChildren();
  $('related').hidden=key!=='leads'||!row.id;
  const inputs=[];
  for(const [name,title,type='text',required=false] of fields[key]) {
    const field=node('label',title);
    const proofProject=key==='jobs'?row.project_id:null;
    const approvedProofs=type==='approvedProofs'?data.designs.filter(item=>item.approved_at&&(!proofProject||item.project_id===proofProject)).map(item=>[item.id,item.title+' · '+item.revision]):null;
    const options=approvedProofs ?? (type==='funnels'?Object.entries(funnels):type==='stages'?stages.map(stage=>[stage,stage]):choices[type]?choices[type].map(value=>[value,value]):data[type]?.map(item=>[item.id,item.name??item.title]));
    const input=node(options?'select':type==='textarea'?'textarea':'input');
    if(key==='jobs'&&row.quote_id&&['company_id','project_id'].includes(name)) input.disabled=true;
    if(type==='bills') {
      for(let i=options.length-1;i>=0;i--) if(lookup('bills',options[i][0]).kind!=='Invoice') options.splice(i,1);
    }
    if(options) selectOptions(input,options,required?undefined:'—');
    else if(type!=='textarea') input.type=type;
    if(type==='number'){input.min='0';input.step='0.01';}
    if(type==='textarea') field.className='full';
    if(name==='delay_days'){input.step='1';input.max='365';}
    input.required=required||(key==='pages'&&name==='meeting_id'&&screen==='meetings'&&meetingTab==='Meeting notes');
    input.name=name;
    if(type==='checkbox') input.checked=Boolean(row[name]??defaults[name]);
    else input.value=key==='tasks'&&name==='due_on'&&row.id&&!row.due_on?'':row[name]??defaults[name]??'';
    field.append(input);$('fields').append(field);inputs.push(input);
  }
  if(key==='bills'&&!row.id){
    const kindInput=inputs.find(x=>x.name==='kind'),titleInput=inputs.find(x=>x.name==='title');
    let auto=titleInput.value;
    kindInput.addEventListener('change',()=>{if(titleInput.value===auto){auto=nextDocumentNumber(kindInput.value);titleInput.value=auto;}});
  }
  if(row.id&&['bills','payments'].includes(key)) documentView(key,row);
  if(key==='companies'&&row.id) {
    $('related').hidden=false;
    const list=node('ul');
    const leads=data.leads.filter(item=>item.company_id===row.id);
    const ids=new Set(leads.map(lead=>lead.id));
    for(const kind of ['contacts','leads','opportunities','tasks','meetings','calls','emails','notes','cases']) {
      for(const item of data[kind]) {
        const linked=['contacts','leads'].includes(kind)?item.company_id===row.id:ids.has(item.lead_id);
        if(!linked) continue;
        const entry=node('li');
        const name=item.name||item.title||item.body;
        const detail=item.due_on||item.stage||item.status||item.folder;
        entry.append(recordButton(kind,item,[label[kind],name,detail].filter(Boolean).join(' · ')));
        list.append(entry);
      }
    }
    for(const kind of ['projects','designs','jobs','books','bills','payments','costs','pages']){
      for(const item of data[kind]){
        const client=kind==='payments'?lookup('bills',item.bill_id)?.company_id:item.company_id;
        if(client!==row.id) continue;
        const entry=node('li');
        entry.append(recordButton(kind,item,[label[kind],item.title,item.status].filter(Boolean).join(' · ')));
        list.append(entry);
      }
    }
    $('related').append(node('h2','Account activity'),list);
    if(!list.childElementCount) list.append(node('li','No linked records yet.'));
  }
  if(key==='leads'&&row.id) {
    const list=node('ul');
    for(const task of data.tasks.filter(t=>t.lead_id===row.id)) list.append(node('li',task.title+' · '+task.due_on+(task.done?' · Completed':'')));
    for(const note of data.notes.filter(n=>n.lead_id===row.id)) list.append(node('li',note.body));
    $('related').append(node('h2','Activity'),list);
    for(const kind of ['opportunities','emails','meetings','calls','cases']) {
      for(const record of data[kind].filter(item=>item.lead_id===row.id)) {
        const entry=node('li');
        entry.append(recordButton(kind,record,label[kind]+' · '+record.title));
        list.append(entry);
      }
    }
    for(const kind of ['tasks','notes','opportunities','meetings','calls','emails','cases']) {
      const button=node('button','Add '+label[kind].toLowerCase());
      button.onclick=()=>{ $('record-dialog').close();edit(kind,{lead_id:row.id}); };
      $('related').append(button);
    }
  }
  if(key==='jobs'&&row.quote_id){
    $('related').hidden=false;
    const quote=lookup('bills',row.quote_id);
    if(quote) $('related').append(recordButton('bills',quote,'Source quote · '+quote.title));
    const proof=lookup('designs',row.proof_id);
    if(proof) $('related').append(recordButton('designs',proof,'Approved artwork · '+proof.revision));
  }
  if(key==='leads'&&row.import_fields){
    const details=node('details');
    details.append(node('summary','Original prospect data'));
    for(const [key,value] of Object.entries(row.import_fields)) if(value) details.append(node('p',key+' · '+value));
    $('related').append(details);
  }
  if(key==='emails'&&row.message_id){
    const thread=[...data.emails].filter(item=>item.in_reply_to===row.message_id||item.message_id===row.in_reply_to);
    if(thread.length){
      $('related').hidden=false;
      for(const item of thread) $('related').append(recordButton('emails',item,'Thread · '+item.title));
    }
  }
  let readLines;
  if(key==='bills'){
    const group=node('section',undefined,'full');
    group.append(node('h3','Line items'));
    const lines=node('div');
    const add=(item={})=>{
      const line=node('div',undefined,'quote-line');
      for(const [name,caption] of [['description','Description'],['qty','Quantity'],['rate','Unit price ₹'],['cost','Unit cost ₹']]){
        const label=node('label',caption), input=node('input');
        input.dataset.field=name;input.type=name==='description'?'text':'number';
        input.required=true;input.step='0.01';input.min=name==='qty'?'0.01':'0';input.value=item[name]??(name==='qty'?1:name==='cost'?0:'');
        label.append(input);line.append(label);
      }
      line.append(action('Remove',()=>line.remove()));lines.append(line);
    };
    (row.line_items||[]).forEach(add);
    const insert=action('Add line item',()=>add());
    group.append(lines,insert);$('fields').append(group);
    readLines=()=>Array.from(lines.children,line=>Object.fromEntries(Array.from(line.querySelectorAll('input'),input=>[input.dataset.field,input.type==='number'?Number(input.value):input.value.trim()])));
    const sync=()=>{for(const name of ['quantity','rate']){
      const input=inputs.find(x=>x.name===name);input.required=!lines.childElementCount;input.parentElement.hidden=!!lines.childElementCount;
    }};
    new MutationObserver(sync).observe(lines,{childList:true});sync();
  }
  if(key==='designs'){
    if(row.approved_at) $('save').disabled=true;
    const file=node('input');file.type='file';const pick=node('label','Fingerprint artwork file');pick.append(file);$('fields').append(pick);
    file.onchange=async()=>{if(!file.files.length)return;const hash=await crypto.subtle.digest('SHA-256',await file.files[0].arrayBuffer());inputs.find(x=>x.name==='artwork_sha256').value=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');};
    if(row.approved_at){
      inputs.forEach(input=>input.disabled=true);file.disabled=true;
      $('related').hidden=false;$('related').append(action('Start next revision',()=>{const {id,approved_at,...copy}=row;$('record-dialog').close();edit(key,{...copy,status:'In design',revision:'',asset:'',approved_by:'',artwork_sha256:''});}));
    }
  }
  if(key==='emails'&&row.sender&&row.folder==='Inbox'){
    const reply=node('a','Reply in configured mail app');reply.href='mailto:'+encodeURIComponent(row.sender)+'?subject='+encodeURIComponent('Re: '+row.title);
    $('related').hidden=false;$('related').append(reply);
  }
  const sheet=key==='sheets'?sheetEditor(row):null;
  if(key==='pages'&&row.id){
    $('related').hidden=false;
    $('related').append(action('+ Linked database',()=>{$('record-dialog').close();edit('sheets',{page_id:row.id});}));
    for(const item of data.sheets.filter(item=>item.page_id===row.id)) $('related').append(recordButton('sheets',item,item.title));
  }
  $('record-form').onsubmit=async event=>{
    event.preventDefault();
    $('save').disabled=true;
    try {
      const values={};
      for(const input of inputs) values[input.name]=input.type==='checkbox'?input.checked:input.value.trim()||null;
      if(readLines){
        values.line_items=readLines();
        if(values.line_items.length){
          values.quantity=1;values.rate=values.line_items.reduce((sum,item)=>sum+Math.round(item.qty*cents(item.rate)),0)/100;
        }else values.line_items=null;
        if(row.source_quote_id) values.source_quote_id=row.source_quote_id;
      }
      if(key==='jobs'&&row.quote_id&&['Printing','Quality check','Dispatched','Delivered'].includes(values.status)){
        const proof=lookup('designs',values.proof_id);
        if(!proof?.approved_at||proof.project_id!==values.project_id) throw Error('Choose an approved artwork revision for this project.');
      }
      if(key==='designs'&&values.status==='Approved'){
        if(row.approved_at) throw Error('Start a new revision to change approved artwork.');
        if(!values.project_id||!values.revision||!values.asset||!values.approved_by||!/^[a-f0-9]{64}$/.test(values.artwork_sha256||'')) throw Error('Choose a project, revision, artwork link, file and approver.');
        if(isDemo) values.approved_at=new Date().toISOString();
      }
      if(sheet){
        values.content=sheet;
        values.revision=(row.revision||0)+1;
      }
      validateBusiness(key,row,values);
      const id=row.id?'?id=eq.'+encodeURIComponent(row.id)+(sheet?'&revision=eq.'+row.revision:''):'';
      const result=await supa('/rest/v1/crm_'+key+id,{method:row.id?'PATCH':'POST',body:values});
      if(!result?.length) throw new Error(sheet?'This database changed. Refresh before editing again.':'The record could not be saved.');
      $('record-dialog').close();
      if(screen==='emails'&&key==='emails') mailFolder=values.folder;
      if(key==='tasks'){
        if(row.id) Object.assign(row,result[0]);else data.tasks.unshift(result[0]);
        logLocalUpdate(key,result[0],row.id?'Edited':'Created');
      }else await refresh();
      render();message('Saved.');
    } catch(e) {
      if($('record-dialog').open) $('form-message').textContent=e.message;
      else message(e.message);
    } finally { $('save').disabled=false; }
  };
  $('record-dialog').showModal();
}
$('close-dialog').onclick=()=>$('record-dialog').close();
$('filter').onchange=()=>{activeFilter=$('filter').value;render();};
$('search').oninput=()=>{leadPage=0;renderRows();};
selectOptions($('folder'),choices.folder.map(folder=>[folder,folder]),'All mail');
$('folder').onchange=()=>{mailFolder=$('folder').value;renderRows();};
$('sign-out').onclick=async()=>{try{await supa('/auth/v1/logout',{method:'POST'});}catch{}showLogin();};
$('export').onclick=()=>{
  const current=rows();
  if(!current.length) {message('No records to export.');return;}
  const cols=Object.keys(current[0]);
  const snippet=value=>{
    let v=String(value??'');
    if(/^[\s]*[=+@-]/.test(v)||/^[\t\r\n]/.test(v)) v="'"+v;
    return '"'+v.replaceAll('"','""')+'"';
  };
  if(screen==='sheets'){
    const lines=current.flatMap(item=>[[item.title],item.content.columns,...item.content.rows,[]]);
    const csv=lines.map(line=>line.map(snippet).join(',')).join('\r\n');
    const link=node('a');
    link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    link.download='databases.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    return;
  }
  const exportFields=screen==='leads'&&!boardView?visibleColumns:cols.map(key=>[key,key]);
  const csv=[exportFields.map(([name])=>name),...current.map(row=>exportFields.map(([,key])=>typeof key==='function'?key(row):row[key]))].map(row=>row.map(snippet).join(',')).join('\r\n');
  const link=node('a');link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));link.download='meridian-gray-'+screen+'.csv';link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
$('forgot').onclick=async()=>{
  const email=$('sign-in').elements.email.value.trim();
  if(!email){$('login-message').textContent='Type your email above, then choose Forgot password.';return;}
  try{
    await supa('/auth/v1/recover?redirect_to='+encodeURIComponent(location.origin+'/'),{method:'POST',body:{email},token:null});
  }catch{}
  $('login-message').textContent='If '+email+' has access, a link to set a new password is on its way.';
};
$('set-password').onsubmit=async event=>{
  event.preventDefault();
  const form=event.currentTarget,{password,confirm}=Object.fromEntries(new FormData(form));
  if(password!==confirm){$('login-message').textContent='The two passwords do not match.';return;}
  form.querySelector('button').disabled=true;
  try{
    await supa('/auth/v1/user',{method:'PUT',body:{password}});
    form.reset();form.hidden=true;$('sign-in').hidden=false;$('forgot').hidden=false;
    await enter();
  }catch(e){$('login-message').textContent=e.message;}
  finally{form.querySelector('button').disabled=false;}
};
/** Links from invite and password emails land here with the session in the address. */
async function acceptEmailLink(){
  const params=new URLSearchParams(location.hash.slice(1));
  if(params.get('error_description')){history.replaceState(null,'',location.pathname);showLogin(params.get('error_description'));return true;}
  if(!params.get('access_token')) return false;
  history.replaceState(null,'',location.pathname);
  session={access_token:params.get('access_token'),refresh_token:params.get('refresh_token'),expires_at:Number(params.get('expires_at'))||Math.floor(Date.now()/1000)+3600};
  session.user=await supa('/auth/v1/user');
  if(['invite','recovery'].includes(params.get('type'))){
    const keep=session;
    showLogin();
    session=keep;
    $('sign-in').hidden=true;$('forgot').hidden=true;$('set-password').hidden=false;
    $('login').querySelector('h1').textContent=params.get('type')==='invite'?'Welcome to Meridian Gray':'Reset your password';
    return true;
  }
  await enter();
  return true;
}
$('sign-in').onsubmit=async event=>{
  event.preventDefault();
  const form=event.currentTarget, button=form.querySelector('button');
  button.disabled=true;$('login-message').textContent='';
  try{
    const payload=Object.fromEntries(new FormData(form));
    session=await supa('/auth/v1/token?grant_type=password',{method:'POST',body:payload,token:null});
    await enter();
  }catch(e){showLogin(e.message);}
  finally{button.disabled=false;}
};
try {
  const config=await fetch('/api/config',{cache:'no-store'});
  if(!config.ok) throw new Error('CRM setup is incomplete. Add the Supabase settings before signing in.');
  configuration=await config.json();
  const existing=sessionStorage.getItem('mg-session');
  if(await acceptEmailLink()){}
  else if(existing){ session=JSON.parse(existing);await enter(); }
}catch(e){showLogin(e.message);}
