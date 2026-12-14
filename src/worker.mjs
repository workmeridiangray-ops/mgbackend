const industries = new Set(['food-beverage','beauty-personal-care','fashion-retail','publishing-education','pet-care-lifestyle']);
const json = (data, status = 200) => Response.json(data, {status, headers:{'Cache-Control':'no-store'}});
class BadRequest extends Error {}

async function sameSecret(actual, expected) {
  if (!actual || !expected || expected.length < 32 || actual.length > 512) return false;
  const hash = async value => new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
  const [a,b] = await Promise.all([hash(actual),hash(expected)]);
  let diff=0;
  for (let i=0;i<a.length;i++) diff |= a[i]^b[i];
  return diff===0;
}

async function readJson(request,limit,what) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new BadRequest('Send JSON');
  const reader=request.body?.getReader();
  if (!reader) throw new BadRequest('Missing '+what);
  const parts=[];
  let size=0;
  while (true) {
    const {value,done}=await reader.read();
    if (done) break;
    size+=value.byteLength;
    if (size>limit) {
      await reader.cancel();
      throw new BadRequest(what[0].toUpperCase()+what.slice(1)+' is too large');
    }
    parts.push(value);
  }
  let data;
  try { data=JSON.parse(await new Blob(parts).text()); } catch { throw new BadRequest('Invalid JSON'); }
  if (!data || typeof data!=='object' || Array.isArray(data)) throw new BadRequest('Invalid '+what);
  return data;
}

async function quoteData(request) {
  const data=await readJson(request,16384,'quote');
  function read(key,limit,required=false) {
    const value=data[key] ?? '';
    if (typeof value!=='string' || value.length>limit || (required && !value.trim())) throw new BadRequest('Invalid '+key);
    return value.trim();
  }
  const submission=read('submissionId',100,true).toLowerCase();
  const email=read('email',254,true).toLowerCase();
  if (!/^[a-z0-9_-]{8,100}$/.test(submission) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequest('Invalid submission ID or email');
  const industry=read('industry',64).toLowerCase();
  return {
    p_submission:submission,p_email:email,p_name:read('name',100,true),
    p_company:read('company',200),p_city:read('city',100),
    p_funnel:industries.has(industry)?industry:'triage',
    p_service:read('service',100),p_brief:read('brief',4000),
  };
}

// ── Automation API (Activepieces / n8n / AppFlowy webhooks) ─────────────────
export const EVENT_TYPES=new Set(['task.create','task.update','task.complete','meeting.upsert','meeting.minutes','email.log','lead.note']);

async function eventData(request) {
  const data=await readJson(request,65536,'event');
  const source=typeof data.source==='string'?data.source.trim().toLowerCase():'';
  const eventId=typeof data.eventId==='string'?data.eventId.trim():'';
  if (!/^[a-z0-9_-]{2,40}$/.test(source)) throw new BadRequest('Invalid source');
  if (!/^[\x21-\x7e]{8,120}$/.test(eventId)) throw new BadRequest('Invalid eventId');
  if (!EVENT_TYPES.has(data.type)) throw new BadRequest('Unknown event type');
  if (!data.data || typeof data.data!=='object' || Array.isArray(data.data)) throw new BadRequest('Invalid data');
  return {p_source:source,p_event_id:eventId,p_type:data.type,p_payload:data.data};
}

async function rpc(env,name,body) {
  return fetch(env.SUPABASE_URL.replace(/\/+$/,'')+'/rest/v1/rpc/'+name,{
    method:'POST',headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json'},
    body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(8000),
  });
}

const dayLabel=day=>new Intl.DateTimeFormat('en-IN',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));
const rupees=n=>'₹'+Number(n).toLocaleString('en-IN',{maximumFractionDigits:2});

/** Plain-text brief for WhatsApp, email or Slack. */
export function briefText(b) {
  const lines=[`Today · ${dayLabel(b.date)} · ${b.owner}`];
  const why=t=>t.reasons?.length?` (${t.reasons.join(', ')})`:'';
  lines.push('', 'FOCUS');
  if (b.focus.length) b.focus.forEach((t,i)=>lines.push(`${i+1}. ${t.title}${why(t)}`));
  else lines.push('Nothing urgent. Pick from Up next.');
  const list=(title,items,fmt)=>{ if (items.length) lines.push('',`${title} (${items.length})`,...items.slice(0,8).map(fmt)); };
  list('OVERDUE',b.overdue,t=>`• ${t.title}${t.owner?' · '+t.owner:''}`);
  list('MEETINGS',b.meetings,m=>`• ${String(m.startsAt).slice(11,16)} ${m.title}${m.location?' · '+m.location:''}`);
  list('CALLS',b.calls,c=>`• ${String(c.startsAt).slice(11,16)} ${c.title}`);
  list('WAITING / BLOCKED',b.waiting,t=>`• ${t.title}`);
  list('QUOTES AWAITING REPLY',b.quotesAwaiting,l=>`• ${l.title} · ${l.stage}`);
  list('UNASSIGNED LEADS',b.unassignedLeads,l=>`• ${l.title}`);
  list('MONEY DUE',b.moneyDue,m=>`• ${m.invoice} · ${m.company} · ${rupees(m.balance)}${m.dueOn?' · due '+dayLabel(m.dueOn):''}`);
  return lines.join('\n');
}

async function handleAutomation(request,env,path) {
  if (!env.AUTOMATION_TOKEN) return json({error:'Automation API is not configured'},503);
  if (!await sameSecret(request.headers.get('X-Automation-Token'),env.AUTOMATION_TOKEN)) return json({error:'Unauthorized'},401);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({error:'Automation setup is incomplete'},503);
  try {
    if (path==='/api/events') {
      if (request.method!=='POST') return json({error:'Use POST'},405);
      const response=await rpc(env,'crm_ingest_event',await eventData(request));
      if (!response.ok) {
        const problem=await response.json().catch(()=>null);
        if (problem?.code==='P0001' && String(problem.message).startsWith('invalid: '))
          return json({error:problem.message.slice(9)},422);
        return json({error:'Database rejected the event. Retry with the same eventId.'},503);
      }
      const result=await response.json();
      return json(result,result.replay?200:201);
    }
    if (request.method!=='GET') return json({error:'Use GET'},405);
    const query=new URL(request.url).searchParams;
    const owner=(query.get('owner')||'').trim();
    const date=query.get('date')||null;
    if (owner.length>100 || (date && !/^\d{4}-\d{2}-\d{2}$/.test(date))) throw new BadRequest('Invalid owner or date');
    const response=await rpc(env,'crm_today_brief',{p_owner:owner||null,p_day:date});
    if (!response.ok) return json({error:'Brief temporarily unavailable'},503);
    const brief=await response.json();
    if (query.get('format')==='text') return new Response(briefText(brief),{headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
    return json({brief,text:briefText(brief)});
  } catch(error) {
    return error instanceof BadRequest?json({error:error.message},400):json({error:'Automation API temporarily unavailable'},503);
  }
}

export default {
  async fetch(request,env) {
    const path=new URL(request.url).pathname;
    if (path==='/api/config' && request.method==='GET') {
      if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return json({error:'CRM setup is incomplete'},503);
      return json({url:env.SUPABASE_URL,key:env.SUPABASE_PUBLISHABLE_KEY});
    }
    if (path==='/api/events' || path==='/api/brief') return handleAutomation(request,env,path);
    if (path!=='/api/quote') return path.startsWith('/api/')?json({error:'Unknown route'},404):env.ASSETS.fetch(request);
    if (request.method!=='POST') return json({error:'Use POST'},405);
    if (!await sameSecret(request.headers.get('X-Intake-Token'),env.INTAKE_TOKEN)) return json({error:'Unauthorized'},401);
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({error:'Intake setup is incomplete'},503);
    try {
      const payload=await quoteData(request);
      const response=await rpc(env,'crm_accept_quote',payload);
      if (!response.ok) return json({error:'Database rejected the delivery. Retry with the same submission ID.'},503);
      const result=await response.json();
      return json(result,result.replay?200:201);
    } catch(error) {
      return error instanceof BadRequest?json({error:error.message},400):json({error:'Intake temporarily unavailable'},503);
    }
  }
};
